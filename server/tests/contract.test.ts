import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/index.js';
import type { AppEnv } from '../src/core/auth.js';
import {
  calculatePredictionPoints,
  emitNextBallD1,
  runsToBucket,
  scoreOverPredictionsD1,
  type BallRecord,
} from '../src/match/matchLogic.js';
import { fallbackBallCommentary } from '../src/integrations/ai.js';
import { createTestD1 } from './helpers/testdb.js';

let env: AppEnv;
let simulateCalls: string[];

function call(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  if (token) headers.set('authorization', `Bearer ${token}`);
  return Promise.resolve(app.fetch(new Request(`http://test${path}`, { ...init, headers }), env));
}

const post = (path: string, body: unknown, token?: string) =>
  call(path, { method: 'POST', body: JSON.stringify(body) }, token);

async function signup(email: string, name = 'Fan One', password = 'fanpass123') {
  const res = await post('/api/auth/signup', { email, password, name });
  return { res, data: (await res.json()) as { token: string; user: { role: string; id: number } } };
}

async function bowl(count: number): Promise<BallRecord[]> {
  const out: BallRecord[] = [];
  for (let i = 0; i < count; i += 1) {
    const result = await emitNextBallD1(env.DB, 'demo', fallbackBallCommentary);
    if (result.ball) out.push(result.ball);
  }
  return out;
}

beforeEach(async () => {
  simulateCalls = [];
  env = {
    DB: await createTestD1(),
    JWT_SECRET: 'test-secret-with-at-least-16-chars',
    ADMIN_EMAIL: 'admin@krikbuzz.live',
    ADMIN_PASSWORD: 'admin-test-password',
    ROOMS: {
      get: (id: string) => ({
        simulate: async () => {
          simulateCalls.push(`${id}:simulate`);
          return { ball: null, scorecard: null, overCompleted: false, matchCompleted: false, inningsSummary: null };
        },
        stats: () => ({ connectedClients: 0 }),
        postChat: async () => ({ status: 201, body: { message: null } }),
      }),
    },
  } as unknown as AppEnv;
});

describe('health and auth contract', () => {
  it('GET /api/health → {status:"ok"}', async () => {
    const res = await call('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('signup returns token + fan user; duplicate email is 409; weak payloads are 400', async () => {
    const { res, data } = await signup('fan@example.com');
    expect(res.status).toBe(201);
    expect(data.token).toBeTruthy();
    expect(data.user.role).toBe('fan');

    expect((await signup('FAN@example.com')).res.status).toBe(409);
    expect((await post('/api/auth/signup', { email: 'x@example.com', password: '123', name: 'A' })).status).toBe(400);
    expect((await post('/api/auth/signup', { email: 'nope', password: 'longenough', name: 'A' })).status).toBe(400);
  });

  it('login succeeds, rejects bad credentials, and throttles repeated failures', async () => {
    await signup('login@example.com');
    const ok = await post('/api/auth/login', { email: 'login@example.com', password: 'fanpass123' });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { token: string }).token).toBeTruthy();

    for (let i = 0; i < 5; i += 1) {
      expect((await post('/api/auth/login', { email: 'login@example.com', password: 'wrong-pass' })).status).toBe(401);
    }
    expect((await post('/api/auth/login', { email: 'login@example.com', password: 'wrong-pass' })).status).toBe(429);
  });

  it('enforces roles on /simulate: anonymous 401, fan 403, admin 200', async () => {
    expect((await call('/api/matches/demo/simulate', { method: 'POST' })).status).toBe(401);

    const { data: fan } = await signup('fan2@example.com');
    expect((await call('/api/matches/demo/simulate', { method: 'POST' }, fan.token)).status).toBe(403);

    const login = await post('/api/auth/login', { email: 'admin@krikbuzz.live', password: 'admin-test-password' });
    const admin = (await login.json()) as { token: string; user: { role: string } };
    expect(admin.user.role).toBe('admin');
    expect((await call('/api/matches/demo/simulate', { method: 'POST' }, admin.token)).status).toBe(200);
    expect(simulateCalls).toContain('demo:simulate');
  });
});

