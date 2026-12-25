/** The history lines no decision's page shows reach the plan: who wrote what and when, once each, the newest first. */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { FloorL0Schema } from '@/lib/floor/types';
import { floorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { writtenByAgents, WRITTEN_SHOWN } from '@/lib/floor/read/l0/written';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { appendHistory, setMeta } from '@/lib/game-status/writes';

const NOW = new Date('2026-12-21T10:00:00.000Z');
const G = 'gtai';
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); ensureStatusTables(db); });
afterEach(() => { db.close(); });

const game = () => {
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  return g.data;
};
const line = (who: string, what: string, dimension?: string, at = NOW.toISOString()) =>
  appendHistory(db, G, at, { who, what, kind: 'lore-set', ...(dimension ? { dimension } : {}) });

it('says nothing where no agent wrote', () => {
  expect(writtenByAgents(game())).toBeUndefined();
  expect(FloorL0Schema.parse(buildL0(game())).written).toBeUndefined();
});

it('takes the lines of no decision by an agent, the same words once', () => {
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
  line('Claude Code', 'Lore set: 3 sections', undefined, '2026-12-22T08:00:00.000Z');
  line('you', 'Thought cancelled: x');
  line('Poof', 'Thought stuck');
  line('poof-runner', 'Thought finished');
  line('Claude Code', 'Answered for a decision', 'combat.feel');
  line('Claude Code', 'Lore set: 3 sections', undefined, '2026-12-23T08:00:00.000Z');
  const written = FloorL0Schema.parse(buildL0(game())).written!;
  expect(written.lines.map((l) => [l.what, l.times])).toEqual([['Lore set: 3 sections', 2], ['Set pitch', 1]]);
  expect(written.lines[0]).toMatchObject({ who: 'Claude Code', at: '2026-12-23T08:00:00.000Z' });
  expect(written.more).toBe(0);
});

it('shows at most 50, the newest first, and says how many more there are', () => {
  for (let i = 0; i < WRITTEN_SHOWN + 7; i++) line('Claude Code', `write ${i}`);
  const written = writtenByAgents(game())!;
  expect(written.lines).toHaveLength(WRITTEN_SHOWN);
  expect(written.lines[0].what).toBe(`write ${WRITTEN_SHOWN + 6}`);
  expect(written.more).toBe(7);
});
