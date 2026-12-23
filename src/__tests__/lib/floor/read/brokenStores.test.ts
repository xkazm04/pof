/**
 * What is stored but can no longer be read is not the same as what nobody has written: the plan and the lore room say
 * so (the owner would otherwise ask the agent to write from nothing), and the server's log names it once.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FloorL0Schema } from '@/lib/floor/types';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { loreBuild } from '@/lib/floor/read/lore';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';
import { logger } from '@/lib/logger';

const ledger = vi.hoisted(() => ({ broken: true }));
vi.mock('@/lib/catalog/pipelines/contracts/contractsSync', async (orig) => {
  const real = await orig<typeof import('@/lib/catalog/pipelines/contracts/contractsSync')>();
  return { ...real, contractsLedger: (...a: Parameters<typeof real.contractsLedger>) => { if (ledger.broken) throw new Error('EPERM: quests'); return real.contractsLedger(...a); } };
});

const NOW = new Date('2026-12-21T10:00:00.000Z');
const G = 'gtai';
/** Kept over the tests: a failure is said once per process, so a later test may only find the line an earlier one caused. */
const said: string[] = [];
let db: Database.Database;
beforeEach(() => {
  vi.spyOn(logger, 'warn').mockImplementation((...a: unknown[]) => { said.push(a.join(' ')); });
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { db.close(); });
const game = (): FloorGame => {
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  return g.data;
};
const area = (id: string) => FloorL0Schema.parse(buildL0(game())).areas.find((a) => a.id === id);
const store = (table: string) => db.prepare(`INSERT INTO ${table} (game_id, body_json, by, updated_at) VALUES (?, '{"old":true}', 'agent', ?)`).run(G, NOW.toISOString());

it('lore that is stored but unreadable is not "never written"', async () => {
  expect(await loreBuild(game())).toEqual({ ok: true, data: null });
  expect(area('codex')?.note).toMatch(/No agent has read/);
  store('gs_lore');
  const answer = await loreBuild(game());
  expect(answer).toMatchObject({ ok: false, error: { status: 500, error: expect.stringMatching(/can no longer be read/) } });
  expect(area('codex')).toMatchObject({ state: 'no-source', metrics: [], note: expect.stringMatching(/can no longer be read/) });
  expect(said.filter((l) => /the lore/.test(l))).toHaveLength(1);
});

it('a stored plan structure that is unreadable is named in the log', () => {
  store('gs_floor_structure');
  expect(buildL0(game()).structure).toEqual({ source: 'derived' });
  expect(said).toContainEqual(expect.stringMatching(/plan structure/));
});

it('a quest folder that cannot be read keeps its room on the plan, with the reason and no count', () => {
  expect(area('quests')).toMatchObject({ state: 'no-source', metrics: [], note: expect.stringMatching(/could not be read/) });
  expect(said).toContainEqual(expect.stringMatching(/quest.*EPERM/));
});
