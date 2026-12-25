# Krikbuzz Live — real-time cricket match centre with AI

Mobile-first live match centre: a ball simulator that never stops, WebSocket fan-out to every fan, gap-free reconnect replay, over predictions with a live leaderboard, rate-limited and AI-moderated fan chat, grounded AI commentary and "Ask the match".

Deployment target: one long-running Node process (API + WebSocket hub + simulator + static SPA) on any always-on host, with Turso (libSQL) as the database. No Cloudflare.

## Architecture

| Piece | Implementation |
|---|---|
| API | Hono on Node (`@hono/node-server`), routes in `worker/src/index.ts`, entry in `worker/src/main.ts` |
| Realtime hub | One in-process `Room` per match (`worker/src/rooms.ts`) on the `ws` library: gap-free reconnect replay, heartbeat, slow-consumer drop |
| Simulator | The `demo` room's timer bowls a ball every 20 s (`BALL_INTERVAL_MS`, default 20000), forever, looping 5-over × 2-innings fixtures; other fixtures run only while someone watches |
| Storage | Turso / libSQL: users, matches, balls, predictions, chat. `worker/src/db.ts` is a thin adapter and a migration runner (`worker/migrations`, applied at startup, tracked in `_migrations`) |
| AI | Gemini, then Groq if Gemini yields nothing (both optional keys). Every output is grounding-checked; without keys, deterministic fallbacks are used |
| Client | React 19 + Vite + Tailwind 4 PWA (`frontend`), served by the same Node process in production |

The simulator, room state and chat rate limits live in process memory, so **run exactly one instance** of the server. Two instances would each bowl their own balls.

## Run locally

```powershell
cd worker; npm install; cd ..\frontend; npm install; cd ..
copy worker\.env.example worker\.env    # then edit the secrets
npm run dev    # API + WebSocket on :8787 (local SQLite file worker/data/krikbuzz.db) and web on :5173
```

Migrations are applied automatically when the server starts. To serve the built app from the server alone: `npm run build`, then `npm start` and open http://localhost:8787.

## App map

Hash-routed single page app, so every view has a shareable URL and the back button works.

| URL | Page |
|---|---|
| `#/` | Home: featured live match (scoreboard, latest commentary, AI Ask, prediction, top-5 leaderboard, chat preview) and all matches grouped Live / Upcoming / Results |
| `#/match/:id/:tab` | Match centre. Tabs: `overview` (default), `commentary`, `scorecard`, `statistics`, `overs`, `predict`, `leaderboard`, `chat` |
| `#/series` | Points table and series leaders |
| `#/news` | Auto-written match stories |
| `#/archives` | Completed matches, paginated |
| `#/real` | Real fixtures and scores (CricketData.org) |
| `#/admin` | Admin console (admin role) |
| `#/leaderboard` | Prediction leaderboard with a match selector |

## Deploy

1. Create the database and a token (Turso CLI):

```powershell
turso db create krikbuzz
turso db show krikbuzz --url          # libsql://krikbuzz-<org>.turso.io
turso db tokens create krikbuzz       # TURSO_AUTH_TOKEN
```

2. Build and run the server on an always-on host (a Dockerfile is included):

```powershell
npm run build                          # builds frontend/dist, which the server serves
docker build -t krikbuzz .
docker run -p 8787:8787 --env-file worker/.env krikbuzz
```

Set these environment variables on the host (never commit them): `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `JWT_SECRET` (16+ random characters), `ADMIN_PASSWORD` (strong, no default exists), and optionally `GEMINI_API_KEY`, `GROQ_API_KEY`, `CRICKETDATA_API_KEY`. Set `TRUST_PROXY=1` only if the host puts a reverse proxy in front that sets `X-Forwarded-For`; otherwise client IPs for rate limiting are taken from the TCP connection.

Migrations run on startup against the Turso database. The host must keep the process running: on a platform that sleeps idle services the simulator pauses while it sleeps and resumes on the next request.

## API contract

| Method / path | Auth | Notes |
|---|---|---|
| `GET /api/health` | – | `{ "status": "ok" }` |
| `POST /api/auth/signup`, `POST /api/auth/login` | – | `{ token, user }`; signup always creates a `fan`; password 6–128 chars; 5 failed logins / 10 min / IP+email → 429 (per process) |
| `GET /api/matches` | – | matches with live scorecard (`lastSeq`, `lastBallAt`, `momentumTrail`, …); cached 1 s |
| `GET /api/matches/:id` | – | `{ match }` (404 if unknown) |
| `GET /api/matches/:id/balls?since=<seq>` | – | `{ balls }` with `seq > since`, ascending |
| `WS /ws?matchId=<id>&since=<seq>` | – | replays missed balls in order, then live; messages: `ball` (increasing integer `seq`), `snapshot`, `commentary`, `chat`, `leaderboard_update`, `innings_summary`, `match_reset`, `match_completed`; `ping` → `pong` |
| `POST /api/matches/:id/predictions` | fan | `{ innings, over, bucket }`, bucket `0-5` / `6-10` / `11+`; 409 if the over started or already predicted |
| `GET /api/matches/:id/leaderboard` | – | ranked totals |
| `POST /api/matches/:id/chat` | fan | `{ text }`; 429 after 5 per 10 s per user; 422 when moderation blocks |
| `POST /api/matches/:id/ask` | – | `{ answer }`; 20 questions / min / IP |
| `POST /api/matches/:id/simulate` | admin | bowls one extra ball |
| `GET /api/news` | – | auto-written stories (results, 25+ run knocks, 3+ wicket spells, live scores), newest first; every line is built from recorded balls |
| `GET /api/archives?page=&pageSize=` | – | completed matches with result and top performers, newest first; `pageSize` 1–25, bad paging is 400 |
| `POST /api/matches/:id/view` | – | counts one view per visitor per match per 30 min (per process); `{ views, counted }` |
| `GET /api/real/matches` | – | real fixtures, live scores and results from CricketData.org (`{ matches, fetchedAt, stale }`); 503 when `CRICKETDATA_API_KEY` is unset, 502 when the provider is down and nothing is cached |
| `GET /api/admin/stats` | admin | real totals (users, predictions, chat, balls, matches) and connected sockets per match room |

`GET /api/matches/:id/leaderboard?scope=match|overall|streak` ranks this match (default), all matches, or the longest run of consecutive scoring predictions. Predictions use the match's `format` (`T10`, `T20`, `ODI`, `TEST`); each has its own three run ranges (T20: `0-5`, `6-10`, `11+`) and a bucket from another format is rejected with 400. Admin console: `#/admin`.

