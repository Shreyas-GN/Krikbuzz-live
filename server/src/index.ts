import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  ensureAdminSeeded,
  requireAdmin,
  requireAuth,
  signToken,
  type AppEnv,
  type AuthUser,
} from './core/auth.js';
import type { Db } from './core/db.js';
import {
  buildPlayerCards,
  buildScorecard,
  computeScorecardD1,
  FORMAT_BUCKETS,
  isMatchFormat,
  leaderboardD1,
  type BallRecord,
  type LeaderboardScope,
  type InningsSummary,
} from './match/matchLogic.js';
import { aiFromEnv, answerMatchQuestionD1 } from './integrations/ai.js';
import { buildSeries } from './tournament/series.js';
import { getRealFeed } from './integrations/realFeed.js';
import { buildArchive, buildNews } from './match/news.js';
import { COMPETITIONS, competitionById } from './tournament/tournament.js';
import { TEAMS, bowlingLabel, getTeam, playingXI, slugOf } from './tournament/squads.js';
import { battingTotals, bowlingTotals, leaders, linesFor, loadInningsLines, recentForm } from './tournament/tournamentStats.js';

const signupSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(6).max(128),
  name: z.string().trim().min(1).max(80),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1),
  bucket: z.string().min(1).max(8),
});

const chatSchema = z.object({
  text: z.string().trim().min(1).max(400),
});

const askSchema = z.object({
  question: z.string().trim().min(2).max(300),
});

export const app = new Hono<{ Bindings: AppEnv; Variables: { user: AuthUser } }>();

// Process-local helpers: the server runs as ONE instance, so these caches and rate limits are exact for it.
// If it is ever scaled out, move the limiter to shared storage.
const ttlCache = new Map<string, { at: number; value: unknown }>();
const inflightLoads = new Map<string, Promise<unknown>>();

/** One load per key at a time, so a burst of requests after expiry costs a single database read. */
function loadOnce<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = inflightLoads.get(key);
  if (running) return running as Promise<T>;
  const p = load()
    .then((value) => {
      if (ttlCache.size > 500) ttlCache.clear();
      ttlCache.set(key, { at: Date.now(), value });
      return value;
    })
    .finally(() => inflightLoads.delete(key));
  inflightLoads.set(key, p);
  return p;
}

/**
 * Serves from cache for `ttlMs`. With `staleMs`, an expired entry younger than ttlMs + staleMs is still
 * returned at once while a single background refresh runs, so visitors do not wait on slow aggregate queries.
 */
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, staleMs = 0): Promise<T> {
  const hit = ttlCache.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < ttlMs) return hit.value as T;
  if (hit && age < ttlMs + staleMs) {
    loadOnce(key, load).catch(() => {});
    return hit.value as T;
  }
  return loadOnce(key, load);
}

/** How long an expired aggregate (news, archives, standings, teams, players) may still be served while it refreshes. */
const STALE_AGGREGATE_MS = 10 * 60_000;

const hitLog = new Map<string, number[]>();
/** Records an attempt and returns true when `key` exceeded `limit` attempts inside `windowMs`. */
function overLimit(key: string, limit: number, windowMs: number, record = true): boolean {
  const now = Date.now();
  const recent = (hitLog.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (recent.length >= limit) {
    hitLog.set(key, recent);
    return true;
  }
  if (record) recent.push(now);
  hitLog.set(key, recent);
  if (hitLog.size > 5000) hitLog.clear();
  return false;
}

/** True when a match with this id exists; every match-scoped route starts with this 404 guard. */
async function matchExists(db: Db, id: string): Promise<boolean> {
  return (await db.prepare('SELECT id FROM matches WHERE id = ?').bind(id).first()) !== null;
}

/**
 * Address used for rate limiting. Behind a reverse proxy (TRUST_PROXY=1) the proxy appends the peer it saw
 * to X-Forwarded-For, so the RIGHTMOST entry is the one that cannot be forged by the client.
 */
function clientIp(c: Context<{ Bindings: AppEnv; Variables: { user: AuthUser } }>): string {
  if (c.env.TRUST_PROXY) {
    const forwarded = c.req.header('x-forwarded-for')?.split(',').pop()?.trim();
    if (forwarded) return forwarded;
  }
  return c.env.REMOTE_ADDR ?? 'unknown';
}

const LOGIN_FAILURE_LIMIT = 5;
const LOGIN_WINDOW_MS = 10 * 60_000;
const ASK_LIMIT = 20;
const ASK_WINDOW_MS = 60_000;
// Valid bcrypt hash of a random string: compared when the account is unknown so response time does not reveal it.
const DUMMY_HASH = '$2a$10$DafdbDJhi6Sc6bS.h5hQYeI.pEpyDrkXOrbc1/gIvVaSSur0gWCa2';

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  })
);

