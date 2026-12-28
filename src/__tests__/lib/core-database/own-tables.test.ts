/**
 * How each part of Poof gets the shared connection with its own tables in place (`tablesOf`, `src/lib/db-tables.ts`).
 * Two things went wrong while every part had its own copy of that code: an upgrade of the tables that hold the owner's answers
 * made no safe copy first (only the old tables of `db.ts` did), and a part first used inside a transaction that was rolled back
 * lost its tables for the rest of the process.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { copiesDir, listCopies } from '@/lib/copies/folder';

const DIR = makeTempDir('pof-own-tables-');
const open: Database.Database[] = [];
let n = 0;
afterAll(() => { for (const db of open) db.close(); fs.rmSync(DIR, { recursive: true, force: true }); });

/** A start of Poof on `file`: fresh modules, so a connection of its own. */
async function start(file: string) {
  process.env.POF_DB_PATH = file;
  vi.resetModules();
  const { getDb } = await import('@/lib/db');
  open.push(getDb());
  return getDb;
}
const newFile = () => path.join(DIR, `${n++}`, 'pof.db');
const before = (file: string) => listCopies(file).filter((c) => c.reason === 'before-migration');

type Door = () => Database.Database;
const PARTS: [string, string, () => Promise<Door>][] = [
  ['game status', 'gs_decisions', async () => (await import('@/lib/game-status/statusDb')).getStatusDb],
  ['studio', 'studio_rounds', async () => (await import('@/lib/decision-studio/studioDb')).getStudioDb],
  ['council', 'council_runs', async () => (await import('@/lib/council/councilDb')).getCouncilDb],
  ['voice', 'voice_takes', async () => (await import('@/lib/voice/conn')).getVoiceDb],
  ['story', 'story_graphs', async () => (await import('@/lib/story/story-db-conn')).getStoryDb],
  ['games', 'registered_games', async () => (await import('@/lib/games/registered/registeredDb')).getRegisteredGamesDb],
  ['run spend', 'cli_spend', async () => (await import('@/lib/cli-spend-db')).ensureCliSpendTables],
];

describe('a part first used inside a transaction that is rolled back', () => {
  it.each(PARTS)('%s: has its tables afterwards', async (_part, table, load) => {
    const getDb = await start(newFile());
    const door = await load();
    expect(() => getDb().transaction(() => { door(); throw new Error('rolled back'); })()).toThrow('rolled back');
    expect(door().prepare(`SELECT COUNT(*) AS c FROM ${table}`).get()).toEqual({ c: 0 });
  });
});

describe('the safe copy before a part changes its tables', () => {
  const T = '2026-12-01T10:00:00.000Z';

  /** A database an older Poof left: a decision under its old id, and no `launch_label` yet. */
  async function olderFile(): Promise<string> {
    const file = newFile();
    await start(file);
    const db = (await import('@/lib/game-status/statusDb')).getStatusDb();
    db.prepare('INSERT INTO gs_meta (game_id, onboarded_at, updated_at) VALUES (?, ?, ?)').run('g', T, T);
    db.prepare("INSERT INTO gs_decisions (game_id, dimension, state, answer, updated_at) VALUES ('g', 'production.budget', 'confirmed', '$10 a week', ?)").run(T);
    db.exec('ALTER TABLE gs_meta DROP COLUMN launch_label; ALTER TABLE gs_inbox DROP COLUMN dismissed_at;');
    db.close();
    open.pop();
    return file;
  }

  it('holds the rows and columns as they were, and is made once', async () => {
    const file = await olderFile();
    await start(file);
    const db = (await import('@/lib/game-status/statusDb')).getStatusDb();
    expect(db.prepare('SELECT dimension FROM gs_decisions').all()).toEqual([{ dimension: 'ship.budget' }]);

    expect(before(file)).toHaveLength(1);
    const copy = new Database(path.join(copiesDir(file), before(file)[0].name), { readonly: true });
    try {
      expect(copy.prepare('SELECT dimension, answer FROM gs_decisions').all()).toEqual([{ dimension: 'production.budget', answer: '$10 a week' }]);
      expect((copy.pragma('table_info(gs_meta)') as { name: string }[]).map((c) => c.name)).not.toContain('launch_label');
    } finally {
      copy.close();
    }
  });

  it('is made too when the first use is inside a transaction', async () => {
    const file = await olderFile();
    const getDb = await start(file);
    const { getStatusDb } = await import('@/lib/game-status/statusDb');
    getDb().transaction(() => { getStatusDb(); }).immediate();
    expect(before(file)).toHaveLength(1);
  });

  it('is not made for a new database, nor when nothing changes', async () => {
    const file = newFile();
    for (let i = 0; i < 2; i++) {
      await start(file);
      for (const [, , load] of PARTS) (await load())();
    }
    expect(before(file)).toEqual([]);
  });
});
