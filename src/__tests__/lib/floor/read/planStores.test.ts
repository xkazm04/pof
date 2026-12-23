/** One store that fails does not take the whole plan: its rooms say what could not be read, the others are drawn. */
import Database from 'better-sqlite3';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { floorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { FloorL0Schema } from '@/lib/floor/types';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { logger } from '@/lib/logger';
import { storeRecords } from './recordRows';

const { fail, broken } = vi.hoisted(() => ({ fail: () => { throw new Error('database disk image is malformed'); }, broken: { records: false } }));
vi.mock('@/lib/records/store', async (orig) => {
  const real = await orig<typeof import('@/lib/records/store')>();
  return { ...real, listStepResults: fail, listCatalogs: () => (broken.records ? fail() : real.listCatalogs()) };
});
vi.mock('@/lib/cli-spend-db', async (orig) => ({ ...(await orig<typeof import('@/lib/cli-spend-db')>()), getSpendDashboard: fail }));

storeRecords();
const db = new Database(':memory:');
ensureStatusTables(db);
afterAll(() => { db.close(); });
beforeEach(() => { vi.spyOn(logger, 'warn').mockImplementation(() => undefined); });
const pof = () => {
  const g = floorGame('pof', { db, now: new Date('2026-12-21T10:00:00.000Z'), root: null, snapshot: null });
  if (!g.ok) throw new Error('no game');
  return g.data;
};

it('the plan still answers, with no figure it could not read', () => {
  let areas: ReturnType<typeof buildL0>['areas'] = [];
  expect(() => { areas = FloorL0Schema.parse(buildL0(pof())).areas; }).not.toThrow();
  const items = areas.find((a) => a.id === 'items');
  expect(items?.metrics[0]).toEqual({ label: 'entities', value: expect.any(Number) });
  expect(items?.health).toBeUndefined();
  expect(items?.note).toBe('The results of its production steps could not be read');
  const economy = areas.find((a) => a.id === 'economy');
  expect(economy?.health).toBeUndefined();
  expect(economy?.note).toBe('The results of its production steps could not be read');
  expect(areas.find((a) => a.id === 'llm-cost')).toMatchObject({ state: 'no-source', metrics: [], note: 'What the studio spent on models could not be read' });
}, 60_000);

it('a room whose only store fails is an honest placeholder, a catalog room keeps its rows', () => {
  expect(buildL1(pof(), 'llm-cost')).toBeNull();
  expect(buildL1(pof(), 'items')?.rows.length).toBeGreaterThan(0);
}, 60_000);

it('a plan whose records can not be read keeps its rooms, with the reason and no count', () => {
  broken.records = true;
  const areas = FloorL0Schema.parse(buildL0(pof())).areas;
  broken.records = false;
  expect(areas.find((a) => a.id === 'items')).toMatchObject({ state: 'no-source', metrics: [], note: 'Its entries could not be read' });
  expect(areas.find((a) => a.id === 'economy')).toMatchObject({ state: 'no-source', metrics: [], note: 'Its entries could not be read' });
}, 60_000);
