// @vitest-environment node
/** A kept answer is voided by a write to what it read, and by nothing else it can be sure of. */
import Database from 'better-sqlite3';
import fs from 'node:fs'; import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { changesOf, onRead, shapeOf, watchReads } from '@/lib/db-changes';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const dir = makeTempDir('db-changes-');
const open: Database.Database[] = [];
afterAll(() => { for (const d of open) d.close(); fs.rmSync(dir, { recursive: true, force: true }); });

let db: Database.Database, file: string, n = 0;
beforeEach(() => {
  file = path.join(dir, `${++n}.db`);
  db = new Database(file); open.push(db);
  db.pragma('journal_mode = WAL'); db.pragma('foreign_keys = ON');
  db.exec(`CREATE TABLE notes (game_id TEXT, id TEXT, v, PRIMARY KEY (game_id, id)); CREATE TABLE plain (k TEXT PRIMARY KEY, v);
    CREATE TABLE parts (id INTEGER PRIMARY KEY, game_id TEXT, plain REFERENCES plain(k) ON DELETE CASCADE);
    INSERT INTO notes VALUES ('a', '1', 0), ('b', '1', 0); INSERT INTO plain VALUES ('x', 1); INSERT INTO parts VALUES (1, 'a', 'x')`);
});
const run = (sql: string, ...p: unknown[]) => db.prepare(sql).run(...p);

describe('what was written', () => {
  it('tells the game and the table of a write, whatever form it takes', () => {
    const c = changesOf(db), base = c.base();
    const moved = (write: () => void) => { const keys = ['notes', 'notes|a', 'notes|b', 'notes|c', 'plain', 'parts|a'], was = keys.map(c.count); write(); return keys.filter((k, i) => c.count(k) !== was[i]); };
    expect(moved(() => run("INSERT INTO notes VALUES ('a', '2', 0)"))).toEqual(['notes', 'notes|a']);
    expect(moved(() => run("INSERT OR REPLACE INTO notes VALUES ('b', '1', 5)"))).toEqual(['notes', 'notes|b']);
    expect(moved(() => run("INSERT INTO notes VALUES ('a', '2', 1) ON CONFLICT DO UPDATE SET v = excluded.v"))).toEqual(['notes', 'notes|a']);
    expect(moved(() => run("UPDATE notes SET game_id = 'c' WHERE game_id = 'b'"))).toEqual(['notes', 'notes|b', 'notes|c']);
    expect(moved(() => run('DELETE FROM notes'))).toEqual(['notes', 'notes|a', 'notes|c']);
    expect(moved(() => run('DELETE FROM plain'))).toEqual(['plain', 'parts|a']);
    expect(c.base()).toBe(base);
  });

  it('voids everything when it cannot tell: another connection, a new or rebuilt table, an open transaction', () => {
    const c = changesOf(db), other = new Database(file); open.push(other);
    const voids = (write: () => void) => { const was = c.base(); write(); return c.base() !== was; };
    expect(voids(() => undefined)).toBe(false);
    expect(voids(() => other.prepare("UPDATE plain SET v = 2").run())).toBe(true);
    expect(voids(() => db.exec('CREATE TABLE late (game_id TEXT)'))).toBe(true);
    expect(voids(() => db.exec("ALTER TABLE plain RENAME TO old; CREATE TABLE plain (k, v); INSERT INTO plain SELECT * FROM old"))).toBe(true);
    // Its triggers were made again under the new names, and each write is counted once.
    const was = c.count('late|a'), base = c.base();
    run("INSERT INTO late VALUES ('a')"); run("INSERT INTO plain VALUES ('y', 1)"); run("INSERT INTO old VALUES ('y', 1)");
    expect(c.count('late|a')).toBe(was + 1);
    expect(c.base()).toBe(base);
    db.transaction(() => { expect(c.base()).not.toBe(c.base()); })();
  });

  it('makes its triggers once for a schema, on a connection whose own statements are heard', () => {
    watchReads(db);
    const c = changesOf(db); let made = 0;
    onRead((_, sql, params) => { if (/temp\.sqlite_schema/.test(sql)) made++; c.readsOf(sql, params); });
    c.base(); c.base(); db.prepare('SELECT * FROM notes').all(); c.base();
    onRead(() => undefined);
    expect(made).toBe(1);
  });

  it('voids everything after a write its triggers did not see', () => {
    const c = changesOf(db), base = c.base();
    db.exec('DROP TRIGGER temp.poof_seen_plain_UPDATE');
    run('UPDATE plain SET v = 9');
    expect(c.base()).not.toBe(base);
  });

  it('writes nothing into the file and leaves the result of a write as it was', () => {
    changesOf(db).base();
    expect(run("UPDATE notes SET v = 1").changes).toBe(2);
    expect(run("INSERT INTO parts (game_id) VALUES ('a')").lastInsertRowid).toBe(2);
    expect(db.prepare("SELECT count(*) AS n FROM main.sqlite_schema WHERE type = 'trigger'").get()).toEqual({ n: 0 });
  });
});

