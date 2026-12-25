# Krikbuzz Live

A live cricket match centre where every ball appears the moment it is bowled, and fans can predict, chat and ask questions while they watch.

## Contents

1. [What it is](#what-it-is)
2. [Who it is for](#who-it-is-for)
3. [What you can do](#what-you-can-do)
4. [The prediction game](#the-prediction-game)
5. [Tour of the app](#tour-of-the-app)
6. [Getting started](#getting-started)
7. [Test logins](#test-logins)
8. [Configuration](#configuration)
9. [Feature status](#feature-status)
10. [How it is built](#how-it-is-built)
11. [API reference](#api-reference)
12. [Testing](#testing)
13. [Deployment](#deployment)
14. [Troubleshooting](#troubleshooting)
15. [Known limits](#known-limits)
16. [Design questions answered](#design-questions-answered)
17. [AI usage log](#ai-usage-log)
18. [Repository layout](#repository-layout)

## What it is

Krikbuzz Live is a mobile-first website for following cricket as it happens. Open it and you see a scoreboard that updates by itself, ball-by-ball commentary, a scorecard, win probability, and the other fans watching the same match.

It also turns watching into something you play. Before each over starts, you guess how many runs it will bring. A leaderboard ranks everyone, so friends can compare who reads the game best.

The demo match never ends: a built-in simulator bowls a ball every 20 seconds and loops through fixtures, so there is always something live to see. Real fixtures and scores from CricketData.org sit on their own page.

## Who it is for

- Fans who want a fast, clean scoreboard on their phone without ads or clutter.
- Friend groups who like a friendly guessing game during a match.
- Anyone who wants to ask a quick question ("who is top scorer?", "what is the required run rate?") and get an answer they can trust.
- Match admins who need to see how many people are using the app and nudge a demo match along.

## What you can do

| If you want to... | Use... |
|---|---|
| See the score right now | The home page scoreboard, which updates without refreshing |
| Follow every delivery | Commentary tab, one short line per ball |
| Dig into the match | Scorecard, statistics and over-by-over tabs |
| Know who is winning | The win probability bar |
| Guess an over's runs | Predict tab (needs a free account) |
| See who is ahead | Leaderboard for this match, all matches, or longest streak |
| Talk to other fans | Live chat (needs an account; abusive messages are blocked) |
| Ask about the match | "Ask the match", answered only from recorded match data |
| Read the story of a match | News page, auto-written from what happened |
| Look back | Archives of completed matches |
| Check tournaments | Standings, teams, squads and player pages |
| Keep going after a dropped connection | Nothing. The app reconnects and fills in any balls you missed |

You can install it on a phone's home screen, since it is a progressive web app.

## The prediction game

Pick a run range for an upcoming over. Each format has its own three ranges. In T20 they are `0-5`, `6-10` and `11+`.

| Result | Points |
|---|---|
| Your range matches the over | 10 |
| Your range is one step away | 3 |
| Anything else | 0 |

Rules: one prediction per fan per over, and an over locks as soon as its first ball is bowled. Points are awarded when the over ends. The leaderboard can rank this match, every match, or the longest run of consecutive scoring predictions.

## Tour of the app

Every screen has its own web address, so you can share a link to a match tab and the back button behaves.

| Address | What you see |
|---|---|
| `#/` | The featured live match (scoreboard, latest commentary, Ask, prediction, top-5 leaderboard, chat preview), then all matches grouped Live, Upcoming and Results |
| `#/match/:id/:tab` | The match centre. Tabs: `overview` (default), `commentary`, `scorecard`, `statistics`, `overs`, `predict`, `leaderboard`, `chat` |
| `#/leaderboard` | Prediction leaderboard with a match picker |
| `#/series` | Points table and series leaders |
| `#/news` | Auto-written match stories |
| `#/archives` | Completed matches, paginated |
| `#/real` | Real fixtures and scores from CricketData.org |
| `#/admin` | Admin console (admin accounts only) |

## Getting started

### Requirements

- Node.js 24 (the Dockerfile uses `node:24-slim`) and npm.
- Nothing else for a local run. The database is a local SQLite file, and the AI and real-feed keys are optional.

### Run it locally

```powershell
cd worker; npm install; cd ..\frontend; npm install; cd ..
copy worker\.env.example worker\.env
npm run dev
```

Then open http://localhost:5173. The API and WebSocket listen on port 8787 and the web app on 5173. Database tables are created automatically on first start, and data is stored in `worker/data/krikbuzz.db`.

To serve the finished app from the server alone, run `npm run build`, then `npm start`, and open http://localhost:8787.

## Test logins

Nothing ships with a known password. The admin account is created on first start from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `worker/.env`, and is skipped when `ADMIN_PASSWORD` is empty.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@krikbuzz.live` | The `ADMIN_PASSWORD` you set (the example file uses `change-me-strong-password`) |
| Fan | Any address | Sign up in the app, 6 to 128 characters. Signup always creates a fan |

These are for local testing. Use a real password for anything deployed.

## Configuration

Set these in `worker/.env` locally, or as environment variables on the host. Never commit real values.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `TURSO_DATABASE_URL` | Yes | `file:./data/krikbuzz.db` | Database location. Use a `libsql://` URL in production |
| `TURSO_AUTH_TOKEN` | Production | none | Token for the hosted database |
| `JWT_SECRET` | Yes | none | Signs login tokens. At least 16 random characters |
| `ADMIN_EMAIL` | No | `admin@krikbuzz.live` | Email of the admin account |
| `ADMIN_PASSWORD` | No | none | Creates the admin account. No default exists |
| `PORT` | No | `8787` | HTTP and WebSocket port |
| `BALL_INTERVAL_MS` | No | `20000` | Time between simulated balls. Use `2700` for a fast demo |
| `TRUST_PROXY` | No | off | Set to `1` only behind a reverse proxy that sets `X-Forwarded-For` |
| `GEMINI_API_KEY` | No | none | Enables AI commentary, moderation and Q&A phrasing |
| `GROQ_API_KEY` | No | none | Backup AI provider if Gemini returns nothing |
| `GROQ_MODEL` | No | `openai/gpt-oss-20b`, then `openai/gpt-oss-120b` | Groq model to try first |
| `CRICKETDATA_API_KEY` | No | none | Enables the real fixtures page |

## Feature status

| Feature | Status |
|---|---|
| Live simulator (demo match, forever) | Working, tested |
| Live feed with automatic catch-up after a dropped connection | Working, tested |
| Over predictions, scoring and leaderboards | Working, tested |
| Fan chat with rate limit and moderation | Working. Falls back to a word blocklist without an AI key |
| AI commentary and "Ask the match" | Working. Template-based without an AI key |
| Win probability, news, archives, standings | Working |
| T20 and ODI tournaments, squads, team and player pages | Working |
| Real fixtures (CricketData.org) | Working with a key, returns 503 without one |
| Admin console | Working |
| More than one server instance | Not supported, see [Known limits](#known-limits) |
| Load testing at 100,000 fans | Not done. The scaling notes are reasoning, not measurements |
| Browser end-to-end tests | Not written. The UI was checked by hand |

## How it is built

One Node server does everything: the API, the live feed, the simulator and the web app. Data lives in a Turso (SQLite-compatible) database. The browser app is React with Vite and Tailwind.

| Piece | Technology | Where |
|---|---|---|
| API | Hono on Node | `worker/src/index.ts`, entry `worker/src/main.ts` |
| Live feed | WebSockets (`ws`), one in-memory room per match | `worker/src/rooms.ts` |
| Simulator | Timer inside the demo room | `worker/src/rooms.ts` |
| Database | Turso / libSQL, migrations run at startup | `worker/src/db.ts`, `worker/migrations` |
| AI | Gemini, then Groq, then plain templates | `worker/src/ai.ts` |
| Web app | React 19, Vite, Tailwind 4, installable PWA | `frontend` |

Run exactly one server instance. The simulator and rooms live in memory, so two instances would each bowl their own balls. The diagram, data model and trade-offs are in [ARCHITECTURE.md](ARCHITECTURE.md).

## API reference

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
| `GET /api/series` | – | points table and series leaders |
| `GET /api/competitions`, `GET /api/teams`, `GET /api/teams/:code`, `GET /api/teams/:code/players/:slug`, `GET /api/players` | – | tournament, squad and player data |
| `GET /api/matches/:id/chat` | – | recent chat messages |
| `GET /api/matches/:id/predictions` | fan | the caller's own predictions |
| `GET /api/matches/:id/predictions/distribution` | – | how fans split across the ranges for an over |
| `GET /api/admin/stats` | admin | real totals (users, predictions, chat, balls, matches) and connected sockets per match room |

`GET /api/matches/:id/leaderboard?scope=match|overall|streak` ranks this match (default), all matches, or the longest run of consecutive scoring predictions. Predictions use the match's `format` (`T10`, `T20`, `ODI`, `TEST`); each has its own three run ranges (T20: `0-5`, `6-10`, `11+`) and a bucket from another format is rejected with 400. Admin console: `#/admin`.

## Testing

```powershell
npm test
npm run typecheck
```

`npm test` runs the server tests against a real local database file: unit, API contract and live-feed room tests. `npm run typecheck` checks both the server and the web app. The AI tests that call Gemini are skipped unless a key is present:

```powershell
$env:GEMINI_API_KEY = "<your key>"; cd worker; npx vitest run tests/live-ai.test.ts
```

Not covered: a remote Turso database (tests use a local file, so network latency and limits are untested), load behaviour, and browser end-to-end flows.

## Deployment

1. Create the database and a token with the Turso CLI:

```powershell
turso db create krikbuzz
turso db show krikbuzz --url
turso db tokens create krikbuzz
```

2. Build and run on a host that stays on. A Dockerfile is included:

```powershell
npm run build
docker build -t krikbuzz .
docker run -p 8787:8787 --env-file worker/.env krikbuzz
```

3. Set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `JWT_SECRET` and `ADMIN_PASSWORD` on the host, plus any optional keys from [Configuration](#configuration).

Migrations run on startup. If the host puts idle services to sleep, the simulator pauses while it sleeps and resumes on the next request.

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| No admin login works | `ADMIN_PASSWORD` was empty on first start, so no admin was created. Set it and restart. If the admin row already exists, a later password change in `.env` does not update it |
| `#/real` shows an error 503 | `CRICKETDATA_API_KEY` is not set |
| `#/real` shows an error 502 | The provider is down and nothing is cached yet |
| Commentary reads like templates | No `GEMINI_API_KEY` or `GROQ_API_KEY`, or the provider failed and the fallback ran |
| Login returns 429 | Five failed attempts in ten minutes from one IP and email. Wait ten minutes |
| Balls stop appearing | The database rejected writes (often a plan limit). The simulator retries every 15 seconds |
| Two servers show different matches | You are running more than one instance. Run one |
| Port already in use | Another process holds 8787 or 5173. Stop it or change `PORT` |

## Known limits

- Single instance only (see [How it is built](#how-it-is-built)): room state, the simulator and the Login/Ask/view throttles are in process memory, so they are exact for one process and wrong for several.
- Every ball is a database write (about 2.2 row writes per ball, roughly 70k a day). Check this against your Turso plan's write allowance. If writes fail, the simulator backs off and retries every 15 s while reads keep working.
- Real feed: CricketData.org's free plan allows 100 requests/day. The upstream response is cached in the database for 20 minutes (at most 72 calls/day) and a failed refresh serves the last saved copy.
- Password hashing uses bcryptjs (cost 10) on the event loop, so a burst of logins briefly delays live broadcasts.
- Without `GEMINI_API_KEY`, commentary and Q&A are template based and moderation is a normalising blocklist.
- Gemini model ids are retired regularly. The client tries `gemini-3.1-flash-lite`, then `gemini-3.5-flash-lite`, then `gemini-flash-lite-latest`, falling through on 404/429/5xx, with one shared deadline per call. Moderation adds roughly 0.7–2 s to a chat POST; a provider failure falls back to the blocklist verdict.

## Design questions answered

**How does a reconnecting fan get missed balls?** The client remembers the highest `seq` it has applied and reconnects with `since=<seq>` (exponential backoff with jitter, plus an immediate retry when the tab becomes visible or the network returns; a ping/pong heartbeat detects half-open sockets). In `MatchRoom.handleWebSocket` the socket is accepted into a *replaying* state before any further await: live broadcasts for it are queued, the missed balls are sent in order, a catch-up query closes the gap, the queue is flushed (dropping anything already sent) and the socket goes live in one synchronous step. `seq` is strictly increasing for the lifetime of a match id, including across simulator loops (`matches.seq_floor`), so a cursor never goes stale. A cursor from before a new fixture receives `match_reset` first. Covered by `tests/matchroom.test.ts` (ball broadcast mid-replay is neither lost, duplicated nor reordered).

**How do we stop the AI inventing stats?**
- *Commentary* is generated from a single ball's own fields, after the ball is broadcast (never on the live path). The output is rejected unless every number is one of that ball's numbers, it does not mention a wicket/six/four that did not happen, and it is one short line; otherwise a deterministic template is stored.
- *Ask the match* builds a JSON knowledge base from the stored balls (both innings, players, chase, partnership, last ball). Code decides refusals first (future, predictions, weather, venue, opinions, unknown players), answers recognised intents deterministically, and, when an LLM is configured, only lets it phrase answerable questions. Its answer is discarded unless every number appears in the knowledge base.

**What breaks first at 100,000 fans?** One Node process is a single-threaded broadcaster: the per-ball loop that sends to every socket saturates one CPU core first, before the database. Next are the REST reads each client makes on load (`/api/matches`, leaderboard) and the reconnect storm after a network blip, which hit Turso. Mitigations already in place: 1 s response caching, the leaderboard pushed inside the `leaderboard_update` event instead of 100k refetches, jittered client backoff, a heartbeat that reaps dead sockets, and dropping any client whose socket buffer passes 1 MB. Next steps (not built, not measured): fan out through a pub/sub layer to several relay processes, keep a recent-ball ring in memory so replay does not touch the database, and cache `/api/matches` in a CDN. Redis pub/sub is not used because there is one process and one ordered writer per match.

## AI usage log

Two separate uses, kept apart on purpose.

Building the project: I wrote the code with Claude Code (Anthropic) as a pair-programmer. It drafted and edited most of the server, the frontend and the tests, and also wrote the first versions of this README and ARCHITECTURE.md. I set the requirements, reviewed the diffs and ran the test suite myself. Treat the commit history as the record of what changed and when.

Inside the product, at runtime:

| Where | Model | What it does | What stops it inventing things |
|---|---|---|---|
| Ball commentary | Gemini, then Groq | One short line per ball, after the ball is broadcast | Rejected unless every number is from that ball; a template line is stored instead |
| Chat moderation | Gemini, then Groq | Blocks abuse before a message is posted | Falls back to a blocklist if the provider fails |
| Ask the match | Gemini, then Groq | Rephrases an answer code already worked out | Discarded if it contains a number missing from the match data |
| Innings highlights | Gemini, then Groq | Polishes a summary built from recorded balls | Same number check, template fallback |

With no API keys set, all four fall back to deterministic code and the app still runs.

## Repository layout

| Path | Contents |
|---|---|
| `worker/src` | Server: routes, rooms, match logic, AI, auth, data feeds |
| `worker/migrations` | Numbered SQL migrations, applied at startup |
| `worker/tests` | Server test suite |
| `worker/.env.example` | Template for local configuration |
| `frontend/src` | React app: components, hooks, utilities |
| `scripts/dev.mjs` | Starts the API and web app together for development |
| `Dockerfile` | Single-image production build |
| `ARCHITECTURE.md` | Diagram, data model and trade-offs |
| `KNOWLEDGE_BASE.md` | What "Ask the match" can and cannot answer |
| `WALKTHROUGH_CHEATSHEET.md` | Notes for presenting the project |
