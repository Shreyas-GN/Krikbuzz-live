# Krikbuzz Live — walkthrough cheat sheet

Describes the Node + Turso version (`server/src/*`, `server/tests/*`). Line numbers are approximate; check before quoting.
Run `cd server && npm test` before presenting.

## 30-second architecture

- **One Node process (Hono on `@hono/node-server`)** serves the REST API (`server/src/index.ts`) and the built frontend; entry point is `server/src/main.ts`.
- **One in-memory `Room` per match** (`server/src/match/rooms.ts`, keyed by match id) owns three things for that match:
  - the WebSocket hub (the `ws` library),
  - the ball simulator (a timer: 2 s for the always-live `demo` match, 20 s by default for tournament matches via `BALL_INTERVAL_MS`),
  - the chat endpoint (rate limit and moderation).
- **Turso (libSQL, SQLite-compatible)** stores users, matches, balls, predictions and chat. `UNIQUE(match_id, seq)` and `UNIQUE(match_id, user_id, innings, over_num)` are enforced by the database, not just app code. Migrations in `server/migrations` run at startup.
- **Gemini, then Groq** are used for commentary, moderation and Q&A, always behind deterministic guards.
- **Frontend:** React and Vite, hash router.

## The three questions they will ask

### 1. How does a reconnecting fan get missed balls?

`Room.attach` in `rooms.ts`:

1. The client connects to `/ws?matchId=…&since=<lastSeq>`.
2. In parallel, the server reads the match, `balls WHERE seq > since ORDER BY seq LIMIT 1000`, a scorecard snapshot and the innings summary.
3. Before any further `await`, the socket is registered and put in a `replaying` map. Any live ball broadcast during replay is queued for that socket, not sent.
4. It sends the missed balls in order and tracks `lastSentSeq`.
5. It re-queries for balls inserted while step 2 was in flight, then sends a `snapshot`.
6. It flushes the queued live messages, skipping any `seq <= lastSentSeq`, then goes live. There are no awaits after this point, so nothing can interleave.
7. `lastSentSeq` is stored on the socket. `broadcast` drops any `seq <= lastSentSeq`, so duplicates are impossible.

Extras:
- If `since` is older than the current fixture (`seq_floor`), the client gets `match_reset`.
- `GET /balls?since=` is the REST fallback.
- Test: `matchroom.test.ts` "replays missed balls in order and never loses, duplicates or reorders a ball broadcast mid-replay".

### 2. How do you stop the AI inventing stats?

Rule: the model never decides facts. Code does, and the model only phrases.

- **Per-ball commentary** (`ai.ts`, `isGroundedCommentary`):
  - The prompt contains only that ball's fields.
  - The output is rejected if it has a number not in `{runs, extras, total, over, ball}`, doesn't name the batter or bowler, says "wicket" on a non-wicket, says "six" unless `runs == 6`, or says "four" unless `runs == 4`.
  - On rejection, a deterministic template line is used.
  - The template line is stored in the same INSERT as the ball, so the feed never waits for the LLM.
  - The LLM rewrite runs in the background only for 4s, 6s and wickets, then broadcasts `type: commentary`.
- **Ask the match** (`answerMatchQuestionD1`):
  1. Build a knowledge base from stored balls.
  2. `deterministicGroundedAnswer` runs first. Regexes handle future, weather, venue, opinion and unknown-player questions, and refusals are decided by code.
  3. Only answerable questions go to the LLM (Gemini, then Groq), at temperature 0, with "answer ONLY from JSON, else REFUSE".
  4. `numbersGrounded` then checks that every number in the answer exists in the knowledge base. If not, it returns the deterministic answer.
- **Prompt injection:** user text is wrapped in `<question>` or `<message>` and the model is told it is untrusted.
- Tests: `ai-guards.test.ts`, `contract.test.ts` "Ask the match guardrails".

### 3. What breaks first at 100,000 fans?

Honest answer. I have not load-tested anything beyond what the tests cover.

1. **Single process, single instance.** Rooms, the simulator and chat rate limits live in memory, so the server must run as exactly one instance. That is the hard ceiling: scaling out needs a shared pub/sub (Redis or similar) between instances.
2. **Single-threaded fan-out.** One Node event loop loops over every socket per ball (`Room.broadcast`). A slow consumer is dropped once its socket buffer passes 1 MB. At very large audiences the loop and outbound bandwidth saturate first. Not load-tested.
3. **Reconnect storms hit Turso.** Every handshake runs a handful of queries (match, missed balls, scorecard, summary, late catch-up), each a network round trip to Turso. If 100k reconnect together, database latency is the first bottleneck.
   - Fix: keep a recent-ball ring buffer and the latest snapshot in room memory and serve replay from it.
