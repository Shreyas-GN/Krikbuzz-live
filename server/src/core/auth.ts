/**
 * Authentication helpers: JWT signing/verification, Hono guards, and admin seeding.
 * Tokens are HS256 JWTs valid for 24 hours; the secret comes from the JWT_SECRET binding.
 */
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import type { Context, Next } from 'hono';
import type { Db } from './db.js';
import type { RoomHub } from '../match/rooms.js';

/** The identity carried inside a verified token. */
export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

/** Everything a request handler needs: the database, the live rooms, and configuration from the environment. */
export interface AppEnv {
  DB: Db;
  ROOMS: RoomHub;
  /** Remote address of the TCP peer; used for rate limiting when not behind a trusted proxy. */
  REMOTE_ADDR?: string;
  /** True only behind a reverse proxy that sets X-Forwarded-For (otherwise that header is spoofable). */
  TRUST_PROXY?: boolean;
  JWT_SECRET: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  /** CricketData.org key for the real-cricket feed; stays server-side. */
  CRICKETDATA_API_KEY?: string;
  /** Optional Groq model id to try first (ids are retired regularly). */
  GROQ_MODEL?: string;
}

/** Turns the secret into a signing key, refusing weak or missing secrets up front. */
function getJwtKey(secret: string): Uint8Array {
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET must be configured (min 16 characters)');
  }
  return new TextEncoder().encode(secret);
}

/** Issues a 24-hour token for a logged-in user. */
export async function signToken(user: AuthUser, secret: string): Promise<string> {
  return new SignJWT({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(getJwtKey(secret));
}

/** Validates signature and expiry; throws if the token is bad. Unknown roles degrade to `fan`. */
export async function verifyToken(token: string, secret: string): Promise<AuthUser> {
  const { payload } = await jwtVerify(token, getJwtKey(secret));
  return {
    id: Number(payload.id),
    email: String(payload.email),
    name: String(payload.name),
    role: payload.role === 'admin' ? 'admin' : 'fan',
  };
}

/** Hono middleware: requires `Authorization: Bearer <token>` and stores the user on the context. */
export async function requireAuth(
  c: Context<{ Bindings: AppEnv; Variables: { user: AuthUser } }>,
  next: Next
) {
  const header = c.req.header('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  const token = header.slice(7).trim();
  try {
    const user = await verifyToken(token, c.env.JWT_SECRET);
    c.set('user', user);
    await next();
  } catch {
    return c.json({ error: 'Invalid or expired token' }, 401);
  }
}

/** Hono middleware: must run after `requireAuth`; only lets admins through. */
export async function requireAdmin(
  c: Context<{ Bindings: AppEnv; Variables: { user: AuthUser } }>,
  next: Next
) {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Authentication required' }, 401);
  if (user.role !== 'admin') return c.json({ error: 'Admin access required' }, 403);
  await next();
}

/**
 * Creates the admin account on first run. Does nothing unless ADMIN_PASSWORD is set,
 * so no default admin credentials ever exist.
 */
export async function ensureAdminSeeded(env: AppEnv): Promise<void> {
  const adminEmail = (env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase().trim();
  const adminPassword = env.ADMIN_PASSWORD;
  if (!adminPassword) return;

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?')
    .bind(adminEmail)
    .first<{ id: number }>();

  if (!existing) {
    const hash = bcrypt.hashSync(adminPassword, 10);
    await env.DB.prepare(
      `INSERT OR IGNORE INTO users (email, password_hash, name, role) VALUES (?, ?, 'Match Admin', 'admin')`
    )
      .bind(adminEmail, hash)
      .run();
  }
}