describe('ball feed and replay', () => {
  it('stores sequenced balls and /balls?since returns only later balls, in order', async () => {
    const balls = await bowl(12);
    const seqs = balls.map((b) => b.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);

    const since = seqs[4];
    const res = await call(`/api/matches/demo/balls?since=${since}`);
    const { balls: replay } = (await res.json()) as { balls: BallRecord[] };
    expect(replay.map((b) => b.seq)).toEqual(seqs.filter((s) => s > since));
    expect(replay[0].commentary).toBeTruthy();
  });

  it('rejects an invalid cursor and unknown matches', async () => {
    expect((await call('/api/matches/demo/balls?since=abc')).status).toBe(400);
    expect((await call('/api/matches/nope/balls?since=0')).status).toBe(404);
  });

  it('keeps seq strictly increasing across innings and across simulator loops', async () => {
    const seqs: number[] = [];
    let resets = 0;
    let completions = 0;
    for (let i = 0; i < 260; i += 1) {
      const r = await emitNextBallD1(env.DB, 'demo', fallbackBallCommentary);
      if (r.matchReset) resets += 1;
      if (r.matchCompleted) completions += 1;
      if (r.ball) seqs.push(r.ball.seq);
    }
    expect(completions).toBeGreaterThanOrEqual(1);
    expect(resets).toBeGreaterThanOrEqual(1);
    for (let i = 1; i < seqs.length; i += 1) expect(seqs[i]).toBeGreaterThan(seqs[i - 1]);

    // A client holding a cursor from before the reset still receives post-reset balls.
    const cursor = seqs[Math.floor(seqs.length / 4)];
    const res = await call(`/api/matches/demo/balls?since=${cursor}`);
    const { balls } = (await res.json()) as { balls: BallRecord[] };
    expect(balls.every((b) => b.seq > cursor)).toBe(true);
  });

  it('never exceeds 30 legal balls per innings and counts only legal deliveries in overs', async () => {
    await bowl(80);
    const { matches } = (await (await call('/api/matches')).json()) as {
      matches: Array<{ id: string; scorecard: { legalBalls: number; overs: string; lastBallAt: string | null } }>;
    };
    const demo = matches.find((m) => m.id === 'demo')!;
    expect(demo.scorecard.legalBalls).toBeLessThanOrEqual(30);
    expect(demo.scorecard.overs).toBe(`${Math.floor(demo.scorecard.legalBalls / 6)}.${demo.scorecard.legalBalls % 6}`);
    expect(demo.scorecard.lastBallAt).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });
});

describe('predictions and leaderboard', () => {
  it('reports how fans split across ranges for an over, publicly', async () => {
    const a = (await signup('dist-a@example.com')).data;
    const b = (await signup('dist-b@example.com', 'Fan B')).data;
    const c = (await signup('dist-c@example.com', 'Fan C')).data;
    await post('/api/matches/demo/predictions', { innings: 1, over: 4, bucket: '6-10' }, a.token);
    await post('/api/matches/demo/predictions', { innings: 1, over: 4, bucket: '6-10' }, b.token);
    await post('/api/matches/demo/predictions', { innings: 1, over: 4, bucket: '0-5' }, c.token);

    const res = await call('/api/matches/demo/predictions/distribution?innings=1&over=4');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ innings: 1, over: 4, total: 3, counts: { '6-10': 2, '0-5': 1 } });

    const empty = await (await call('/api/matches/demo/predictions/distribution?innings=1&over=9')).json();
    expect(empty).toEqual({ innings: 1, over: 9, total: 0, counts: {} });
    expect((await call('/api/matches/demo/predictions/distribution?innings=x&over=1')).status).toBe(400);
  });

  it('requires auth and validates the bucket', async () => {
    expect((await post('/api/matches/demo/predictions', { innings: 1, over: 2, bucket: '0-5' })).status).toBe(401);
    const { data } = await signup('p0@example.com');
    expect((await post('/api/matches/demo/predictions', { innings: 1, over: 2, bucket: '7-9' }, data.token)).status).toBe(400);
  });

  it('locks an over once it starts, allows one prediction per fan per over, then scores it', async () => {
    const { data: fan } = await signup('p1@example.com', 'Predictor');
    const { data: other } = await signup('p2@example.com', 'Other');

    await bowl(1); // over 1 has started
    const locked = await post('/api/matches/demo/predictions', { innings: 1, over: 1, bucket: '6-10' }, fan.token);
    expect(locked.status).toBe(409);

    const beyond = await post('/api/matches/demo/predictions', { innings: 1, over: 999, bucket: '6-10' }, fan.token);
    expect(beyond.status).toBe(400);

    const first = await post('/api/matches/demo/predictions', { innings: 1, over: 2, bucket: '6-10' }, fan.token);
    expect(first.status).toBe(201);
    const dup = await post('/api/matches/demo/predictions', { innings: 1, over: 2, bucket: '0-5' }, fan.token);
    expect(dup.status).toBe(409);
    expect((await post('/api/matches/demo/predictions', { innings: 1, over: 2, bucket: '11+' }, other.token)).status).toBe(201);

    // Bowl until over 2 completes (6th legal delivery of over 2), then score it.
    let completed: BallRecord | null = null;
    for (let i = 0; i < 40 && !completed; i += 1) {
      const r = await emitNextBallD1(env.DB, 'demo', fallbackBallCommentary);
      if (r.ball && r.overCompleted && r.ball.over_num === 2) completed = r.ball;
    }
    expect(completed).not.toBeNull();
    const scored = await scoreOverPredictionsD1(env.DB, 'demo', 1, 2);
    expect(scored.scoredCount).toBe(2);

    const lb = (await (await call('/api/matches/demo/leaderboard')).json()) as {
      leaderboard: Array<{ name: string; points: number }>;
    };
    const actual = runsToBucket(scored.actualRuns);
    const byName = Object.fromEntries(lb.leaderboard.map((e) => [e.name, e.points]));
    expect(byName.Predictor).toBe(calculatePredictionPoints('6-10', actual));
    expect(byName.Other).toBe(calculatePredictionPoints('11+', actual));
    expect(lb.leaderboard[0].points).toBeGreaterThanOrEqual(lb.leaderboard[1].points);
  });
});