4. **Per-ball write** (every 2 s for `demo`, about every 20 s for tournament matches) goes over the network to Turso. Fine for a few matches; a buffered batch write is the fix at volume.
5. **Process-local caches and limiters** in `index.ts` (login and Ask throttles, TTL cache) are exact for one instance but do not coordinate across several.

## Requirement checklist, with honest gaps

| Req | Where | Status and caveats |
|---|---|---|
| M1 Auth/roles | `auth.ts`, `index.ts` | bcrypt hashes, 24 h HS256 JWT, `requireAdmin` on `/simulate` (anon 401, fan 403, admin 200 in tests). Login failure throttle: 5 attempts per 10 min, per IP and email. The throttle is per process. |
| M2 Live feed | `matchLogic.ts` | Strictly increasing `seq`, UNIQUE in the DB. Overs count legal balls only (`!extra_type`). Run rate comes from legal balls. |
| M3 Realtime | `rooms.ts` | `ws` WebSockets, replay ordering as above, ping/pong heartbeat that drops dead sockets. Replay is capped at 1000 balls over WebSocket. REST `/balls` has no cap. I have not measured the 50-client, under-1 s test on the live link. |
| M4 Predictions | `index.ts`, `matchLogic.ts` | One per fan per over via the UNIQUE constraint (409). The lock is part of the INSERT itself: `INSERT … SELECT … WHERE NOT EXISTS (ball with over_num >= over)`, so the database decides atomically and `changes === 0` means locked (409). Scored 10 exact, 3 adjacent, 0 otherwise when the over completes, then a `leaderboard_update` broadcast. Test: "prediction lock is atomic" in `contract.test.ts`. The tests cannot interleave two requests, so the atomicity rests on SQLite running one statement at a time, not on a concurrency test. |
| M5 Chat | `rooms.ts` `postChat` | 5 messages per 10 s per user (429), kept in process memory, so it resets on restart. Moderation: blocklist with obfuscation variants, then Gemini ALLOW/BLOCK, returning 422. **Trade-off:** if Gemini fails, it falls back to the blocklist only (availability over strictness). |
| M6a Commentary | `ai.ts` | A grounded line is stored for every ball. The LLM rewrite is applied only to 4s, 6s and wickets, so routine balls use the template. Say this plainly if asked, because it is a reading of "one line of AI commentary for every ball". |
| M6b Ask | `ai.ts` | As above. Rate limit is 20 per minute per IP, and answers are cached for 2 s. |
| M7 Quality | `frontend/` | Responsive UI, skeleton, empty and error states, aria roles on tabs, feed, status and progress bars. Keyboard checks are partial. |
| G1 Redis | none | **Not implemented.** The design uses one in-process room per match as the single writer and hub, which is why the server runs as one instance. |
| G2 Innings summary | `buildInningsSummary`, `polishInningsHighlights` | 3 highlights computed from data, then an optional LLM polish that must keep every number. |
| Bonus | `frontend/public/sw.js`, `manifest.webmanifest` | A service worker and PWA manifest exist. I haven't verified offline scorecard behaviour. |

## Tests

`server/tests/`: `contract.test.ts` (health, auth, roles, ball feed and replay, predictions, Ask), `matchroom.test.ts` (room chat limit and moderation, WebSocket replay), `logic.test.ts`, `ai-guards.test.ts`, `live-ai.test.ts` (needs a real Gemini key).
Run them with `cd server && npm test`.

## Questions to prepare for

- "Why in-process rooms, not Redis?" One process gives one serialised writer per match with no external pub/sub to run. The cost is that it cannot scale horizontally, so the scale answer is a shared pub/sub plus sharding.
- "What if Gemini is down?" Groq is tried next. If both are down the feed is unaffected: template commentary is already stored, moderation falls back to the blocklist, and Ask returns the deterministic answer.
- "What if the simulator timer dies?" A watchdog in `Registry.start` re-checks every room each minute and restarts a stopped loop. Failed ticks back off for 15 s.