app.onError((err, c) => {
  console.error(JSON.stringify({ level: 'error', path: c.req.path, error: err.message }));
  return c.json({ error: 'Internal server error' }, 500);
});

app.get('/api/health', (c) => {
  return c.json({ status: 'ok' });
});

app.post('/api/auth/signup', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid signup payload', details: parsed.error.flatten() }, 400);
  }

  const normalizedEmail = parsed.data.email.toLowerCase().trim();
  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?')
    .bind(normalizedEmail)
    .first<{ id: number }>();

  if (existing) {
    return c.json({ error: 'Email already registered' }, 409);
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const result = await c.env.DB.prepare(
    `INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, 'fan')`
  )
    .bind(normalizedEmail, passwordHash, parsed.data.name.trim())
    .run();

  const user: AuthUser = {
    id: Number(result.meta.last_row_id),
    email: normalizedEmail,
    name: parsed.data.name.trim(),
    role: 'fan',
  };

  const token = await signToken(user, c.env.JWT_SECRET);
  return c.json({ token, user }, 201);
});

app.post('/api/auth/login', async (c) => {
  await ensureAdminSeeded(c.env);

  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid login payload' }, 400);
  }

  const normalizedEmail = parsed.data.email.toLowerCase().trim();
  const throttleKey = `login:${clientIp(c)}:${normalizedEmail}`;
  if (overLimit(throttleKey, LOGIN_FAILURE_LIMIT, LOGIN_WINDOW_MS, false)) {
    return c.json({ error: 'Too many failed attempts. Try again in a few minutes.' }, 429);
  }

  const row = await c.env.DB.prepare(
    'SELECT id, email, password_hash, name, role FROM users WHERE email = ?'
  )
    .bind(normalizedEmail)
    .first<{ id: number; email: string; password_hash: string; name: string; role: 'fan' | 'admin' }>();

  const passwordOk = await bcrypt.compare(parsed.data.password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !passwordOk) {
    overLimit(throttleKey, LOGIN_FAILURE_LIMIT, LOGIN_WINDOW_MS);
    return c.json({ error: 'Invalid email or password' }, 401);
  }
  hitLog.delete(throttleKey);

  const user: AuthUser = { id: row.id, email: row.email, name: row.name, role: row.role };
  const token = await signToken(user, c.env.JWT_SECRET);
  return c.json({ token, user });
});

/** Finished tournament matches never change, so their scorecard is computed once. */
const completedScorecards = new Map<string, Awaited<ReturnType<typeof computeScorecardD1>>>();

interface MatchListRow {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  status: string;
  current_innings: number;
  target: number | null;
  innings_summary: string | null;
  format: string;
  views: number;
  created_at: string;
  overs: number;
  gender: 'men' | 'women';
  series: string | null;
  match_no: number | null;
  venue: string | null;
  scheduled_at: string | null;
  result_text: string | null;
  score_a: string | null;
  score_b: string | null;
  seq_floor: number;
}

async function scorecardFor(db: Db, m: MatchListRow) {
  if (m.status === 'upcoming') {
    // Nothing has been bowled: no database read needed.
    return buildScorecard(
      { ...m, format: isMatchFormat(m.format) ? m.format : 'T20' },
      1,
      [],
      { maxSeq: 0, lastAt: null }
    );
  }
  if (m.status === 'completed' && m.series) {
    const hit = completedScorecards.get(m.id);
    if (hit) return hit;
    const card = await computeScorecardD1(db, m.id, m.current_innings);
    completedScorecards.set(m.id, card);
    return card;
  }
  return computeScorecardD1(db, m.id, m.current_innings);
}

