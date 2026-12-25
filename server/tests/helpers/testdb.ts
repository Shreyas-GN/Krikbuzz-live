import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDb, migrate, type Db } from '../../src/core/db.js';

const created: string[] = [];

process.on('exit', () => {
  for (const base of created) {
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      try {
        rmSync(base + suffix, { force: true });
      } catch {
        // Best effort: a temp file left behind is harmless.
      }
    }
  }
});

/**
 * A fresh, fully migrated libSQL database in a temp file. A file (not `:memory:`) because libSQL opens a
 * separate empty database for every transaction on `:memory:`, which would break migrations and batches.
 */
export async function createTestD1(): Promise<Db> {
  const path = join(tmpdir(), `krikbuzz-test-${randomUUID()}.db`);
  created.push(path);
  const db = createDb(`file:${path.replace(/\\/g, '/')}`);
  await migrate(db);
  return db;
}
