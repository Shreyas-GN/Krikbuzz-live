# Architecture

Krikbuzz Live is one Node process. It serves the REST API, the WebSocket feed, the ball simulator and the built React app from a single port, and it keeps its data in Turso (libSQL). I chose that over several services because the hard part of this product is keeping one ordered stream of balls correct, and one process makes that easy to reason about.

## Diagram

```
 Browser (React 19 PWA, hash router)
   |  REST  /api/*                |  WebSocket  /ws?matchId=&since=
   v                              v
 +------------------------------------------------------------+
 |  Node process  (Hono + ws)                                 |
 |                                                            |
 |  index.ts   REST routes, auth guards, rate limits          |
 |  main.ts    boot: migrations, admin seed, HTTP + WS server |
 |                                                            |
 |  rooms.ts   one Room per match id, held in memory          |
 |    - socket set, replay queue, heartbeat                   |
 |    - simulator timer (BALL_INTERVAL_MS)                    |
 |    - chat rate limit + moderation                          |
 |                                                            |
 |  matchLogic.ts  scorecard, scoring, leaderboard            |
 |  ai.ts          Gemini -> Groq -> deterministic fallback   |
 |  realFeed.ts    CricketData.org client + DB cache          |
 |  db.ts          libSQL adapter + migration runner          |
 +-----------------------------+------------------------------+
                               |
                 Turso / libSQL (SQLite dialect)
                 users, matches, balls, predictions,
                 chat_messages, feed_cache
```

External calls: Gemini and Groq (optional, commentary, moderation, Q&A), CricketData.org (optional, real fixtures). Both degrade to local behaviour when a key is missing or the provider fails.

## Request paths

A ball, start to finish. The room's timer asks `matchLogic` for the next ball, writes it to `balls`, and broadcasts it to every socket in the room. Commentary is generated afterwards, off the live path, and sent as a separate `commentary` message. A slow or failing AI call never delays a ball.

A reconnect. The client sends the highest `seq` it has applied. The server puts the socket into a replaying state before its first `await`, sends the missed balls in order, runs one more catch-up query for anything written meanwhile, flushes live messages that queued up (skipping any `seq` already sent), and then switches the socket to live in one synchronous step. Nothing can slip in between, so a fan sees every ball once and in order.

A prediction. `POST /api/matches/:id/predictions` checks the over has not started and the fan has not already predicted it. The database also enforces that with a unique key, so two racing requests cannot both win. When the over finishes, the room scores all predictions for it and pushes a `leaderboard_update`.

## Data model

| Table | Columns that matter | Constraints |
|---|---|---|
| `users` | `email`, `password_hash` (bcrypt), `name`, `role` | `email` unique; role is `fan` or `admin` |
| `matches` | `id`, `title`, `team_a`, `team_b`, `status`, `current_innings`, `target`, `format`, `seq_floor`, `views`, series fields, cached score text | `status` in `live`, `innings_break`, `upcoming`, `completed` |
| `balls` | `match_id`, `seq`, `innings`, `over_num`, `ball_in_over`, `batsman`, `bowler`, `runs`, `extras`, `extra_type`, `is_wicket`, `commentary` | `UNIQUE(match_id, seq)`; table is `WITHOUT ROWID` since migration 0006 |
| `predictions` | `match_id`, `user_id`, `innings`, `over_num`, `bucket`, `points_awarded` | `UNIQUE(match_id, user_id, innings, over_num)`; the bucket is checked against the match format in the API, not by the database |
| `chat_messages` | `match_id`, `user_id`, `user_name`, `text` | indexed on `(match_id, id DESC)` |
| `feed_cache` | `key`, `payload`, `fetched_at` | holds the last CricketData.org response |
| `_migrations` | applied file names | written by the runner in `db.ts` |

Scorecards, standings, news and leaderboards are computed from `balls` and `predictions` when asked. Nothing stores a running total that could drift from the balls.

`matches.seq_floor` exists because the demo match loops forever. When a fixture restarts, numbering continues from the floor instead of going back to 1, so a client cursor from before the restart is never ahead of the server. Clients with an older cursor get a `match_reset` message first.

## Trade-offs

One process, no pub/sub. Room state, the simulator, chat limits and the login and Ask throttles all live in memory. That is exact for one instance and wrong for two, so the README says to run exactly one. The alternative, Redis pub/sub with several relay processes, is the right next step at real scale, but it adds an operational burden this project does not need yet and I have not measured where the single process tops out.

Turso instead of a file on disk. A local SQLite file would be simpler, but a hosted libSQL database survives redeploys and the same migrations and queries run against both. The cost is network latency on every write, and about 2.2 row writes per ball, which matters on a metered plan.

Deterministic first, LLM second. Anything a fan might take as fact (commentary, answers, highlights) is built by code from recorded balls. The model only rephrases it, and its output is thrown away if it contains a number the code did not supply. This costs some fluency and keeps the app honest. Refusals (weather, future results, unknown players) are decided by code before any model sees the question.

Hash routing. Every view has a shareable URL and the server needs no catch-all route. The price is uglier URLs.

bcryptjs on the event loop. It is pure JavaScript and installs everywhere, but a burst of logins briefly delays live broadcasts. A native binding or a worker thread would fix that.

Polling is not used for the live feed. Clients get pushes over WebSocket. REST reads are cached for one second so a page load does not hit the database once per fan.

## What breaks first

At very high fan counts the per-ball loop that writes to every socket saturates one CPU core before the database does. After that come the REST reads every client makes on load and the reconnect storm after a network blip. The mitigations in place are the one-second cache, leaderboard data carried inside the `leaderboard_update` message, jittered client backoff, a heartbeat that reaps dead sockets, and dropping any client whose send buffer passes 1 MB. None of this has been load tested.

## Security notes

Passwords are hashed with bcrypt. Tokens are JWTs signed with `JWT_SECRET`. Signup can only create a `fan`; the admin account comes from environment variables. Failed logins are throttled per IP and email. Chat and Ask are rate limited. Client IPs for throttling come from the TCP connection unless `TRUST_PROXY=1`. Secrets are read from the environment only and `.env` is git-ignored.
