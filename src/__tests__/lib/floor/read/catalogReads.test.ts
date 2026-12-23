/** Counting every catalog's entities is the dear part of a catalog game's plan: one request does it once. */
import Database from 'better-sqlite3';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { floorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { storeRecords } from './recordRows';

const count = vi.hoisted(() => ({ n: 0 }));
vi.mock('@/lib/records/store', async (orig) => {
  const real = await orig<typeof import('@/lib/records/store')>();
  return { ...real, listCatalogs: () => { count.n++; return real.listCatalogs(); } };
});

storeRecords();
const db = new Database(':memory:');
ensureStatusTables(db);
afterAll(() => { db.close(); });
beforeEach(() => { count.n = 0; });
const pof = () => {
  const g = floorGame('pof', { db, now: new Date('2026-12-21T10:00:00.000Z'), root: null, snapshot: null });
  if (!g.ok) throw new Error('no game');
  return g.data;
};

it('a catalog room counts its entries by the game they were made for, by its title', () => {
  const facts = (buildL1(pof(), 'items')?.facts ?? []).map((f) => f.label);
  expect(facts[0]).toBe('entries');
  expect(facts.filter((l) => l.startsWith('made for')).length).toBeGreaterThan(0);
  expect(facts).toContain('made for Pillars of Fortune');
  expect(facts).not.toContain('made for pof');
}, 60_000);

it('the plan, a catalog room and the economy room each list the catalogs once', () => {
  const seen: Record<string, number> = {};
  const g = pof();
  expect(buildL0(g).areas.length).toBeGreaterThan(20);
  seen.plan = count.n;
  for (const room of ['items', 'economy']) { count.n = 0; expect(buildL1(pof(), room)).toBeTruthy(); seen[room] = count.n; }
  expect(seen).toEqual({ plan: 1, items: 1, economy: 1 });
}, 60_000);
