<div align="center">

<img src="docs/assets/logo.svg" alt="Krikbuzz Live logo" width="96" height="96">

# Krikbuzz Live

**Follow every ball. Call every over.**

A live cricket match centre. Scores, commentary and win probability update on their own, and fans predict each over, chat, and question the match.

[![CI](https://github.com/Shreyas-GN/Krikbuzz-live/actions/workflows/ci.yml/badge.svg)](https://github.com/Shreyas-GN/Krikbuzz-live/actions/workflows/ci.yml)
![Node 24](https://img.shields.io/badge/node-24-3c873a?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61dafb)
![Turso](https://img.shields.io/badge/database-Turso%20libSQL-4ff8d2?labelColor=0b0b0e)
[![License: MIT](https://img.shields.io/badge/license-MIT-e3ae00)](LICENSE)

### [Open the live site](https://krikbuzzlive.pages.dev)

[Live site](https://krikbuzzlive.pages.dev) · [Requirements](#requirements-scorecard) · [Try it](#try-it-in-60-seconds) · [Sitemap](#sitemap) · [Architecture](#how-it-fits-together) · [Getting started](#getting-started) · [Known limits](#known-limits)

<br>

<table>
  <tr>
    <td align="center"><img src="docs/screens/match.png" alt="Live match centre on a phone: score, last ball and over tracker" width="250"></td>
    <td align="center"><img src="docs/screens/predict.png" alt="Predict the over: drag the runs dial or tap a range" width="250"></td>
    <td align="center"><img src="docs/screens/leaderboard.png" alt="Community leaderboard with podium and your pinned position" width="250"></td>
  </tr>
  <tr>
    <td align="center"><b>Live</b><br><sub>Score, last ball, over tracker</sub></td>
    <td align="center"><b>Predict</b><br><sub>Drag the dial, or tap a range</sub></td>
    <td align="center"><b>Compete</b><br><sub>Podium and your rank</sub></td>
  </tr>
</table>

<sub>Screens captured at phone width (390 px) from the running app.</sub>

</div>

---

## Why it's worth a look

| | |
|---|---|
| <img src="docs/assets/icons/live.svg" alt="" width="32" height="32"> | **Live without refreshing.** Scores, commentary and win probability arrive over a WebSocket. After a dropped connection the app reconnects and fills in the balls you missed. |
| <img src="docs/assets/icons/predict.svg" alt="" width="32" height="32"> | **You play, not just watch.** Call each over's runs with a dial or three buttons. Exact range scores 10, one range away scores 3. Get it right and the screen celebrates. |
| <img src="docs/assets/icons/leaderboard.svg" alt="" width="32" height="32"> | **A board that pulls people back.** Names, points, rank movement, streaks. Your own position stays pinned, with the gap to the next fan. |
| <img src="docs/assets/icons/grounded.svg" alt="" width="32" height="32"> | **AI that can't make up stats.** Commentary and "Ask the match" run through code that rejects any number the data doesn't contain. No key set? The app still runs on plain templates. |

## Requirements scorecard

Codes are the requirement IDs from the assessment brief.

| Code | Requirement | Status | See it |
|---|---|---|---|
| **M1** | Auth and roles (`fan` / `admin`, enforced on the server) | Tested | Sign up in the app. Admin routes return 403 to fans |
| **M2** | Sequenced live feed and scoreboard | Tested | [Home](https://krikbuzzlive.pages.dev/#/), open a live match |
| **M3** | Realtime WebSocket and `since=<seq>` replay | Tested | Open a live match. Test: `matchroom` |
| **M4** | Predictions, locking, scoring (10 / 3), leaderboards | Tested | A match's **Predict** and **Ranks** tabs, and [Leaderboard](https://krikbuzzlive.pages.dev/#/leaderboard) |
| **M5** | Fan chat, 5 messages per 10 s limit (429), AI moderation (422) | Works. Blocklist only without an AI key | A match's **Fan wire** (chat) tab |
| **M6** | Non-blocking AI commentary and grounded "Ask the match" | Works. Templates without an AI key | Round chat button, bottom right of a match |
| **M7** | Responsive mobile UI, loading, empty and error states, accessibility | Checked by hand | Open the site on a phone |
| **G2** | AI innings summary (3 highlights) | Tested. Template text without an AI key | A match's overview, once an innings ends |
| **Bonus** | PWA with offline scorecard | Checked in Chrome by stopping the server and reloading | Install it, go offline, reopen |

<details>
<summary><b>Everything else, and what is not done</b></summary>

| Feature | Status |
|---|---|
| Win probability, news, archives, standings | Working |
| T20 and ODI tournaments, squads, players | Working |
| Real fixtures | Working with a key, 503 without |
| Admin console | Working |
| Multiple server instances | Not supported |
| Fan-out check (50 sockets) and hosted smoke test | Scripts in `scripts/`, see Testing |
| Load test at 100,000 fans | Not done |
| Browser end-to-end tests | Not written. UI checked by hand |

</details>

## Try it in 60 seconds

> 1. Open the [live site](https://krikbuzzlive.pages.dev) and tap a match marked **Live**. If none is live, open one from **Upcoming** or **Results**.
> 2. Sign up as a fan, tap **Predict over N**, then drag the dial. The range buttons follow it.
> 3. Lock your pick. When the over ends you see your points, and a celebration if you called it.
> 4. Open the **Ranks** tab to find yourself on the board.
> 5. Tap the round chat button and ask "Who is the top scorer?"

No account ships with a known password. Sign up as a fan on the live site. See [Test logins](#test-logins).

## How it fits together

One Node process serves the API, the WebSocket feed, the simulator and the web app. Data is in Turso (libSQL). [ARCHITECTURE.md](ARCHITECTURE.md) has the data model and trade-offs.

```mermaid
flowchart LR
    B["Browser<br/>React 19 PWA"] -- "REST" --> S
    B <-- "WebSocket<br/>since=seq replay" --> S
    subgraph S["Node process (Hono + ws)"]
        direction TB
        API["REST API"]
        R["Match rooms"]
        SIM["Simulator<br/>ball every 6 s / 20 s"]
        SIM --> R
        API --- R
    end
    S --> DB[("Turso libSQL")]
    S -. "Gemini, then Groq, then templates" .-> AI["AI providers"]
    S -. "optional" .-> CD["CricketData.org"]
```

| Piece | Technology | Location |
|---|---|---|
| API | Hono on Node | `server/src/index.ts`, `server/src/main.ts` |
| Live feed and simulator | `ws`, one in-memory room per match | `server/src/match/rooms.ts` |
| Database | libSQL, migrations at startup | `server/src/core/db.ts`, `server/migrations` |
| AI | Gemini, then Groq, then templates | `server/src/integrations/ai.ts` |
| Web app | React 19, Vite, Tailwind 4 | `frontend` |

## Contents

- [Features](#features)
- [Prediction game](#prediction-game)
- [Sitemap](#sitemap)
- [Getting started](#getting-started)
- [Test logins](#test-logins)
- [Configuration](#configuration)
- [Project structure](#project-structure)
- [API reference](#api-reference)
- [Testing](#testing)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Known limits](#known-limits)
- [Design notes](#design-notes)
- [AI usage log](#ai-usage-log)
- [Contributing and license](#contributing-and-license)

## Features

- Live scoreboard, ball-by-ball commentary, scorecard, statistics and over-by-over views.
- Win probability bar.
- Over predictions with a drag-to-guess runs dial (the three range buttons stay), a celebration when you call an over right, and a community leaderboard with a podium, live rank movement and your own position pinned in view. Boards cover one match, all matches, or longest streak.
- Live chat. Abusive messages are blocked.
- Mobile first: Umpire AI opens as a resizable bottom sheet, and overlays lock the page behind them.
- "Ask the match": answers come only from recorded match data, and anything it can't know is refused.
- Auto-written news, archives of finished matches, standings, teams, squads and player pages.
- Reconnects after a dropped connection and fills in the balls you missed.
- An AI summary with three highlights when an innings ends. The facts come from the stored balls; the AI only rewrites them and is rejected if it changes a number.
- Installable as a phone app (PWA). Once opened online, it reopens offline and shows the last scorecard it saw.

Tournament fixtures are simulated, and the current one bowls a ball every 20 seconds, which leaves fans a full over to make a pick. Real fixtures from CricketData.org have their own page.

## Prediction game

Before an over starts, pick a run range. In T20 the ranges are `0-5`, `6-10` and `11+`. Each format has its own three.

| Your pick | Points |
|---|---|
| Matches the over | 10 |
| One range away | 3 |
| Further off | 0 |

One prediction per fan per over. The over locks when its first ball is bowled. Points are awarded when it ends.

## Sitemap

Every view has its own address, and the app uses `#` routes, so these work on the [live site](https://krikbuzzlive.pages.dev) and locally. Any other address opens the home page. The routes come from `frontend/src/utils/useRoute.ts`.

| Address | Page |
|---|---|
| [`#/`](https://krikbuzzlive.pages.dev/#/) | Home. Featured live match, then all matches grouped Live, Upcoming, Results |
| `#/match/:id` | Match centre, overview tab (the default, left out of the address) |
| `#/match/:id/commentary` | Ball-by-ball commentary |
| `#/match/:id/scorecard` | Scorecard |
| `#/match/:id/squads` | Squads |
| `#/match/:id/statistics` | Statistics |
| `#/match/:id/overs` | Over by over |
| `#/match/:id/predict` | Predict the next over |
| `#/match/:id/leaderboard` | Match leaderboard (the Ranks tab) |
| `#/match/:id/chat` | Live fan chat |
| [`#/leaderboard`](https://krikbuzzlive.pages.dev/#/leaderboard) | Prediction leaderboard with a match picker |
| [`#/series`](https://krikbuzzlive.pages.dev/#/series) | Standings and series leaders |
| `#/series/:competition` | One competition's standings |
| [`#/teams`](https://krikbuzzlive.pages.dev/#/teams) | All teams |
| `#/team/:code` | Team page, schedule tab (the default) |
| `#/team/:code/standings` | Team standings |
| `#/team/:code/stats` | Team stats |
| `#/team/:code/squad` | Team squad |
| `#/player/:code/:slug` | Player page |
| [`#/news`](https://krikbuzzlive.pages.dev/#/news) | Match stories |
| [`#/archives`](https://krikbuzzlive.pages.dev/#/archives) | Completed matches |
| [`#/real`](https://krikbuzzlive.pages.dev/#/real) | Real fixtures (CricketData.org) |
| [`#/admin`](https://krikbuzzlive.pages.dev/#/admin) | Admin console (admin account only) |

Match ids look like `m-t20-01` or `w-odi-07`. Open a match from the home page to see its id in the address.

## Getting started

Needs Node.js 24 and npm. The AI and real-feed keys are optional.

```powershell
cd server; npm install; cd ..\frontend; npm install; cd ..
copy server\.env.example server\.env
npm run dev
```

Open http://localhost:5173. The API and WebSocket run on port 8787. Tables are created on first start, and data goes to `server/data/krikbuzz.db`.

To serve the built app from the server alone: `npm run build`, `npm start`, then open http://localhost:8787.

## Test logins

No account ships with a known password. The admin is created on first start from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `server/.env`, and skipped if `ADMIN_PASSWORD` is empty.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@krikbuzz.live` | Your `ADMIN_PASSWORD` (`change-me-strong-password` in the example file) |
| Fan | Any | Sign up in the app. Signup always creates a fan |

**Local and hosted.** On the hosted app anyone can sign up as a fan straight away, with no pre-seeded login. `POST /api/matches/:id/simulate` and `#/admin` need the admin account, whose password is the `ADMIN_PASSWORD` set in the host's environment. It is not published here.

## Configuration

<details>
<summary><b>Environment variables</b></summary>

<br>

Set in `server/.env` locally or as host environment variables. Never commit real values.

| Variable | Default | Purpose |
|---|---|---|
| `TURSO_DATABASE_URL` | `file:./data/krikbuzz.db` | Database. Use a `libsql://` URL in production |
| `TURSO_AUTH_TOKEN` | none | Required for a hosted database |
| `JWT_SECRET` | none | Required. 16+ random characters |
| `ADMIN_EMAIL` | `admin@krikbuzz.live` | Admin account email |
| `ADMIN_PASSWORD` | none | Creates the admin account |
| `PORT` | `8787` | HTTP and WebSocket port |
| `BALL_INTERVAL_MS` | `20000` | Pace of tournament matches |
| `TRUST_PROXY` | off | `1` only behind a proxy that sets `X-Forwarded-For` |
| `GEMINI_API_KEY` | none | AI commentary, moderation, Ask phrasing |
| `GROQ_API_KEY` | none | Backup AI provider |
| `GROQ_MODEL` | `openai/gpt-oss-20b`, then `openai/gpt-oss-120b` | Model to try first |
| `CRICKETDATA_API_KEY` | none | Real fixtures page |

</details>

## Project structure

<details>
<summary><b>Repository layout</b></summary>

```text
.
├── server/              Node API, WebSocket feed, simulator
│   ├── src/
│   │   ├── core/        database adapter, auth
│   │   ├── match/       match logic, rooms, formats, news
│   │   ├── tournament/  fixtures, standings, squads, stats
│   │   ├── integrations/ AI providers, real cricket feed
│   │   ├── index.ts     REST routes
│   │   └── main.ts      boot
│   ├── migrations/      numbered SQL files, applied at startup
│   └── tests/
├── frontend/            React app
│   └── src/
│       ├── components/  match, fans, tournament, layout, account, ui
│       ├── utils/       hooks and helpers
│       └── App.tsx
├── shared/              pure code used by server and frontend
├── docs/                assets, screens, knowledge base, walkthrough notes
├── scripts/dev.mjs      starts server and web app together
└── Dockerfile
```

</details>

## API reference

<details>
<summary><b>REST and WebSocket endpoints</b></summary>

<br>

| Method / path | Auth | Notes |
|---|---|---|
| `GET /api/health` | – | `{ "status": "ok" }` |
| `POST /api/auth/signup`, `POST /api/auth/login` | – | `{ token, user }`. Password 6–128 chars. 5 failed logins per 10 min per IP+email returns 429 |
| `GET /api/matches` | – | Matches with live scorecard. Cached 1 s |
| `GET /api/matches/:id` | – | `{ match }`, 404 if unknown |
| `GET /api/matches/:id/balls?since=<seq>` | – | `{ balls }` with `seq > since`, ascending |
| `WS /ws?matchId=<id>&since=<seq>` | – | Replays missed balls, then live. Messages: `ball`, `snapshot`, `commentary`, `chat`, `leaderboard_update`, `innings_summary`, `match_reset`, `match_completed`. `ping` gets `pong` |
| `POST /api/matches/:id/predictions` | fan | `{ innings, over, bucket }`. 409 if the over started or is already predicted. 400 if the bucket doesn't fit the match format |
| `GET /api/matches/:id/predictions` | fan | The caller's predictions |
| `GET /api/matches/:id/predictions/distribution` | – | How fans split across the ranges for an over |
| `GET /api/matches/:id/leaderboard?scope=match\|overall\|streak` | – | Ranked totals. Default `match` |
| `GET /api/matches/:id/chat` | – | Recent messages |
| `POST /api/matches/:id/chat` | fan | `{ text }`. 429 after 5 per 10 s per user. 422 if moderation blocks |
| `POST /api/matches/:id/ask` | – | `{ answer }`. 20 per minute per IP |
| `POST /api/matches/:id/view` | – | One view per visitor per match per 30 min. `{ views, counted }` |
| `POST /api/matches/:id/simulate` | admin | Bowls one extra ball |
| `GET /api/news` | – | Auto-written stories, newest first |
| `GET /api/archives?page=&pageSize=` | – | Completed matches. `pageSize` 1–25, bad paging is 400 |
| `GET /api/series` | – | Points table and series leaders |
| `GET /api/competitions`, `/api/teams`, `/api/teams/:code`, `/api/teams/:code/players/:slug`, `/api/players` | – | Tournament, squad and player data |
| `GET /api/real/matches` | – | `{ matches, fetchedAt, stale }`. 503 without a key, 502 if the provider is down and nothing is cached |
| `GET /api/admin/stats` | admin | Totals and connected sockets per room |

Match formats are `T10`, `T20`, `ODI` and `TEST`, each with its own three ranges.

</details>

## Testing

```powershell
npm test
npm run typecheck
```

Server tests run against a local libSQL file. Typecheck covers server and web app. Live Gemini checks are skipped without a key:

```powershell
$env:GEMINI_API_KEY = "<your key>"; cd server; npx vitest run tests/live-ai.test.ts
```

Two scripts run against any deployment, local or hosted (they need `server/node_modules`):

```powershell
node scripts/smoke.mjs https://<api-host> demo          # 15 contract checks: auth, replay, predictions, chat 422/429, ask, roles
node scripts/load-test.mjs wss://<api-host> demo 50 30  # 50 sockets for 30 s: fan-out spread, ball gap, order, duplicates
```

Measured locally (one process, 50 sockets on `demo`, local SQLite): every live ball reached all 50 clients within 3 ms of each other (spread p95 2.8 ms), balls arrived 2.0 s apart, with no ordering faults or duplicates. This measures server fan-out only, not network latency, and not a remote Turso database. The smoke test creates one throwaway fan account per run.

Not covered: 100,000-fan load, a remote Turso database, browser end-to-end flows, and the offline service worker (checked by hand in Chrome only).

## Deployment

**API and database.**

```powershell
turso db create krikbuzz
turso db show krikbuzz --url
turso db tokens create krikbuzz
npm run build
docker build -t krikbuzz .
docker run -p 8787:8787 --env-file server/.env krikbuzz
```

Set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `JWT_SECRET` and `ADMIN_PASSWORD` on the host. Migrations run on startup. Use an always-on host: on one that sleeps idle services, the simulator pauses until the next request.

**Web app on Cloudflare Pages.** The hosted frontend is a direct upload, so a push to GitHub does not update it. After logging in with `npx wrangler login`, publish with:

```powershell
cd frontend; npm run deploy
```

It builds against the hosted API and uploads `dist/`. Override with `VITE_API_URL` or `PAGES_PROJECT`.

## Troubleshooting

<details>
<summary><b>Common problems</b></summary>

<br>

| Symptom | Cause |
|---|---|
| Admin login fails | `ADMIN_PASSWORD` was empty on first start, or the admin already existed. Changing the password in `.env` later does not update an existing admin |
| `#/real` returns 503 / 502 | No `CRICKETDATA_API_KEY` / provider down with nothing cached |
| Login returns 429 | Five failed attempts in 10 minutes. Wait |
| Balls stop appearing | Database writes are failing, often a plan limit. The simulator retries every 15 s |
| Two servers show different matches | More than one instance is running |

</details>

## Known limits

- One instance only. Room state, the simulator and the login, Ask and view throttles live in process memory.
- Every ball is a database write, about 2.2 rows per ball and roughly 70k a day. Check your Turso plan. If writes fail, the simulator backs off and retries every 15 s while reads keep working.
- CricketData.org's free plan allows 100 requests a day. Responses are cached for 20 minutes (at most 72 calls a day), and a failed refresh serves the last saved copy.
- bcryptjs runs on the event loop, so a burst of logins briefly delays live broadcasts.
- Gemini model ids retire often. The client tries `gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`, then `gemini-flash-lite-latest`, moving on after a 404, 429 or 5xx. Moderation adds about 0.7–2 s to a chat post.

## Design notes

**Reconnect without gaps.** The client keeps the highest `seq` it applied and reconnects with `since=<seq>`, backing off with jitter. The server queues live broadcasts for the socket, sends the missed balls in order, runs a catch-up query, flushes the queue minus anything already sent, and goes live in one synchronous step. `seq` only increases for a match id, even across simulator loops (`matches.seq_floor`). Tested in `tests/matchroom.test.ts`.

**AI cannot invent stats.** Commentary is built from one ball's own fields and rejected if it contains a number, wicket, six or four that ball doesn't have. Ask builds a fact base from stored balls. Code decides refusals (future, weather, venue, opinions, unknown players) and answers known questions itself. A model may only rephrase, and its answer is dropped if it has a number not in the fact base.

**What breaks first at 100,000 fans.** The per-ball send loop saturates one CPU core before the database does, then the REST reads on page load and the reconnect burst after a network blip. In place: 1 s response caching, leaderboard data inside `leaderboard_update`, jittered backoff, a heartbeat that drops dead sockets, and dropping clients whose buffer passes 1 MB. Not built or measured: pub/sub fan-out to several relay processes, an in-memory recent-ball buffer, a CDN in front of `/api/matches`.

## AI usage log

I built this with Claude Code (Anthropic) as a pair programmer. It drafted and edited most of the server, frontend, tests and these docs. I set the requirements, reviewed diffs and ran the tests. The commit history shows what changed.

At runtime the app calls Gemini, then Groq, behind code that checks every output:

| Use | Guard |
|---|---|
| Ball commentary | Rejected unless every number is from that ball. Template stored instead |
| Chat moderation | Blocklist verdict if the provider fails |
| Ask the match | Dropped if it has a number not in the match data |
| Innings highlights | Same number check. Template fallback |

With no keys set, all four use plain code and the app still runs.

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md). Released under the [MIT License](LICENSE).