function listMatches(db: Db) {
  return cached('matches', 1000, async () => {
    const { results: rows } = await db.prepare(
      `SELECT id, title, team_a, team_b, status, current_innings, target, innings_summary, format, views, created_at,
              overs, gender, series, match_no, venue, scheduled_at, result_text, score_a, score_b, seq_floor
       FROM matches ORDER BY created_at DESC, rowid DESC`
    ).all<MatchListRow>();

    return Promise.all(
      rows.map(async (m) => {
        let inningsSummary: InningsSummary | null = null;
        if (m.innings_summary) {
          try {
            inningsSummary = JSON.parse(m.innings_summary) as InningsSummary;
          } catch {
            inningsSummary = null;
          }
        }
        const { innings_summary: _raw, seq_floor: _floor, ...match } = m;
        return {
          ...match,
          inningsSummary,
          scorecard: await scorecardFor(db, m),
        };
      })
    );
  });
}

type ListedMatch = Awaited<ReturnType<typeof listMatches>>[number];

/** The list view needs scores and status only; per-player cards and the over trail are for the match page. */
function toListEntry(m: ListedMatch): ListedMatch {
  if (m.status === 'live' || m.status === 'innings_break') return m;
  const { battingCard: _b, bowlingCard: _w, momentumTrail: _t, ...light } = m.scorecard;
  return { ...m, scorecard: { ...light, battingCard: [], bowlingCard: [], momentumTrail: [] } };
}

app.get('/api/matches', async (c) => {
  return c.json({ matches: (await listMatches(c.env.DB)).map(toListEntry) });
});

app.get('/api/matches/:id', async (c) => {
  const match = (await listMatches(c.env.DB)).find((m) => m.id === c.req.param('id'));
  if (!match) return c.json({ error: 'Match not found' }, 404);
  return c.json({ match });
});

const VIEW_LIMIT_WINDOW_MS = 30 * 60_000;
const ARCHIVE_PAGE_SIZE = 10;
const ARCHIVE_MAX_PAGE_SIZE = 25;

/** Counts one page view. A visitor (by IP) counts once per match per 30 minutes, per process. */
app.post('/api/matches/:id/view', async (c) => {
  const matchId = c.req.param('id');
  const ip = clientIp(c);
  if (overLimit(`view:${ip}:${matchId}`, 1, VIEW_LIMIT_WINDOW_MS)) {
    const row = await c.env.DB.prepare('SELECT views FROM matches WHERE id = ?').bind(matchId).first<{ views: number }>();
    return row ? c.json({ views: row.views, counted: false }) : c.json({ error: 'Match not found' }, 404);
  }
  const row = await c.env.DB.prepare('UPDATE matches SET views = views + 1 WHERE id = ? RETURNING views')
    .bind(matchId)
    .first<{ views: number }>();
  if (!row) return c.json({ error: 'Match not found' }, 404);
  ttlCache.delete('matches');
  return c.json({ views: row.views, counted: true });
});

/** News and archives read the deliveries of the most recent matches only, so the cost stays flat as the calendar grows. */
const NEWS_MATCH_WINDOW = 30;

async function loadNewsInputs(db: Db) {
  const matches = (await listMatches(db)).filter((m) => m.status !== 'upcoming').slice(0, NEWS_MATCH_WINDOW);
  if (matches.length === 0) return { matches, balls: [] as BallRecord[] };
  const { results: balls } = await db
    .prepare(`SELECT * FROM balls WHERE match_id IN (${matches.map(() => '?').join(',')})`)
    .bind(...matches.map((m) => m.id))
    .all<BallRecord>();
  return { matches, balls };
}

app.get('/api/news', async (c) => {
  const stories = await cached('news', 10_000, async () => {
    const { matches, balls } = await loadNewsInputs(c.env.DB);
    return buildNews(matches, balls);
  }, STALE_AGGREGATE_MS);
  return c.json({ stories });
});

