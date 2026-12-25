/**
 * The server, the scripts and the command-line harness open the same file. An upgrade holds the write lock from its first
 * look to the version stamp: without it, a row another process writes between the export of a table and its removal is
 * lost, and of two processes that upgrade at once the slower one fails.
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

it('no other process writes between the export of a table and its removal', async () => {
  const older = new Database(FILE);
  older.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT); INSERT INTO settings VALUES ('k', 'v')");
  older.pragma('user_version = 6');
  older.close();

  // The other process gets its turn right before the table is dropped.
  let rival = 'never ran';
  const realExec = Database.prototype.exec;
  vi.spyOn(Database.prototype, 'exec').mockImplementation(function (this: Database.Database, sql: string) {
    if (rival === 'never ran' && sql.startsWith('DROP TABLE')) {
      const other = new Database(FILE, { timeout: 0 });
      try {
        realExec.call(other, "INSERT INTO settings VALUES ('late', 'v')");
        rival = 'wrote first';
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
  expect(getDb().prepare("SELECT 1 FROM sqlite_master WHERE name = 'settings'").get()).toBeUndefined();
  getDb().close();
});
