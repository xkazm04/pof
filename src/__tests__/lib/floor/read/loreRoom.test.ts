/** The plan's lore tile: Poof's own count of the stored lore, and the room a `codex` catalog already fills. */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Lore } from '@pof-std/contracts';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { storedLore } from '@/lib/floor/read/sources';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';
import { floorFixture } from '@/lib/floor/fixtures';

const codex = vi.hoisted(() => ({ entries: 0 }));
vi.mock('@/lib/records/store', async (orig) => ({
  ...(await orig<typeof import('@/lib/records/store')>()),
  listCatalogs: () => [{ catalogId: 'codex', label: 'Codex', steps: ['Concept Brief'], entityCount: codex.entries }],
  listRecords: () => Array.from({ length: codex.entries }, (_, i) => ({ id: `e${i}`, name: `Entry ${i}`, catalogId: 'codex' })),
  listStepResults: () => [],
}));

const NOW = new Date('2026-12-21T10:00:00.000Z');
const G = 'pof';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  codex.entries = 0;
  expect(setMeta(G, { pitch: 'A lighthouse' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { db.close(); });

const game = (): FloorGame => {
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error(g.error.error);
  return g.data;
};
const room = () => buildL0(game()).areas.find((a) => a.id === 'codex');

it('keeps the room of a codex catalog that has records once the game has a status', () => {
  codex.entries = 3;
  expect(room()?.metrics[0]).toMatchObject({ label: 'entities', value: 3 });
});

it('says no lore was read while the codex catalog is empty', () => {
  expect(room()?.note).toMatch(/No agent has read/);
});

it('counts an older stored document from its rows, whatever it says about itself', () => {
  const old = floorFixture('rtai').lore as Lore;
  db.prepare('INSERT INTO gs_lore (game_id, body_json, by, updated_at) VALUES (?, ?, ?, ?)').run(G, JSON.stringify(old), 'agent', NOW.toISOString());
  expect(old.counts.characters.total).toBeGreaterThan(old.characters.length);
  expect(storedLore(game())?.lore.counts.characters.total).toBe(old.characters.length);
  expect(room()?.metrics[0]).toMatchObject({ label: 'lore entries', value: old.characters.length + old.places.length + old.factions.length + old.threads.length });
});
