# Architecture

One Node process serves the REST API, the WebSocket feed, the ball simulator and the built React app on a single port. Data is in Turso (libSQL). Setup and API are in the [README](README.md).

Update this file in the same change that alters a table, a WebSocket message, a module boundary or a decision below.

## System

<div align="center">
<img src="docs/assets/architecture.svg" alt="Architecture diagram" width="900">
</div>

The same structure as text:

```mermaid
flowchart TB
  B["Browser: React 19 PWA"]
  subgraph N["Node process (Hono + ws)"]
    I["index.ts: REST routes, auth, rate limits"]
    R["rooms.ts: one Room per match<br/>sockets, replay, simulator, chat"]
    M["matchLogic.ts: scorecard, scoring, leaderboard"]
    A["ai.ts: Gemini, Groq, templates"]
    F["realFeed.ts: CricketData.org + cache"]
    D["db.ts: libSQL adapter, migrations"]
  end
  T[("Turso / libSQL")]
  B -- "REST /api/*" --> I
  B -- "WS /ws?matchId&since" --> R
  I --> M
  R --> M
  R --> A
  I --> A
  I --> F
  M --> D
  F --> D
  D --> T
  A -. "optional" .-> G["Gemini / Groq"]
  F -. "optional" .-> C["CricketData.org"]
```

Rooms are in memory, so there is exactly one server instance. See Decisions.

## Modules

Server code is in `server/src`, grouped by what it is about, not by file type.

| Path | Owns |
|---|---|
| `main.ts` | Boot: migrations, admin seed, tournament seed, HTTP and WS server |
| `index.ts` | REST routes, JWT guards, throttles |
| `core/db.ts` | Database adapter and migration runner |
| `core/auth.ts` | Token signing, role guards, admin seeding |
| `match/rooms.ts` | Per-match sockets, replay, simulator timer, chat. Database writes are serialised per room |
| `match/matchLogic.ts` | Ball generation, scorecard, prediction scoring, leaderboards |
| `match/formats.ts`, `match/news.ts` | Format rules and pacing, auto-written news and archives |
| `tournament/` | `tournament.ts` fixtures, `series.ts` standings, `squads.ts` teams and players, `tournamentStats.ts` leaders |
| `integrations/ai.ts` | Provider calls and the checks on their output |
| `integrations/realFeed.ts` | Real fixtures and the 20-minute cache |

`shared/` at the repo root holds pure, dependency-free code used by both the server and the web app: `winProbability.ts` and `playerStats.ts`. Nothing in it may import from `server/` or `frontend/`.

## Flows

**Ball.** The room timer asks `matchLogic` for the next ball, writes it to `balls`, and broadcasts it. Commentary is generated afterwards and sent as a separate `commentary` message, so a slow AI call never delays a ball.

**Reconnect.** The client sends its highest applied `seq`. The server marks the socket as replaying before its first `await`, sends missed balls in order, queries once more for balls written meanwhile, flushes queued live messages (skipping any `seq` already sent), then goes live. A cursor older than a fixture restart gets `match_reset` first.

**Prediction.** The API rejects a prediction if the over has started or the fan already predicted it. The unique key on `predictions` settles any race. When the over ends, the room scores every prediction for it and sends `leaderboard_update`.

## WebSocket messages

`ball`, `snapshot`, `commentary`, `chat`, `leaderboard_update`, `innings_summary`, `match_reset`, `match_completed`. The client sends `ping` and receives `pong`. Every `ball` carries an integer `seq` that only increases for a match id.

## Data model

| Table | Key columns | Constraints |
|---|---|---|
| `users` | `email`, `password_hash`, `name`, `role` | `email` unique. Role is `fan` or `admin` |
| `matches` | `id`, `team_a`, `team_b`, `status`, `current_innings`, `target`, `format`, `seq_floor`, `views`, series and score fields | Status is `live`, `innings_break`, `upcoming` or `completed` |
| `balls` | `match_id`, `seq`, `innings`, `over_num`, `ball_in_over`, `batsman`, `bowler`, `runs`, `extras`, `extra_type`, `is_wicket`, `commentary` | `UNIQUE(match_id, seq)`. `WITHOUT ROWID` |
| `predictions` | `match_id`, `user_id`, `innings`, `over_num`, `bucket`, `points_awarded` | `UNIQUE(match_id, user_id, innings, over_num)`. The API checks the bucket against the match format |
| `chat_messages` | `match_id`, `user_id`, `user_name`, `text` | Index on `(match_id, id DESC)` |
| `feed_cache` | `key`, `payload`, `fetched_at` | Last CricketData.org response |
| `_migrations` | `name`, `applied_at` | Written by the migration runner |

Scorecards, standings, news and leaderboards are computed from `balls` and `predictions` on request. No running total is stored.

Schema changes go in a new numbered file in `server/migrations`. Never edit an applied one.

## Decisions

**One process, no pub/sub.** Room state, the simulator and the throttles are in memory, so they are exact for one instance and wrong for two. Several relay processes behind Redis pub/sub is the next step at scale. It is not built, and the point where one process runs out has not been measured.

**Turso over a local file.** Data survives redeploys, and tests and production share one SQL dialect. The cost is network latency on writes, about 2.2 row writes per ball.

**Code first, model second.** Commentary, answers and highlights come from recorded balls. A model may only rephrase, and its output is dropped if it holds a number the code didn't supply. Refusals are decided by code before a model sees the question.

**Hash routing.** Every view has a shareable URL and the server needs no catch-all route.

**bcryptjs.** Pure JavaScript, installs anywhere, but runs on the event loop. A login burst delays broadcasts briefly. A native binding or worker thread would fix it.

**Push, not polling.** Clients receive balls over WebSocket. REST reads are cached for 1 s.

## Scaling limits

At high fan counts the per-ball send loop saturates one core before the database does. Next come page-load REST reads and the reconnect burst after a network blip. In place: 1 s response cache, leaderboard data inside `leaderboard_update`, jittered client backoff, a heartbeat that drops dead sockets, and dropping any client whose buffer passes 1 MB. None of it is load tested.

## Security

- Passwords: bcrypt. Sessions: JWT signed with `JWT_SECRET`.
- Signup creates only fans. The admin comes from environment variables.
- Failed logins are throttled per IP and email. Chat and Ask are rate limited.
- Client IPs for throttling come from the TCP connection unless `TRUST_PROXY=1`.
- Secrets come from the environment only. `.env` is git-ignored.
