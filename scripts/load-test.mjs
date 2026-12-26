// Fan-out check: N sockets watch one match and, for each live ball, we measure the spread between the
// first and last client receiving it, plus the gap between balls. Spread is a lower bound on delivery
// latency (client clocks are the same process), so it isolates server fan-out cost.
// Usage: node scripts/load-test.mjs [wsBaseUrl] [matchId] [clients] [seconds]
//   e.g. node scripts/load-test.mjs ws://localhost:8787 demo 50 30
import { createRequire } from 'node:module';
const require = createRequire(new URL('../server/package.json', import.meta.url));
const WebSocket = require('ws');

const [base = 'ws://localhost:8787', matchId = 'demo', clientsArg = '50', secondsArg = '30'] = process.argv.slice(2);
const clients = Number(clientsArg);
const seconds = Number(secondsArg);

const arrivals = new Map(); // seq -> number[] (ms timestamps)
const lastSeq = new Array(clients).fill(0);
let connected = 0;
let orderViolations = 0;
let duplicates = 0;

// Connect with the highest seq seen so far, like the real client does.
for (let i = 0; i < clients; i += 1) {
  const ws = new WebSocket(`${base}/ws?matchId=${matchId}&since=0`);
  ws.on('open', () => { connected += 1; });
  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(String(data)); } catch { return; }
    if (msg.type !== 'ball' || !msg.live) return; // live balls only; replayed history has no `live` flag
    if (msg.seq === lastSeq[i]) duplicates += 1;
    else if (msg.seq < lastSeq[i]) orderViolations += 1;
    lastSeq[i] = msg.seq;
    const list = arrivals.get(msg.seq) ?? [];
    list.push(performance.now());
    arrivals.set(msg.seq, list);
  });
  ws.on('error', () => {});
}

setTimeout(() => {
  const seqs = [...arrivals.keys()].sort((a, b) => a - b);
  const complete = seqs.filter((s) => arrivals.get(s).length === clients);
  const spreads = complete.map((s) => { const a = arrivals.get(s); return Math.max(...a) - Math.min(...a); });
  const gaps = complete.slice(1).map((s, k) => (Math.min(...arrivals.get(s)) - Math.min(...arrivals.get(complete[k]))) / 1000);
  const pct = (arr, p) => (arr.length ? [...arr].sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor(arr.length * p))] : NaN);
  console.log(JSON.stringify({
    matchId, clients, connected, liveBalls: seqs.length, ballsDeliveredToAllClients: complete.length,
    fanoutSpreadMs: { p50: pct(spreads, 0.5), p95: pct(spreads, 0.95), max: Math.max(0, ...spreads) },
    ballGapSeconds: { p50: pct(gaps, 0.5), max: Math.max(0, ...gaps) },
    orderViolations, duplicates,
    pass: connected === clients && complete.length > 0 && complete.length === seqs.length && Math.max(0, ...spreads) < 1000 && orderViolations === 0 && duplicates === 0,
  }, null, 2));
  process.exit(0);
}, seconds * 1000);