## Walkthrough answers

**How does a reconnecting fan get missed balls?** The client remembers the highest `seq` it has applied and reconnects with `since=<seq>` (exponential backoff with jitter, plus an immediate retry when the tab becomes visible or the network returns; a ping/pong heartbeat detects half-open sockets). In `MatchRoom.handleWebSocket` the socket is accepted into a *replaying* state before any further await: live broadcasts for it are queued, the missed balls are sent in order, a catch-up query closes the gap, the queue is flushed (dropping anything already sent) and the socket goes live in one synchronous step. `seq` is strictly increasing for the lifetime of a match id, including across simulator loops (`matches.seq_floor`), so a cursor never goes stale. A cursor from before a new fixture receives `match_reset` first. Covered by `tests/matchroom.test.ts` (ball broadcast mid-replay is neither lost, duplicated nor reordered).

**How do we stop the AI inventing stats?**
- *Commentary* is generated from a single ball's own fields, after the ball is broadcast (never on the live path). The output is rejected unless every number is one of that ball's numbers, it does not mention a wicket/six/four that did not happen, and it is one short line; otherwise a deterministic template is stored.
- *Ask the match* builds a JSON knowledge base from the stored balls (both innings, players, chase, partnership, last ball). Code decides refusals first (future, predictions, weather, venue, opinions, unknown players), answers recognised intents deterministically, and, when an LLM is configured, only lets it phrase answerable questions. Its answer is discarded unless every number appears in the knowledge base.

**What breaks first at 100,000 fans?** One Node process is a single-threaded broadcaster: the per-ball loop that sends to every socket saturates one CPU core first, before the database. Next are the REST reads each client makes on load (`/api/matches`, leaderboard) and the reconnect storm after a network blip, which hit Turso. Mitigations already in place: 1 s response caching, the leaderboard pushed inside the `leaderboard_update` event instead of 100k refetches, jittered client backoff, a heartbeat that reaps dead sockets, and dropping any client whose socket buffer passes 1 MB. Next steps (not built, not measured): fan out through a pub/sub layer to several relay processes, keep a recent-ball ring in memory so replay does not touch the database, and cache `/api/matches` in a CDN. Redis pub/sub is not used because there is one process and one ordered writer per match.

## Tests

```powershell
npm test            # server: unit + contract + room tests against a real libSQL database (temp file)
npm run typecheck   # server + frontend
```

Live Gemini checks (model availability, grounded commentary, moderation, Ask) are skipped unless a key is present:

```powershell
$env:GEMINI_API_KEY = "<your key>"; cd worker; npx vitest run tests/live-ai.test.ts
```

Not covered by automated tests: a remote Turso database (tests use a local libSQL file, which shares the SQL dialect but not network latency or limits), load behaviour, and browser E2E (the UI was checked by hand).

## Known limits

- Single instance only (see Architecture): room state, the simulator and the Login/Ask/view throttles are in process memory, so they are exact for one process and wrong for several.
- Every ball is a database write (about 2.2 row writes per ball, roughly 70k a day). Check this against your Turso plan's write allowance. If writes fail, the simulator backs off and retries every 15 s while reads keep working.
- Real feed: CricketData.org's free plan allows 100 requests/day. The upstream response is cached in the database for 20 minutes (at most 72 calls/day) and a failed refresh serves the last saved copy.
- Password hashing uses bcryptjs (cost 10) on the event loop, so a burst of logins briefly delays live broadcasts.
- Without `GEMINI_API_KEY`, commentary and Q&A are template based and moderation is a normalising blocklist.
- Gemini model ids are retired regularly. The client tries `gemini-3.1-flash-lite`, then `gemini-3.5-flash-lite`, then `gemini-flash-lite-latest`, falling through on 404/429/5xx, with one shared deadline per call. Moderation adds roughly 0.7–2 s to a chat POST; a provider failure falls back to the blocklist verdict.
