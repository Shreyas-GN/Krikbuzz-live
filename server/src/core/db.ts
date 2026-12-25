/**
 * Database access over libSQL (Turso). The surface mirrors the small subset of Cloudflare D1's API the
 * app was written against (prepare/bind/first/all/run/batch), so every query stays as it was and only
 * the connection changes. `url` is `libsql://<db>.turso.io` (with TURSO_AUTH_TOKEN) in production, or a
 * local `file:` / `:memory:` URL for development and tests.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient, type Client, type InStatement, type InValue, type ResultSet } from '@libsql/client';

export interface RunResult {
  meta: { changes: number; last_row_id: number };
}

export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<RunResult>;
  /** @internal The libSQL statement this wraps; used by `batch`. */
  readonly stmt: InStatement;
}

export interface Db {
  prepare(sql: string): Statement;
  /** Runs the statements in order inside one transaction; all succeed or none apply. */
  batch(statements: Statement[]): Promise<RunResult[]>;
  /** The underlying client (migrations, shutdown). */
  readonly client: Client;
}

const toValue = (v: unknown): InValue => {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v as InValue;
};

function rowsOf<T>(rs: ResultSet): T[] {
  return rs.rows.map((row) => {
    const out: Record<string, unknown> = {};
    rs.columns.forEach((col, i) => {
      out[col] = row[i];
    });
    return out as T;
  });
}

const runResult = (rs: ResultSet): RunResult => ({
  meta: { changes: rs.rowsAffected, last_row_id: Number(rs.lastInsertRowid ?? 0) },
});

function statement(client: Client, sql: string, args: InValue[] = []): Statement {
  const stmt: InStatement = { sql, args };
  return {
    stmt,
    bind: (...values) => statement(client, sql, values.map(toValue)),
    first: async <T>() => rowsOf<T>(await client.execute(stmt))[0] ?? null,
    all: async <T>() => ({ results: rowsOf<T>(await client.execute(stmt)) }),
    run: async () => runResult(await client.execute(stmt)),
  };
}

export function createDb(url: string, authToken?: string): Db {
  const client = createClient({ url, authToken: authToken || undefined });
  return {
    client,
    prepare: (sql) => statement(client, sql),
    batch: async (statements) => (await client.batch(statements.map((s) => s.stmt), 'write')).map(runResult),
  };
}

const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url));

/**
 * Applies `migrations/*.sql` in filename order, each in its own transaction, and records it in
 * `_migrations` so it never runs twice. Returns the names applied by this call.
 */
export async function migrate(db: Db): Promise<string[]> {
  const { client } = db;
  await client.execute('PRAGMA foreign_keys = ON');
  await client.execute(
    'CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))'
  );
  const done = new Set(
    (await client.execute('SELECT name FROM _migrations')).rows.map((r) => String(r[0]))
  );

  const applied: string[] = [];
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    const tx = await client.transaction('write');
    try {
      await tx.executeMultiple(readFileSync(MIGRATIONS_DIR + file, 'utf8'));
      await tx.execute({ sql: 'INSERT INTO _migrations (name) VALUES (?)', args: [file] });
      await tx.commit();
      applied.push(file);
    } catch (err) {
      await tx.rollback();
      throw new Error(`Migration ${file} failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      tx.close();
    }
  }
  return applied;
}
