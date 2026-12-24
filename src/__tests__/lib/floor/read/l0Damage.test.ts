/** What an area has lost is in its `damage` as well as its note; a note that only explains is not damage. */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FloorL0Schema } from '@/lib/floor/types';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0, foldMergedAreas } from '@/lib/floor/read/l0';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { setRecords } from '@/lib/game-status/records';
import { setMeta } from '@/lib/game-status/writes';
import { logger } from '@/lib/logger';

vi.mock('@/lib/games/quests/questLedger', async (orig) => {
  const real = await orig<typeof import('@/lib/games/quests/questLedger')>();
  return { ...real, contractsLedger: () => { throw new Error('EPERM: quests'); } };
});

const NOW = new Date('2026-12-21T10:00:00.000Z');
const G = 'gtai';
let db: Database.Database;
beforeEach(() => {
  vi.spyOn(logger, 'warn').mockImplementation(() => {});
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { db.close(); vi.restoreAllMocks(); });
const game = (): FloorGame => {
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  return g.data;
};
const area = (id: string) => FloorL0Schema.parse(buildL0(game())).areas.find((a) => a.id === id);

it('says the same sentence as the note where data can not be read, and nothing where the note only explains', () => {
  expect(area('quests')?.damage).toBe(area('quests')?.note);
  expect(area('quests')?.damage).toMatch(/could not be read/);
  expect(area('codex')?.note).toMatch(/No agent has read/);
  expect(area('codex')?.damage).toBeUndefined();
  db.prepare("INSERT INTO gs_lore (game_id, body_json, by, updated_at) VALUES (?, '{\"old\":true}', 'agent', ?)").run(G, NOW.toISOString());
  expect(area('codex')?.damage).toBe(area('codex')?.note);
});

it('a damaged record of a collection is damage of its room; an ungraded one is not', () => {
  expect(setRecords(G, { collection: 'tides', label: 'Tides', records: [{ id: 'neap', name: 'Neap' }], by: 'agent' }, { db, now: NOW }).ok).toBe(true);
  expect(area('tides')?.note).toMatch(/Nobody has said/);
  expect(area('tides')?.damage).toBeUndefined();
  db.prepare("UPDATE gs_records SET body_json = '[' WHERE game_id = ?").run(G);
  expect(area('tides')?.damage).toBe(area('tides')?.note);
});

it('a view folded into its host takes its damage along', () => {
  const a = { group: 'story', state: 'measured' as const, metrics: [] };
  const [host] = foldMergedAreas([{ ...a, id: 'quests', label: 'Quests' }, { ...a, id: 'dialogue', label: 'Dialogue', damage: 'Its lines can not be read.' }]);
  expect(host.damage).toBe('Its lines can not be read.');
});
