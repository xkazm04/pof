// @vitest-environment node
/**
 * The tables of removed features leave the database once, and only after their rows are safe in a file of their own.
 * Every case opens a throwaway file through the real `getDb()`.
 */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { RETIRED_TABLES } from '@/lib/retired-tables';

const DIR = makeTempDir('pof-retired-');
let handles: Database.Database[] = [];
afterEach(() => { vi.restoreAllMocks(); for (const h of handles) if (h.open) h.close(); handles = []; });
afterAll(() => fs.rmSync(DIR, { recursive: true, force: true }));

/** An older database: all 16 tables, three of them with rows, and two tables that stay. */
function older(tag: string, rows = true): string {
  const dir = path.join(DIR, tag);
  fs.mkdirSync(dir);
  const file = path.join(dir, 'pof.db');
  const db = new Database(file);
  for (const t of RETIRED_TABLES) {
    if (t === 'settings') db.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    else if (t === 'session_log') db.exec('CREATE TABLE "session_log" (id INTEGER PRIMARY KEY AUTOINCREMENT, "order" TEXT, big INTEGER, part REAL, raw BLOB)');
    else db.exec(`CREATE TABLE ${t} (id TEXT PRIMARY KEY, note TEXT)`);
  }
  db.exec('CREATE INDEX idx_session_log_order ON session_log("order")');
  db.exec("CREATE TABLE gs_meta (game_id TEXT PRIMARY KEY); INSERT INTO gs_meta VALUES ('a')");
  db.exec("CREATE TABLE reference_wrappers (id TEXT PRIMARY KEY); INSERT INTO reference_wrappers VALUES ('r')");
  if (rows) {
    db.exec("INSERT INTO settings VALUES ('k', 'žluťoučký \u{1F600}')");
    db.prepare('INSERT INTO session_log ("order", big, part, raw) VALUES (?, ?, ?, ?)').run('first', BigInt('9007199254740993'), 0.1, Buffer.from([0, 255, 1]));
    db.prepare('INSERT INTO session_log ("order") VALUES (NULL)').run();
    db.exec("INSERT INTO project_progress VALUES ('p', '{}')");
  }
  db.pragma('user_version = 6');
  db.close();
  return file;
}
async function start(file: string): Promise<Database.Database> {
  process.env.POF_DB_PATH = file;
  vi.resetModules();
  const h = (await import('@/lib/db')).getDb();
  handles.push(h);
  return h;
}
const tables = (db: Database.Database) => (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((t) => t.name);
const version = (db: Database.Database) => db.pragma('user_version', { simple: true });
const archives = (file: string) => { const dir = path.join(path.dirname(file), 'archive'); return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.db')).map((n) => path.join(dir, n)) : []; };

describe('the tables of removed features', () => {
  it('are gone after a start, with every value of every row in the archive, and the other tables stay', async () => {
    const file = older('rows');
    const was = new Database(file, { readonly: true });
    const all = (db: Database.Database, t: string) => db.prepare(`SELECT * FROM ${t} ORDER BY 1`).safeIntegers().all();
    const before = ['settings', 'session_log', 'project_progress'].map((t) => all(was, t));
    was.close();

    const db = await start(file);
    expect(tables(db)).toEqual(['gs_meta', 'reference_wrappers']);
    expect(version(db)).toBe(7);

    const [archive, ...more] = archives(file);
    expect(more).toEqual([]);
    const kept = new Database(archive, { readonly: true });
    handles.push(kept);
    // Only what held rows; an empty table has nothing to keep.
    expect(tables(kept)).toEqual(['project_progress', 'session_log', 'settings']);
    expect(['settings', 'session_log', 'project_progress'].map((t) => all(kept, t))).toEqual(before);
    expect(JSON.parse(fs.readFileSync(path.join(path.dirname(archive), '.poof-scratch.json'), 'utf8'))).toMatchObject({ owner: 'poof', ttlDays: null });

    db.close();
    await start(file);
    expect(archives(file)).toEqual([archive]);
  });

  it('leave no file behind when they hold nothing', async () => {
    const file = older('empty', false);
    expect(tables(await start(file))).toEqual(['gs_meta', 'reference_wrappers']);
    expect(fs.existsSync(path.join(path.dirname(file), 'archive'))).toBe(false);
  });

  it('all stay when the rows can not be saved; Poof starts, and the next start does it', async () => {
    const file = older('blocked');
    const place = path.join(path.dirname(file), 'archive');
    fs.writeFileSync(place, 'a file where the folder should be');
    const db = await start(file);
    expect(tables(db)).toEqual([...RETIRED_TABLES, 'gs_meta', 'reference_wrappers'].sort());
    expect(db.prepare('SELECT COUNT(*) AS c FROM session_log').get()).toEqual({ c: 2 });
    expect(version(db)).toBe(6);
    db.close();
    fs.rmSync(place);
    expect(tables(await start(file))).toEqual(['gs_meta', 'reference_wrappers']);
    expect(archives(file)).toHaveLength(1);
  });

  it('all stay when a row is missing in the archive', async () => {
    const file = older('short');
    const prepare = Database.prototype.prepare;
    vi.spyOn(Database.prototype, 'prepare').mockImplementation(function (this: Database.Database, sql: string) {
      return prepare.call(this, sql.startsWith('INSERT INTO "session_log"') ? sql.replace('INSERT', 'INSERT OR IGNORE').replace('VALUES (?', 'VALUES (1 + 0 * ?') : sql);
    } as typeof prepare);
    const db = await start(file);
    expect(tables(db)).toHaveLength(RETIRED_TABLES.length + 2);
    expect(version(db)).toBe(6);
    expect(fs.readdirSync(path.join(path.dirname(file), 'archive'))).toEqual(['.poof-scratch.json']);
  });
});
