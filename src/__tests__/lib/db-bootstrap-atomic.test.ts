// @vitest-environment node
/**
 * `getDb()` publishes a connection only after its whole start has succeeded. It once kept a half-built one: every later
 * call handed it back, and the app failed at unrelated places until it was started again.
 *
 * Each case opens a throwaway file through the real `getDb()`; `vi.resetModules()` gives each its own connection.
 */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const DIR = makeTempDir('pof-bootstrap-');
let handles: Database.Database[] = [];
afterEach(() => { for (const h of handles) if (h.open) h.close(); handles = []; });
afterAll(() => fs.rmSync(DIR, { recursive: true, force: true }));

const fileOf = (tag: string) => { const dir = path.join(DIR, tag); fs.mkdirSync(dir); return path.join(dir, 'pof.db'); };
async function load(file: string) {
  process.env.POF_DB_PATH = file;
  vi.resetModules();
  const mod = await import('@/lib/db');
  return () => { const h = mod.getDb(); handles.push(h); return h; };
}
const schema = (db: Database.Database) => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all();

describe('the start of the database', () => {
  it('that throws is tried again on the next call, never handed out half-built', async () => {
    const file = fileOf('blocked');
    fs.writeFileSync(file, 'this is no database '.repeat(400));
    const open = await load(file);
    expect(open).toThrow(/not a database/);
    expect(open).toThrow(/not a database/);
    fs.rmSync(file);
    expect(open().prepare('SELECT 1 AS x').get()).toEqual({ x: 1 });
  });

  it('makes no table of its own, and leaves a database it has upgraded alone', async () => {
    const file = fileOf('stamped');
    const first = (await load(file))();
    const version = first.pragma('user_version', { simple: true }) as number;
    expect(version).toBeGreaterThanOrEqual(7);
    expect(schema(first)).toEqual([]);
    first.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)');
    first.prepare("INSERT INTO settings VALUES ('k', 'v')").run();
    const before = schema(first);
    first.close();
    const again = (await load(file))();
    expect(again.pragma('user_version', { simple: true })).toBe(version);
    expect(schema(again)).toEqual(before);
    expect(again.prepare('SELECT value FROM settings').get()).toEqual({ value: 'v' });
  });
});