app.get('/api/archives', async (c) => {
  const page = Math.floor(Number(c.req.query('page') ?? 1));
  const size = Math.floor(Number(c.req.query('pageSize') ?? ARCHIVE_PAGE_SIZE));
  if (!Number.isFinite(page) || page < 1 || !Number.isFinite(size) || size < 1 || size > ARCHIVE_MAX_PAGE_SIZE) {
    return c.json({ error: `Invalid paging: page >= 1 and 1 <= pageSize <= ${ARCHIVE_MAX_PAGE_SIZE}` }, 400);
  }
  const all = await cached('archive', 10_000, async () => {
    const { matches, balls } = await loadNewsInputs(c.env.DB);
    return buildArchive(matches, balls);
  }, STALE_AGGREGATE_MS);
  const start = (page - 1) * size;
  return c.json({
    entries: all.slice(start, start + size),
    page,
    pageSize: size,
    total: all.length,
    totalPages: Math.max(1, Math.ceil(all.length / size)),
  });
});

app.get('/api/series', async (c) => {
  const competition = c.req.query('competition');
  if (competition !== undefined && !competitionById(competition)) {
    return c.json({ error: 'Unknown competition' }, 404);
  }
  return c.json(await cached(`series:${competition ?? ''}`, 10_000, () => buildSeries(c.env.DB, competition), STALE_AGGREGATE_MS));
});

app.get('/api/competitions', (c) =>
  c.json({
    competitions: COMPETITIONS.map(({ id, name, format, gender, teams }) => ({ id, name, format, gender, teams })),
  })
);

app.get('/api/teams', (c) =>
  c.json({ teams: TEAMS.map(({ code, short, name, gender, color }) => ({ code, short, name, gender, color })) })
);

const playerSummary = (lines: Awaited<ReturnType<typeof loadInningsLines>>, team: string, short: string) => {
  const mine = linesFor(lines, team, short);
  return { batting: battingTotals(mine), bowling: bowlingTotals(mine), lines: mine };
};

/** Squad with each player's tournament numbers, plus the team's results, fixtures and standing. */
app.get('/api/teams/:code', async (c) => {
  const team = getTeam(c.req.param('code'));
  if (!team) return c.json({ error: 'Team not found' }, 404);

  const payload = await cached(`team:${team.code}`, 10_000, async () => {
    const db = c.env.DB;
    const lines = await loadInningsLines(db);
    const xi = new Set(playingXI(team).map((p) => p.short));
    const squad = team.squad.map((p) => {
      const { batting, bowling } = playerSummary(lines, team.code, p.short);
      return {
        slug: slugOf(p),
        name: p.name,
        short: p.short,
        role: p.role,
        battingHand: p.battingHand,
        bowling: p.bowling,
        bowlingLabel: bowlingLabel(p.bowling),
        captain: Boolean(p.captain),
        keeper: Boolean(p.keeper),
        inXI: xi.has(p.short),
        batting,
        bowling_stats: bowling,
      };
    });

    const { results: fixtures } = await db
      .prepare(
        `SELECT id, team_a, team_b, status, format, series, venue, result_text, score_a, score_b, scheduled_at
         FROM matches WHERE series IS NOT NULL AND (team_a = ? OR team_b = ?) ORDER BY rowid ASC`
      )
      .bind(team.code, team.code)
      .all<Record<string, unknown> & { status: string; series: string }>();
    const results = fixtures.filter((f) => f.status === 'completed').slice(-6).reverse();
    const upcoming = fixtures.filter((f) => f.status === 'upcoming' || f.status === 'live' || f.status === 'innings_break').slice(0, 5);

    const standings = await Promise.all(
      COMPETITIONS.filter((comp) => comp.teams.includes(team.code)).map(async (comp) => {
        const table = await buildSeries(db, comp.id);
        const idx = table.standings.findIndex((s) => s.team === team.code);
        return { competition: { id: comp.id, name: comp.name, format: comp.format }, position: idx === -1 ? null : idx + 1, row: table.standings[idx] ?? null, size: comp.teams.length };
      })
    );

    return { team: { code: team.code, short: team.short, name: team.name, gender: team.gender, color: team.color }, squad, results, upcoming, standings };
  });
  return c.json(payload);
});

