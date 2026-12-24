/**
 * A game nobody has reported on yet: its plan shows what Poof reads itself (quests, enemies, abilities) and names no
 * decision. Until 2026-12-23 such a plan was empty, although every one of these rooms opened when asked for by address.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { snapshotAreas } from '@/lib/floor/read/l0/snapshotAreas';
import { FloorL0Schema } from '@/lib/floor/types';
import { ensureStatusTables } from '@/lib/game-status/statusDb';

const files = vi.hoisted(() => ({ there: true }));
vi.mock('@/lib/floor/read/sources', async (orig) => {
  const real = await orig<typeof import('@/lib/floor/read/sources')>();
  const row = (id: string) => ({ values: { id } });
  return {
    ...real,
    questLedgerId: () => (files.there ? 'gtai' : undefined),
    questLedger: () => (files.there ? { gameId: 'gtai', quests: [{ questId: 'q1', act: 'act1' }, { questId: 'q2', act: null }] } : undefined),
    combatTables: () => (files.there ? { gameId: 'gtai', tables: { enemies: [row('swat')], powers: [row('gearbox')], melee: [] }, unread: new Set() } : undefined),
  };
});

const NOW = new Date('2026-12-23T10:00:00.000Z');
let db: Database.Database;
beforeEach(() => { files.there = true; db = new Database(':memory:'); ensureStatusTables(db); });
afterEach(() => { db.close(); });
const game = (): FloorGame => {
  const g = floorGame('gtai', { db, now: NOW, root: null, snapshot: null });
  if (!g.ok) throw new Error('no game');
  return g.data;
};

it('shows the rooms Poof reads from the game\u2019s own files', () => {
  const areas = snapshotAreas(game());
  expect(areas.map((a) => [a.id, a.state, a.metrics[0]?.value])).toEqual([
    ['quests', 'measured', 2], ['codex', 'no-source', undefined], ['enemies', 'measured', 1], ['abilities', 'measured', 1],
  ]);
  expect(FloorL0Schema.parse(buildL0(game())).hall.pendingDecisions).toMatchObject({ state: 'no-source' });
});

it('names no decision room and no vision, because nothing says what was decided', () => {
  expect(snapshotAreas(game()).some((a) => a.state === 'decision-only' || a.id === 'vision')).toBe(false);
});

it('stays empty when Poof can read nothing either', () => {
  files.there = false;
  expect(snapshotAreas(game())).toEqual([]);
});
