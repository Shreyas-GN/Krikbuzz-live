/**
 * Process entry point: opens the Turso/libSQL database, applies migrations, starts the match rooms,
 * and serves the API, the WebSocket stream (/ws) and the built frontend from one HTTP port.
 *
 * Configuration (environment variables):
 *   TURSO_DATABASE_URL   libsql://<db>.turso.io, or file:./data/krikbuzz.db for local development
 *   TURSO_AUTH_TOKEN     required for a remote Turso database
 *   JWT_SECRET           at least 16 characters
 *   ADMIN_EMAIL / ADMIN_PASSWORD, GEMINI_API_KEY, GROQ_API_KEY, GROQ_MODEL, CRICKETDATA_API_KEY   optional
 *   PORT (default 8787), TRUST_PROXY=1 when behind a reverse proxy
 */
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { WebSocketServer } from 'ws';
import { aiFromEnv } from './integrations/ai.js';
import type { AppEnv } from './core/auth.js';
import { createDb, migrate } from './core/db.js';
import { app } from './index.js';
import { Registry } from './match/rooms.js';
import { fallbackBallCommentary } from './integrations/ai.js';
import { demoteStrayLiveMatches, ensureDemoMatch, resolveLiveMatch, seedTournament } from './tournament/tournament.js';
import { DEMO_MATCH_ID } from './match/formats.js';

const MATCH_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const MAX_WS_PAYLOAD_BYTES = 1024;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function main(): Promise<void> {
  const jwtSecret = requireEnv('JWT_SECRET');
  if (jwtSecret.length < 16) throw new Error('JWT_SECRET must be at least 16 characters');

  const dbUrl = process.env.TURSO_DATABASE_URL ?? 'file:./data/krikbuzz.db';
  if (dbUrl.startsWith('file:')) {
    const path = dbUrl.slice('file:'.length);
    if (path && path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
  } else if (!process.env.TURSO_AUTH_TOKEN) {
    throw new Error('TURSO_AUTH_TOKEN is required for a remote database');
  }

  const db = createDb(dbUrl, process.env.TURSO_AUTH_TOKEN);
  const applied = await migrate(db);
  if (applied.length > 0) console.log(JSON.stringify({ level: 'info', event: 'migrations_applied', applied }));

  const ai = aiFromEnv({
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GROQ_MODEL: process.env.GROQ_MODEL,
  });
  await seedTournament(db, fallbackBallCommentary);
  await ensureDemoMatch(db);
  const liveMatchId = await resolveLiveMatch(db);
  const demoted = await demoteStrayLiveMatches(db, liveMatchId);
  if (demoted > 0) console.log(JSON.stringify({ level: 'info', event: 'stray_live_matches_demoted', count: demoted }));
  // The demo match is always live alongside the tournament's current fixture.
  const rooms = new Registry(db, ai, liveMatchId ? [DEMO_MATCH_ID, liveMatchId] : [DEMO_MATCH_ID]);
  rooms.start();

  const baseEnv: AppEnv = {
    DB: db,
    ROOMS: rooms,
    JWT_SECRET: jwtSecret,
    TRUST_PROXY: process.env.TRUST_PROXY === '1',
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GROQ_MODEL: process.env.GROQ_MODEL,
    CRICKETDATA_API_KEY: process.env.CRICKETDATA_API_KEY,
  };

  // Static frontend (built into ../frontend/dist) with single-page-app fallback to index.html.
  const distDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
  const root = relative(process.cwd(), distDir).replace(/\\/g, '/') || '.';
  const web = new Hono();
  web.use('*', serveStatic({ root }));
  web.get('*', serveStatic({ root, path: 'index.html' }));
  if (!existsSync(distDir)) {
    console.warn(JSON.stringify({ level: 'warn', event: 'frontend_not_built', distDir }));
  }

  const port = Number(process.env.PORT ?? 8787);
  const server = serve({
    port,
    fetch: (request, bindings) => {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith('/api/')) {
        const remote = (bindings as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket
          ?.remoteAddress;
        return app.fetch(request, { ...baseEnv, REMOTE_ADDR: remote });
      }
      return web.fetch(request);
    },
  });

  // WebSocket stream: GET /ws?matchId=<id>&since=<seq>
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD_BYTES });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const matchId = url.searchParams.get('matchId') || 'demo';
    if (url.pathname !== '/ws' || !MATCH_ID_PATTERN.test(matchId)) {
      socket.destroy();
      return;
    }
    const sinceRaw = Number(url.searchParams.get('since'));
    const since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? Math.floor(sinceRaw) : 0;
    wss.handleUpgrade(req, socket, head, (ws) => {
      rooms.get(matchId).attach(ws, since).catch((err) => {
        console.error(JSON.stringify({ level: 'error', event: 'ws_attach_failed', matchId, err: String(err) }));
        ws.close(1011, 'internal error');
      });
    });
  });

  const shutdown = () => {
    rooms.stop();
    wss.close();
    server.close(() => {
      db.client.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  console.log(JSON.stringify({ level: 'info', event: 'listening', port, database: dbUrl.startsWith('file:') ? dbUrl : 'turso' }));
}

main().catch((err) => {
  console.error(JSON.stringify({ level: 'fatal', error: err instanceof Error ? err.message : String(err) }));
  process.exit(1);
});