app.get('/api/teams/:code/players/:slug', async (c) => {
  const team = getTeam(c.req.param('code'));
  const player = team?.squad.find((p) => slugOf(p) === c.req.param('slug'));
  if (!team || !player) return c.json({ error: 'Player not found' }, 404);

  const lines = await loadInningsLines(c.env.DB);
  const mine = linesFor(lines, team.code, player.short);
  const byFormat = (format: string) => {
    const subset = mine.filter((l) => l.format === format);
    return { batting: battingTotals(subset), bowling: bowlingTotals(subset) };
  };
  return c.json({
    team: { code: team.code, short: team.short, name: team.name, color: team.color },
    player: {
      slug: slugOf(player),
      name: player.name,
      short: player.short,
      role: player.role,
      battingHand: player.battingHand,
      bowling: player.bowling,
      bowlingLabel: bowlingLabel(player.bowling),
      captain: Boolean(player.captain),
      keeper: Boolean(player.keeper),
      inXI: playingXI(team).some((p) => p.short === player.short),
    },
    overall: { batting: battingTotals(mine), bowling: bowlingTotals(mine) },
    formats: { T20: byFormat('T20'), ODI: byFormat('ODI') },
    form: recentForm(mine),
  });
});

/** Top run-scorers and wicket-takers, optionally for one competition. */
app.get('/api/players', async (c) => {
  const competition = c.req.query('competition');
  if (competition !== undefined && !competitionById(competition)) {
    return c.json({ error: 'Unknown competition' }, 404);
  }
  const payload = await cached(`players:${competition ?? ''}`, 10_000, async () => {
    if (competition || (await c.env.DB.prepare('SELECT 1 AS x FROM matches WHERE series IS NOT NULL LIMIT 1').first())) {
      const lines = await loadInningsLines(c.env.DB, competition);
      const { batters, bowlers } = leaders(lines, 12);
      const slugFor = (teamCode: string, short: string) => {
        const player = getTeam(teamCode)?.squad.find((p) => p.short === short);
        return player ? slugOf(player) : null;
      };
      return {
        topBatters: batters.map((b) => ({ name: b.player, slug: slugFor(b.team, b.player), team: b.team, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, outs: b.innings - b.notOuts, innings: b.innings, highScore: b.highScore, strikeRate: b.strikeRate, average: b.average })),
        topBowlers: bowlers.map((b) => ({ name: b.player, slug: slugFor(b.team, b.player), team: b.team, legalBalls: b.legalBalls, runs: b.runs, wickets: b.wickets, overs: b.overs, economy: b.economy, innings: b.innings, best: b.best })),
      };
    }
    // Legacy path: a database without a tournament aggregates every delivery by name.
    const { results: rows } = await c.env.DB.prepare('SELECT * FROM balls').all<BallRecord>();
    const { batting, bowling } = buildPlayerCards(rows);
    const topBatters = batting
      .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, outs: b.out ? 1 : 0, strikeRate: b.strikeRate }))
      .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
      .slice(0, 12);
    const topBowlers = bowling
      .map((b) => ({ name: b.name, legalBalls: b.legalBalls, runs: b.runs, wickets: b.wickets, overs: b.overs, economy: b.economy }))
      .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy || a.runs - b.runs)
      .slice(0, 12);
    return { topBatters, topBowlers };
  });
  return c.json(payload);
});

/** Real fixtures and scores (CricketData.org). Separate from the simulated matches; no predictions or sockets. */
app.get('/api/real/matches', async (c) => {
  if (!c.env.CRICKETDATA_API_KEY) {
    return c.json({ error: 'Real cricket feed is not configured' }, 503);
  }
  const feed = await getRealFeed(c.env.DB, c.env.CRICKETDATA_API_KEY);
  if (!feed) return c.json({ error: 'Real cricket feed is temporarily unavailable' }, 502);
  c.header('Cache-Control', 'public, max-age=60');
  return c.json(feed);
});

