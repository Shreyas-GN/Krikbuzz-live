// End-to-end contract smoke test against any running deployment (local or hosted).
// Usage: node scripts/smoke.mjs [httpBaseUrl] [matchId]
//   e.g. node scripts/smoke.mjs https://krikbuzz-live-2v4z.onrender.com demo
// Exits non-zero if any check fails. Creates one throwaway fan account per run.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../server/package.json', import.meta.url));
const WebSocket = require('ws');

const base = (process.argv[2] ?? 'http://localhost:8787').replace(/\/$/, '');
const matchId = process.argv[3] ?? 'demo';
const wsBase = base.replace(/^http/, 'ws');
const results = [];

const check = async (name, fn) => {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
  } catch (err) {
    results.push({ name, ok: false, detail: String(err.message ?? err) });
  }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const api = async (path, { method = 'GET', body, token } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, json };
};
const collectWs = (since, ms) => new Promise((resolve) => {
  const msgs = [];
  const ws = new WebSocket(`${wsBase}/ws?matchId=${matchId}&since=${since}`);
  ws.on('message', (d) => { try { msgs.push(JSON.parse(String(d))); } catch { /* ignore */ } });
  ws.on('error', () => {});
  setTimeout(() => { ws.close(); resolve(msgs); }, ms);
});

const email = `smoke+${Date.now()}@example.com`;
let token = '';

await check('GET /api/health', async () => {
  const r = await api('/api/health');
  expect(r.status === 200 && r.json?.status === 'ok', `got ${r.status}`);
});
await check('signup returns token and fan role', async () => {
  const r = await api('/api/auth/signup', { method: 'POST', body: { email, password: 'smoke-pass-1', name: 'Smoke' } });
  expect(r.status === 201 && r.json?.token && r.json?.user?.role === 'fan', `got ${r.status}`);
  token = r.json.token;
});
await check('login returns token', async () => {
  const r = await api('/api/auth/login', { method: 'POST', body: { email, password: 'smoke-pass-1' } });
  expect(r.status === 200 && r.json?.token, `got ${r.status}`);
});
await check('GET /api/matches lists the match', async () => {
  const r = await api('/api/matches');
  expect(r.status === 200 && r.json.matches.some((m) => m.id === matchId), `match "${matchId}" not listed`);
});
let balls = [];
await check('GET balls?since=0 returns increasing seq', async () => {
  const r = await api(`/api/matches/${matchId}/balls?since=0`);
  expect(r.status === 200, `got ${r.status}`);
  balls = r.json.balls;
  expect(balls.length > 0, 'no balls');
  expect(balls.every((b, i) => i === 0 || b.seq > balls[i - 1].seq), 'seq not increasing');
});
await check('balls?since=<last-2> returns exactly the tail', async () => {
  const cut = balls[balls.length - 3]?.seq ?? 0;
  const r = await api(`/api/matches/${matchId}/balls?since=${cut}`);
  expect(r.json.balls.every((b) => b.seq > cut), 'returned a ball <= since');
});
await check('WS replays missed balls in order, no duplicates', async () => {
  const since = balls[Math.max(0, balls.length - 6)]?.seq ?? 0;
  const msgs = (await collectWs(since, 4000)).filter((m) => m.type === 'ball');
  expect(msgs.length > 0, 'no ball messages');
  const seqs = msgs.map((m) => m.seq);
  expect(seqs.every((s, i) => i === 0 || s > seqs[i - 1]), 'out of order or duplicate');
  expect(seqs[0] === since + 1 || seqs[0] > since, 'first seq not after cursor');
  return `${seqs.length} balls`;
});
await check('WS delivers a live ball within 3.5 s', async () => {
  const latest = balls[balls.length - 1]?.seq ?? 0;
  const msgs = (await collectWs(latest, 3500)).filter((m) => m.type === 'ball' && m.seq > latest);
  expect(msgs.length > 0, 'no live ball in 3.5 s');
});
await check('prediction requires auth (401)', async () => {
  const r = await api(`/api/matches/${matchId}/predictions`, { method: 'POST', body: { innings: 1, over: 2, bucket: '0-5' } });
  expect(r.status === 401, `got ${r.status}`);
});
await check('invalid bucket rejected (400)', async () => {
  const r = await api(`/api/matches/${matchId}/predictions`, { method: 'POST', token, body: { innings: 1, over: 2, bucket: 'x' } });
  expect(r.status === 400, `got ${r.status}`);
});
await check('GET leaderboard', async () => {
  const r = await api(`/api/matches/${matchId}/leaderboard`);
  expect(r.status === 200 && Array.isArray(r.json.leaderboard), `got ${r.status}`);
});
await check('chat: allowed 201, abuse 422', async () => {
  const ok = await api(`/api/matches/${matchId}/chat`, { method: 'POST', token, body: { text: 'What a shot!' } });
  expect(ok.status === 201, `clean message got ${ok.status}`);
  const bad = await api(`/api/matches/${matchId}/chat`, { method: 'POST', token, body: { text: 'you are a stupid idiot, I will kill you' } });
  expect(bad.status === 422, `abusive message got ${bad.status}`);
});
await check('chat rate limit: 429 after 5 per 10 s', async () => {
  let last = 0;
  for (let i = 0; i < 6; i += 1) last = (await api(`/api/matches/${matchId}/chat`, { method: 'POST', token, body: { text: `go go ${i}` } })).status;
  expect(last === 429, `6th rapid message got ${last}`);
});
await check('ask: grounded answer and refusal', async () => {
  const a = await api(`/api/matches/${matchId}/ask`, { method: 'POST', body: { question: 'Who is the top scorer?' } });
  expect(a.status === 200 && typeof a.json.answer === 'string' && a.json.answer.length > 0, `got ${a.status}`);
  const b = await api(`/api/matches/${matchId}/ask`, { method: 'POST', body: { question: 'Who will win the 2030 World Cup?' } });
  expect(/can't|cannot|no recorded|only answer/i.test(b.json?.answer ?? ''), `no refusal: ${b.json?.answer}`);
});
await check('simulate: anonymous 401, fan 403', async () => {
  const anon = await api(`/api/matches/${matchId}/simulate`, { method: 'POST' });
  const fan = await api(`/api/matches/${matchId}/simulate`, { method: 'POST', token });
  expect(anon.status === 401 && fan.status === 403, `anon ${anon.status}, fan ${fan.status}`);
});

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed against ${base} (match "${matchId}")`);
process.exit(failed ? 1 : 0);
