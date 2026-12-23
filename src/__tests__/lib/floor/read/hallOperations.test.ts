/**
 * The Hall's operations keep the words of the stores they read: paused work is still open, a thought that stopped and
 * waits for the owner is the owner's move, and an item nothing can close is not left open.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { WorkStateSchema } from '@pof-std/contracts';
import { floorGame } from '@/lib/floor/read/game';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import type { HallOperation } from '@/lib/floor/types';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { logWork } from '@/lib/game-status/productionWrites';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const AT = NOW.toISOString();
const G = 'gtai';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { db.close(); });

function operations(gameId = G): HallOperation[] {
  const g = floorGame(gameId, { db, now: NOW, root: null, snapshot: buildSnapshot(gameId, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  return buildOperations(g.data).operations;
}
const thought = (id: string, state: string, reason: string | null) => db.prepare(`INSERT INTO gs_thoughts
  (game_id, id, kind, text, title, room, state, part_index, reason, branch, work_run_id, fitting, recipe_json, session_id, worktree, turns, created_at, updated_at, ended_at)
  VALUES (?, ?, 'mission', 'text', 'A rooftop chase', 'quests', ?, 0, ?, NULL, '', 0, NULL, NULL, NULL, 0, ?, ?, NULL)`).run(G, id, state, reason, AT, AT);

it('work that is not finished is open, whatever word the store has for it', () => {
  for (const state of WorkStateSchema.options) expect(logWork(G, { title: `Run ${state}`, state, by: 'agent' }, { db, now: NOW }).ok).toBe(true);
  const open = operations().filter((o) => o.kind === 'work-run' && o.open).map((o) => o.status).sort();
  expect(open).toEqual(['paused', 'planned', 'running']);
});

it('a thought that stopped and waits for the owner is the owner\'s move, with its reason', () => {
  thought('t-00000001', 'stuck', 'Which roof is it?');
  thought('t-00000002', 'interrupted', null);
  thought('t-00000003', 'running', null);
  const by = new Map(operations().filter((o) => o.kind === 'thought-recipe').map((o) => [o.status, o]));
  expect(by.get('stuck')?.needs).toBe('review');
  expect((by.get('stuck') as Record<string, unknown>).waitingOn).toBe('It is stuck and needs you: Which roof is it?');
  expect(by.get('interrupted')?.needs).toBe('review');
  expect((by.get('interrupted') as Record<string, unknown>).waitingOn).toBe('It was interrupted and waits to be resumed.');
  expect(by.get('running')?.needs).toBe('none');
});