app.get('/api/matches/:id/balls', async (c) => {
  const id = c.req.param('id');
  const sinceRaw = c.req.query('since');
  const since = sinceRaw !== undefined ? Number(sinceRaw) : 0;

  if (Number.isNaN(since) || since < 0) {
    return c.json({ error: 'Invalid since parameter' }, 400);
  }

  if (!(await matchExists(c.env.DB, id))) {
    return c.json({ error: 'Match not found' }, 404);
  }

  const { results: balls } = await c.env.DB.prepare(
    'SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC'
  )
    .bind(id, since)
    .all();

  return c.json({ balls });
});

app.post('/api/matches/:id/predictions', requireAuth, async (c) => {
  const matchId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = predictionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid prediction payload', details: parsed.error.flatten() }, 400);
  }

  const { innings, over, bucket } = parsed.data;
  const user = c.get('user');

  const match = await c.env.DB.prepare('SELECT id, current_innings, format, overs FROM matches WHERE id = ?')
    .bind(matchId)
    .first<{ id: string; current_innings: number; format: string; overs: number }>();

  if (!match) {
    return c.json({ error: 'Match not found' }, 404);
  }

  const allowed: readonly string[] = FORMAT_BUCKETS[isMatchFormat(match.format) ? match.format : 'T20'];
  if (!allowed.includes(bucket)) {
    return c.json({ error: `Invalid bucket for this format. Use one of: ${allowed.join(', ')}` }, 400);
  }

  if (innings < match.current_innings) {
    return c.json({ error: 'Prediction locked: innings already completed' }, 409);
  }

  if (over > match.overs) {
    return c.json({ error: `Invalid over: this match has ${match.overs} overs` }, 400);
  }

  // The lock check and the insert are ONE statement, so the database decides atomically: a ball
  // written between a separate SELECT and INSERT can no longer let a prediction slip into a started over.
  // An over is started once any ball with over_num >= that over exists in the innings.
  try {
    const info = await c.env.DB.prepare(
      `INSERT INTO predictions (match_id, user_id, innings, over_num, bucket)
       SELECT ?1, ?2, ?3, ?4, ?5
       WHERE NOT EXISTS (
         SELECT 1 FROM balls WHERE match_id = ?1 AND innings = ?3 AND over_num >= ?4
       )`
    )
      .bind(matchId, user.id, innings, over, bucket)
      .run();

    if (info.meta.changes === 0) {
      return c.json({ error: 'Prediction locked: over has already started' }, 409);
    }

    const prediction = await c.env.DB.prepare('SELECT * FROM predictions WHERE id = ?')
      .bind(info.meta.last_row_id)
      .first();

    return c.json({ prediction }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      return c.json({ error: 'Duplicate prediction: already predicted this over' }, 409);
    }
    throw err;
  }
});

app.get('/api/matches/:id/predictions', requireAuth, async (c) => {
  const matchId = c.req.param('id');
  const user = c.get('user');

  const { results: predictions } = await c.env.DB.prepare(
    `SELECT id, match_id, innings, over_num, bucket, points_awarded, created_at
     FROM predictions WHERE match_id = ? AND user_id = ? ORDER BY innings DESC, over_num DESC`
  )
    .bind(matchId, user.id)
    .all();

  return c.json({ predictions });
});

/** How the fans split across the run ranges for one over. Public and anonymous: counts only. */
app.get('/api/matches/:id/predictions/distribution', async (c) => {
  const matchId = c.req.param('id');
  const innings = Number(c.req.query('innings'));
  const over = Number(c.req.query('over'));
  if (!Number.isInteger(innings) || innings < 1 || innings > 4 || !Number.isInteger(over) || over < 1 || over > 200) {
    return c.json({ error: 'innings and over must be positive integers' }, 400);
  }

  const { results } = await c.env.DB.prepare(
    `SELECT bucket, COUNT(*) AS n FROM predictions
     WHERE match_id = ? AND innings = ? AND over_num = ? GROUP BY bucket`
  )
    .bind(matchId, innings, over)
    .all<{ bucket: string; n: number }>();

  const counts: Record<string, number> = {};
  let total = 0;
  for (const row of results) {
    counts[row.bucket] = Number(row.n);
    total += Number(row.n);
  }
  return c.json({ innings, over, total, counts });
});