describe('what was read', () => {
  const tables = new Map<string, string | undefined>([['notes', 'game_id'], ['voice_lines', 'gameId'], ['plain', undefined]]);
  it.each([
    ['SELECT * FROM notes WHERE game_id = ? AND v IS NOT NULL ORDER BY id', { at: 0, n: 1 }],
    ['SELECT * FROM notes WHERE v > ? AND game_id = ?', { at: 1, n: 1 }],
    ['SELECT * FROM notes WHERE game_id IN (?, ?) ORDER BY rowid', { at: 0, n: 2 }],
    ['SELECT * FROM voice_lines WHERE gameId = ?', { at: 0, n: 1 }],
    ["SELECT * FROM notes WHERE (v > ? OR lower(v) = ?) AND game_id = ? AND (v NOT IN ('x') OR v >= ?) LIMIT ?", { at: 2, n: 1 }],
    ['SELECT count(*) FILTER (WHERE v = ?) FROM notes WHERE game_id IN (?, ?)', { at: 1, n: 2 }],
  ])('is one game: %s', (sql, games) => expect(shapeOf(sql, tables).games).toEqual(games));

  it.each([
    'SELECT * FROM notes', 'SELECT * FROM notes WHERE game_id = ? OR v = 1', 'SELECT * FROM notes WHERE NOT (v = 1 AND game_id = ?)', 'SELECT * FROM notes WHERE (game_id = ? OR v = 1)', 'SELECT * FROM notes WHERE v = 1 AND (game_id = ?) OR v = 2',
    'SELECT * FROM notes WHERE game_id != ?', 'SELECT * FROM notes WHERE game_id = ? COLLATE NOCASE', "SELECT * FROM notes WHERE v = '?' AND game_id = ?",
    'SELECT * FROM notes WHERE v BETWEEN ? AND game_id', 'SELECT (SELECT count(*) FROM notes) FROM notes WHERE game_id = ?', 'SELECT * FROM notes WHERE game_id = ? || v',
    'SELECT * FROM notes WHERE game_id = ? UNION SELECT * FROM notes', 'SELECT * FROM notes, plain WHERE game_id = ?', 'SELECT * FROM notes WHERE game_id = @g', 'SELECT * FROM plain WHERE k = ?',
  ])('is every row in doubt: %s', (sql) => { const s = shapeOf(sql, tables); expect(s.games).toBeUndefined(); expect(s.tables.length).toBeGreaterThan(0); });

  it('is nothing for the columns of a table', () => expect(shapeOf('PRAGMA table_info(notes)', tables)).toEqual({ tables: [] }));

  it('is heard from a statement prepared long before, however it is run', () => {
    const c = changesOf(db); c.base(); watchReads(db);
    const heard: string[][] = [], st = db.prepare('SELECT id FROM notes WHERE game_id = ?');
    onRead((_, sql, params) => heard.push(c.readsOf(sql, params)));
    st.get('a'); st.all(['b']); expect([...st.iterate('a')]).toHaveLength(1); expect(st.pluck().all('a')).toEqual(['1']);
    db.prepare('SELECT id FROM notes WHERE game_id = ?').bind('a').all();
    onRead(() => undefined);
    expect(heard).toEqual([['notes|a'], ['notes|b'], ['notes|a'], ['notes|a'], ['notes']]);
  });
});
