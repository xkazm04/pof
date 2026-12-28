// @vitest-environment node
/**
 * Every other suite starts from an empty file, where `CREATE TABLE IF NOT EXISTS` makes the newest shape. On a computer
 * that has used Poof before, that statement does nothing: a column written only into the CREATE is missing there, and only there.
 * So a database made of the first shape of every table (`first-shapes.sql`) is opened by the app and compared with a new one.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const DIR = makeTempDir('pof-older-database-');
const FIRST = fs.readFileSync(path.join(__dirname, 'first-shapes.sql'), 'utf8');

/** Every module that makes a table or adds a column, and a call that makes it do so. */
const OWNERS: Record<string, () => Promise<unknown>> = {
  'db.ts': async () => (await import('@/lib/db')).getDb(),
  'cli-spend-db.ts': async () => (await import('@/lib/cli-spend-db')).ensureCliSpendTables(),
  'council/councilDb.ts': async () => (await import('@/lib/council/councilDb')).getCouncilDb(),
  'decision-studio/studioDb.ts': async () => (await import('@/lib/decision-studio/studioDb')).getStudioDb(),
  'devices/devicesDb.ts': async () => (await import('@/lib/devices/devicesDb')).listDevices(),
  'dispatch/thoughtDbOwner.ts': async () => (await import('@/lib/dispatch/thoughtDbOwner')).heldElsewhere('no-game', 'no-thought'),
  'game-status/statusDb.ts': async () => (await import('@/lib/game-status/statusDb')).getStatusDb(),
  'games/registered/registeredDb.ts': async () => (await import('@/lib/games/registered/registeredDb')).getRegisteredGamesDb(),
  'story/story-db-conn.ts': async () => (await import('@/lib/story/story-db-conn')).getStoryDb(),
  'voice/castingDb.ts': async () => (await import('@/lib/voice/conn')).getVoiceDb(),
  'voice/voice-db.ts': async () => (await import('@/lib/voice/conn')).getVoiceDb(),
};

/** Table -> the line of its CREATE, its columns by name, its indexes and triggers. The order of columns does not matter. */
type Shape = Record<string, { sql: string; parts: Record<string, string> }>;

function shapeOf(db: Database.Database): Shape {
  const made = db.prepare("SELECT type, name, tbl_name AS of, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'")
    .all() as { type: string; name: string; of: string; sql: string }[];
  return Object.fromEntries(made.filter((m) => m.type === 'table').map((t) => {
    const columns = db.pragma(`table_info("${t.name}")`) as { name: string; type: string; notnull: number; dflt_value: string | null; pk: number }[];
    const parts = [
      ...columns.map((c) => [`column ${c.name}`, `${c.type}, not null ${c.notnull}, default ${c.dflt_value}, key ${c.pk}`]),
      ...made.filter((m) => m.of === t.name && m.type !== 'table').map((m) => [`${m.type} ${m.name}`, m.sql.replace(/\s+/g, ' ')]),
    ];
    return [t.name, { sql: `${t.sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ')};`, parts: Object.fromEntries(parts) }];
  }));
}

async function opened(file: string): Promise<Shape> {
  process.env.POF_DB_PATH = file;
  vi.resetModules();
  for (const open of Object.values(OWNERS)) await open();
  const { getDb } = await import('@/lib/db');
  const shape = shapeOf(getDb());
  getDb().close();
  return shape;
}

let fresh: Shape, upgraded: Shape, first: Shape;
beforeAll(async () => {
  const file = path.join(DIR, 'older.db');
  const raw = new Database(file);
  raw.exec(FIRST);
  first = shapeOf(raw);
  raw.close();
  upgraded = await opened(file);
  fresh = await opened(path.join(DIR, 'new.db'));
});
afterAll(() => fs.rmSync(DIR, { recursive: true, force: true }));

describe('a database made by the first Poof', () => {
  it('is opened here by every module that makes a table or adds a column', () => {
    const makers = fs.globSync('**/*.ts', { cwd: 'src/lib' }).map((f) => f.replaceAll('\\', '/'))
      .filter((f) => f !== 'db-utils.ts' && /CREATE TABLE|addMissingColumns\(/.test(fs.readFileSync(path.join('src/lib', f), 'utf8')));
    expect(makers.sort()).toEqual(Object.keys(OWNERS).sort());
  });

  it('knows the first shape of every table: a new table adds the line printed here to first-shapes.sql', () => {
    expect(Object.keys(fresh).filter((t) => !first[t]).map((t) => fresh[t].sql)).toEqual([]);
  });

  it('has every column, index and trigger of a new database after the upgrade: a new column also goes through addMissingColumns', () => {
    const differs = Object.entries(fresh).flatMap(([table, { parts }]) => {
      const old = upgraded[table]?.parts ?? {};
      return [...new Set([...Object.keys(parts), ...Object.keys(old)])].filter((p) => parts[p] !== old[p])
        .map((p) => `${table}, ${p}: new "${parts[p] ?? 'none'}", upgraded "${old[p] ?? 'none'}"`);
    });
    expect(differs).toEqual([]);
  });
});