app.get('/api/matches/:id/leaderboard', async (c) => {
  const matchId = c.req.param('id');
  if (!(await matchExists(c.env.DB, matchId))) {
    return c.json({ error: 'Match not found' }, 404);
  }

  const scopeParam = c.req.query('scope') ?? 'match';
  if (scopeParam !== 'match' && scopeParam !== 'overall' && scopeParam !== 'streak') {
    return c.json({ error: 'Invalid scope. Use match, overall or streak.' }, 400);
  }
  const scope: LeaderboardScope = scopeParam;
  const leaderboard = await leaderboardD1(c.env.DB, matchId, 100, scope);

  return c.json({ leaderboard, scope });
});

app.get('/api/matches/:id/chat', async (c) => {
  const matchId = c.req.param('id');
  if (!(await matchExists(c.env.DB, matchId))) {
    return c.json({ error: 'Match not found' }, 404);
  }

  const { results } = await c.env.DB.prepare(
    `SELECT id, match_id, user_id, user_name, text, created_at
     FROM chat_messages WHERE match_id = ? ORDER BY id DESC LIMIT 50`
  )
    .bind(matchId)
    .all();

  return c.json({ messages: results.reverse() });
});

app.post('/api/matches/:id/chat', requireAuth, async (c) => {
  const matchId = String(c.req.param('id') || '');
  const body = await c.req.json().catch(() => null);
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid chat message' }, 400);
  }

  if (!(await matchExists(c.env.DB, matchId))) {
    return c.json({ error: 'Match not found' }, 404);
  }

  const user = c.get('user');
  const result = await c.env.ROOMS.get(matchId).postChat({
    userId: user.id,
    userName: user.name,
    text: parsed.data.text,
  });
  return c.json(result.body as Record<string, unknown>, result.status as 200);
});

app.post('/api/matches/:id/ask', async (c) => {
  const matchId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = askSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid question' }, 400);
  }

  if (!(await matchExists(c.env.DB, matchId))) {
    return c.json({ error: 'Match not found' }, 404);
  }

  const ip = clientIp(c);
  if (overLimit(`ask:${ip}`, ASK_LIMIT, ASK_WINDOW_MS)) {
    return c.json({ error: 'Too many questions. Please wait a moment.' }, 429);
  }

  const key = `ask:${matchId}:${parsed.data.question.toLowerCase().replace(/\s+/g, ' ')}`;
  const answer = await cached(key, 2000, () =>
    answerMatchQuestionD1(c.env.DB, matchId, parsed.data.question, aiFromEnv(c.env))
  );
  return c.json({ answer });
});

app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, async (c) => {
  const matchId = String(c.req.param('id') || '');
  if (!(await matchExists(c.env.DB, matchId))) {
    return c.json({ error: 'Match not found' }, 404);
  }

  return c.json(await c.env.ROOMS.get(matchId).simulate());
});

/** Real database totals plus live socket counts per match; nothing here is estimated. */
app.get('/api/admin/stats', requireAuth, requireAdmin, async (c) => {
  const db = c.env.DB;
  const count = async (table: string) =>
    (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())?.n ?? 0;
  const [users, predictions, chatMessages, balls, matchCount, matchRows] = await Promise.all([
    count('users'),
    count('predictions'),
    count('chat_messages'),
    count('balls'),
    count('matches'),
    db.prepare("SELECT id, status FROM matches WHERE status IN ('live', 'innings_break') OR series IS NULL ORDER BY created_at DESC").all<{ id: string; status: string }>(),
  ]);

  const rooms = matchRows.results.map((m) => ({
    matchId: m.id,
    status: m.status,
    connectedClients: c.env.ROOMS.get(m.id).stats().connectedClients,
  }));

  return c.json({
    totals: { users, predictions, chatMessages, balls, matches: matchCount },
    connectedClients: rooms.reduce((sum, r) => sum + r.connectedClients, 0),
    rooms,
    generatedAt: new Date().toISOString(),
  });
});
