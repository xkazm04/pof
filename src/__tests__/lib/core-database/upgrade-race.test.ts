/**
 * The server, the scripts and the command-line harness open the same file. The upgrade asked which columns exist and then
 * added the missing ones without holding the write lock, so of two processes that met an older database
 * at once, the slower one died on "duplicate column name".
 */
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const DIR = makeTempDir('pof-upgrade-race-');
const FILE = path.join(DIR, 'pof.db');
process.env.POF_DB_PATH = FILE;
afterEach(() => vi.restoreAllMocks());
afterAll(() => fs.rmSync(DIR, { recursive: true, force: true }));

const columns = (db: Database.Database) =>
  (db.prepare('PRAGMA table_info(review_snapshots)').all() as { name: string }[]).map((c) => c.name);

it('an older database that another process upgrades at the same moment still opens', async () => {
  // A database one version back: everything there except the newest column.
  const current = (await import('@/lib/db')).getDb();
  const version = current.pragma('user_version', { simple: true }) as number;
  current.exec('ALTER TABLE review_snapshots DROP COLUMN feature_states');
  current.pragma('user_version = 5');
  current.close();
  vi.resetModules();

  // The other process gets its turn between our look at the columns and our ALTER.
  let rival = 'never ran';
  const realExec = Database.prototype.exec;
  vi.spyOn(Database.prototype, 'exec').mockImplementation(function (this: Database.Database, sql: string) {
    if (rival === 'never ran' && sql.includes('ADD COLUMN feature_states')) {
      const other = new Database(FILE, { timeout: 0 });
      try {
        realExec.call(other, sql);
        rival = 'altered first';
      } catch (e) {
        rival = (e as { code?: string }).code ?? String(e);
      } finally {
        other.close();
      }
    }
    return realExec.call(this, sql);
  });

  const { getDb } = await import('@/lib/db');
  expect(() => getDb()).not.toThrow();
  expect(rival).toBe('SQLITE_BUSY');
  expect(getDb().pragma('user_version', { simple: true })).toBe(version);
  expect(columns(getDb()).filter((c) => c === 'feature_states')).toHaveLength(1);
  getDb().close();
});