describe('prediction lock is atomic', () => {
  it('stores nothing for a started or earlier over, and still accepts the next one', async () => {
    const { data: fan } = await signup('lock1@example.com', 'Locker');
    await bowl(1); // over 1 has started

    const locked = await post('/api/matches/demo/predictions', { innings: 1, over: 1, bucket: '6-10' }, fan.token);
    expect(locked.status).toBe(409);
    expect((await post('/api/matches/demo/predictions', { innings: 1, over: 0, bucket: '6-10' }, fan.token)).status).toBe(400);
    const stored = await env.DB.prepare('SELECT COUNT(*) AS n FROM predictions WHERE user_id = ?')
      .bind(fan.user.id)
      .first<{ n: number }>();
    expect(stored?.n).toBe(0);

    expect((await post('/api/matches/demo/predictions', { innings: 1, over: 2, bucket: '6-10' }, fan.token)).status).toBe(201);
  });
});

describe('Ask the match guardrails', () => {
  const ask = async (question: string) =>
    ((await (await post('/api/matches/demo/ask', { question })).json()) as { answer: string }).answer;

  it('answers from stored data and never invents numbers', async () => {
    const balls = await bowl(10);
    const answer = await ask('Who is the top scorer?');
    const runsByBatter = new Map<string, number>();
    for (const b of balls) runsByBatter.set(b.batsman, (runsByBatter.get(b.batsman) ?? 0) + (b.extra_type === 'wide' ? 0 : b.runs));
    const [leader, runs] = [...runsByBatter.entries()].sort((a, b) => b[1] - a[1])[0];
    expect(answer).toContain(leader);
    expect(answer).toContain(String(runs));
  });

  it('refuses future, weather and out-of-data questions, and unknown players', async () => {
    await bowl(8);
    for (const q of ['Will Kohli score a century?', 'Who will win the match?', 'What is the weather in Mumbai?']) {
      expect(await ask(q)).toMatch(/can't answer that/i);
    }
    expect(await ask('How many runs did Dhoni score?')).toMatch(/no recorded data/i);
  });

  it('looks up a recorded player by name', async () => {
    const [first] = await bowl(3);
    const last = first.batsman.split(' ').pop()!;
    expect(await ask(`How many runs has ${last} scored?`)).toContain(first.batsman);
  });
});

describe('match detail', () => {
  it('returns one match with its scorecard, and 404 for an unknown id', async () => {
    const ok = await call('/api/matches/demo');
    expect(ok.status).toBe(200);
    const { match } = (await ok.json()) as { match: { id: string; scorecard: { runs: number } } };
    expect(match.id).toBe('demo');
    expect(typeof match.scorecard.runs).toBe('number');
    expect((await call('/api/matches/nope')).status).toBe(404);
  });
});

describe('admin stats', () => {
  it('is admin-only and reports real totals', async () => {
    expect((await call('/api/admin/stats')).status).toBe(401);
    const { data: fan } = await signup('fan-stats@example.com');
    expect((await call('/api/admin/stats', {}, fan.token)).status).toBe(403);

    const login = await post('/api/auth/login', { email: 'admin@krikbuzz.live', password: 'admin-test-password' });
    const admin = (await login.json()) as { token: string };
    await bowl(3);
    const res = await call('/api/admin/stats', {}, admin.token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      totals: { users: number; balls: number; matches: number };
      rooms: Array<{ matchId: string }>;
    };
    expect(body.totals.users).toBeGreaterThanOrEqual(2);
    expect(body.totals.balls).toBe(3);
    expect(body.rooms.some((r) => r.matchId === 'demo')).toBe(true);
  });
});

describe('match formats and leaderboard scopes', () => {
  it('validates the bucket against the match format and exposes the format', async () => {
    await env.DB.prepare("UPDATE matches SET format = 'ODI' WHERE id = 'demo'").run();
    const { data } = await signup('fmt@example.com');
    // '0-5' is a T20 label, so it is rejected for an ODI match; '0-4' is accepted.
    expect((await post('/api/matches/demo/predictions', { innings: 1, over: 3, bucket: '0-5' }, data.token)).status).toBe(400);
    expect((await post('/api/matches/demo/predictions', { innings: 1, over: 3, bucket: '0-4' }, data.token)).status).toBe(201);

    // /api/matches is cached for 1s, so wait out any entry written by an earlier test.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const { matches } = (await (await call('/api/matches')).json()) as { matches: Array<{ id: string; format: string }> };
    expect(matches.find((m) => m.id === 'demo')?.format).toBe('ODI');
  });

  it('ranks overall points and the longest scoring streak, and rejects unknown scopes', async () => {
    await signup('sa@example.com', 'Streaky');
    await signup('sb@example.com', 'Patchy');
    const rows = async (email: string) =>
      (await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first<{ id: number }>())!.id;
    const idA = await rows('sa@example.com');
    const idB = await rows('sb@example.com');

    // Streaky scores 3 in a row; Patchy scores 10 then misses then 3.
    const insert = (uid: number, over: number, pts: number) =>
      env.DB.prepare(
        "INSERT INTO predictions (match_id, user_id, innings, over_num, bucket, points_awarded) VALUES ('demo', ?, 1, ?, '0-5', ?)"
      )
        .bind(uid, over, pts)
        .run();
    await insert(idA, 1, 3);
    await insert(idA, 2, 3);
    await insert(idA, 3, 3);
    await insert(idB, 1, 10);
    await insert(idB, 2, 0);
    await insert(idB, 3, 3);

    const get = async (scope: string) =>
      (await (await call(`/api/matches/demo/leaderboard?scope=${scope}`)).json()) as {
        leaderboard: Array<{ name: string; points: number; streak?: number }>;
      };

    const overall = await get('overall');
    expect(overall.leaderboard.map((e) => [e.name, e.points])).toEqual([['Patchy', 13], ['Streaky', 9]]);

    const streak = await get('streak');
    expect(streak.leaderboard.map((e) => [e.name, e.streak])).toEqual([['Streaky', 3], ['Patchy', 1]]);

    expect((await call('/api/matches/demo/leaderboard?scope=bogus')).status).toBe(400);
  });
});

describe('real cricket feed route', () => {
  it('is 503 without a configured key and serves normalised matches with one', async () => {
    expect((await call('/api/real/matches')).status).toBe(503);

    (env as unknown as { CRICKETDATA_API_KEY: string }).CRICKETDATA_API_KEY = 'test-key';
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      Response.json({
        status: 'success',
        data: [{ id: 'x1', t1: 'India [IND]', t2: 'Australia [AUS]', ms: 'live', t1s: '10/0', matchType: 'odi', series: 'S' }],
      })) as typeof fetch;
    try {
      const res = await call('/api/real/matches');
      expect(res.status).toBe(200);
      const body = (await res.json()) as { matches: Array<{ id: string; state: string }>; stale: boolean };
      expect(body.matches[0]).toMatchObject({ id: 'x1', state: 'live' });
      expect(body.stale).toBe(false);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('news, archives and views', () => {
  it('counts a view once per visitor window, 404s unknown matches, and exposes views on the match list', async () => {
    const first = await call('/api/matches/demo/view', { method: 'POST' });
    expect(await first.json()).toEqual({ views: 1, counted: true });
    const again = await call('/api/matches/demo/view', { method: 'POST' });
    expect(await again.json()).toEqual({ views: 1, counted: false });
    expect((await call('/api/matches/nope/view', { method: 'POST' })).status).toBe(404);

    const { matches } = (await (await call('/api/matches')).json()) as { matches: Array<{ id: string; views: number }> };
    expect(matches.find((m) => m.id === 'demo')?.views).toBe(1);
  });

  it('serves news and paginated archives, and validates paging', async () => {
    await bowl(8);
    const news = (await (await call('/api/news')).json()) as { stories: Array<{ kind: string; matchId: string }> };
    expect(news.stories.some((s) => s.kind === 'live' && s.matchId === 'demo')).toBe(true);

    await env.DB.prepare("UPDATE matches SET status = 'completed' WHERE id = 'demo'").run();
    await new Promise((resolve) => setTimeout(resolve, 1100)); // /api/matches and archive caches are short-lived
    const page = (await (await call('/api/archives?page=1&pageSize=1')).json()) as {
      entries: Array<{ matchId: string; result: string }>;
      total: number;
      totalPages: number;
      page: number;
    };
    expect(page.entries).toHaveLength(page.total > 0 ? 1 : 0);
    expect(page.page).toBe(1);

    for (const bad of ['page=0', 'page=x', 'pageSize=0', 'pageSize=26']) {
      expect((await call(`/api/archives?${bad}`)).status).toBe(400);
    }
  });
});
