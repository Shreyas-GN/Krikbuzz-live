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
} from './auth.js';
import type { Db } from './db.js';
import {
  buildPlayerCards,
  computeScorecardD1,
  FORMAT_BUCKETS,
  isMatchFormat,
  leaderboardD1,
  type BallRecord,
  type LeaderboardScope,
  type InningsSummary,
} from './matchLogic.js';
import { aiFromEnv, answerMatchQuestionD1 } from './ai.js';
import { buildSeries } from './series.js';
import { getRealFeed } from './realFeed.js';
import { buildArchive, buildNews } from './news.js';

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
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = ttlCache.get(key);
  if (hit && now - hit.at < ttlMs) return hit.value as T;
  const value = await load();
  if (ttlCache.size > 500) ttlCache.clear();
  ttlCache.set(key, { at: now, value });
  return value;
}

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

  const passwordHash = bcrypt.hashSync(parsed.data.password, 10);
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

  const passwordOk = bcrypt.compareSync(parsed.data.password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !passwordOk) {
    overLimit(throttleKey, LOGIN_FAILURE_LIMIT, LOGIN_WINDOW_MS);
    return c.json({ error: 'Invalid email or password' }, 401);
  }
  hitLog.delete(throttleKey);

  const user: AuthUser = { id: row.id, email: row.email, name: row.name, role: row.role };
  const token = await signToken(user, c.env.JWT_SECRET);
  return c.json({ token, user });
});

function listMatches(db: Db) {
  return cached('matches', 1000, async () => {
    const { results: rows } = await db.prepare(
      'SELECT id, title, team_a, team_b, status, current_innings, target, innings_summary, format, views, created_at FROM matches ORDER BY created_at DESC'
    ).all<{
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
    }>();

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
        const { innings_summary: _raw, ...match } = m;
        return {
          ...match,
          inningsSummary,
          scorecard: await computeScorecardD1(db, m.id, m.current_innings),
        };
      })
    );
  });
}

app.get('/api/matches', async (c) => {
  return c.json({ matches: await listMatches(c.env.DB) });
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

async function loadNewsInputs(db: Db) {
  const matches = await listMatches(db);
  const { results: balls } = await db.prepare('SELECT * FROM balls').all<BallRecord>();
  return { matches, balls };
}

app.get('/api/news', async (c) => {
  const stories = await cached('news', 10_000, async () => {
    const { matches, balls } = await loadNewsInputs(c.env.DB);
    return buildNews(matches, balls);
  });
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
  });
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
  return c.json(await cached('series', 10_000, () => buildSeries(c.env.DB)));
});

app.get('/api/players', async (c) => {
  const payload = await cached('players', 10_000, async () => {
    // Same definitions as the scorecard (buildPlayerCards) so every screen agrees on balls faced, wickets, etc.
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

  const match = await c.env.DB.prepare('SELECT id, current_innings, format FROM matches WHERE id = ?')
    .bind(matchId)
    .first<{ id: string; current_innings: number; format: string }>();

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
  const [users, predictions, chatMessages, balls, matchRows] = await Promise.all([
    count('users'),
    count('predictions'),
    count('chat_messages'),
    count('balls'),
    db.prepare('SELECT id, status FROM matches ORDER BY created_at DESC').all<{ id: string; status: string }>(),
  ]);

  const rooms = matchRows.results.map((m) => ({
    matchId: m.id,
    status: m.status,
    connectedClients: c.env.ROOMS.get(m.id).stats().connectedClients,
  }));

  return c.json({
    totals: { users, predictions, chatMessages, balls, matches: matchRows.results.length },
    connectedClients: rooms.reduce((sum, r) => sum + r.connectedClients, 0),
    rooms,
    generatedAt: new Date().toISOString(),
  });
});
