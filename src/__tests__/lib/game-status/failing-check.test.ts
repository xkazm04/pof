/** A failing check cannot hide behind another one: each check's newest result speaks, until it passes. */
import Database from 'better-sqlite3';
import { afterAll, afterEach, beforeEach, expect, it } from 'vitest';
import { parseStatusSnapshot } from '@pof-std/contracts';
import { floorGame } from '@/lib/floor/read/game';
import { buildDecisions } from '@/lib/floor/read/hall/decisions';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { addEvidence, recordOwnerAction, writeDecision } from '@/lib/game-status/writes';
import { dropReports, keptReport } from '@/__tests__/helpers/keptReport';

const G = 'gtai';
const DIM = 'look.art';
const T0 = new Date('2026-12-21T12:00:00.000Z');
const at = (min: number) => ({ db, now: new Date(T0.getTime() + min * 60_000) });
let db: Database.Database;

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  must(writeDecision(G, { dimension: DIM, action: 'confirm', value: 'Riso' }, at(0)));
});
afterEach(() => { db.close(); });
afterAll(dropReports);

const check = (name: string, passed: boolean, min: number) => must(addEvidence(G, { dimension: DIM, name, passed, runRef: passed ? keptReport(G) : undefined }, at(min)));
const snap = () => {
  const s = buildSnapshot(G, at(99).now, { db });
  const parsed = parseStatusSnapshot(s);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  return parsed.value;
};
const gates = () => {
  const g = floorGame(G, { db, now: at(99).now, root: null, snapshot: snap() });
  if (!g.ok) throw new Error('no game');
  return buildOperations(g.data).operations.filter((o) => o.kind === 'failing-gate');
};
const open = () => gates().filter((o) => o.open).map((o) => o.title).sort();

it('a passing check does not hide a failing check of the same decision', () => {
  check('A', false, 1);
  must(writeDecision(G, { dimension: DIM, action: 'evidence', evidence: { name: 'B', passed: true, runRef: keptReport(G) } }, at(2)));
  expect(open()).toEqual(['A']);
  expect(snap().dimensions[DIM]).toMatchObject({ state: 'confirmed', unproven: ['The check "A" fails.'] });
  expect(snap().readiness.proven).toBe(0);
});

it('the answer of the evidence write says the decision is not proven and why', () => {
  check('A', false, 1);
  const r = must(writeDecision(G, { dimension: DIM, action: 'evidence', evidence: { name: 'B', passed: true, runRef: keptReport(G) } }, at(2)));
  expect(r.state).toBe('confirmed');
  expect(r.notProven).toContain('The check "A" fails.');
  const line = db.prepare('SELECT kind, what FROM gs_history ORDER BY id DESC LIMIT 1').get() as { kind: string; what: string };
  expect(line.kind).toBe('evidence-added');
  expect(line.what).toContain('not proven yet');
});

it('a proven decision stops reading proven when addEvidence records a failure, and the row is not rewritten', () => {
  must(writeDecision(G, { dimension: DIM, action: 'evidence', evidence: { name: 'B', passed: true, runRef: keptReport(G) } }, at(1)));
  check('A', false, 2);
  expect(snap().dimensions[DIM].state).toBe('confirmed');
  expect((db.prepare('SELECT state FROM gs_decisions WHERE dimension = ?').get(DIM) as { state: string }).state).toBe('evidenced');
});

it('the failure closes when that same check passes', () => {
  must(writeDecision(G, { dimension: DIM, action: 'evidence', evidence: { name: 'B', passed: true, runRef: keptReport(G) } }, at(1)));
  check('A', false, 2);
  check('A', true, 3);
  expect(open()).toEqual([]);
  expect(snap().dimensions[DIM].unproven).toBeUndefined();
  expect(gates().map((o) => o.status)).toEqual(['superseded']);
});

it('each failing check is its own item, and the owner answers them one by one', () => {
  check('A', false, 1);
  check('B', false, 2);
  expect(open()).toEqual(['A', 'B']);
  const a = gates().find((o) => o.title === 'A');
  const gate = String(a?.id).split(':gate:')[1];
  must(recordOwnerAction(G, { kind: 'reviewed', gate }, at(3)));
  expect(open()).toEqual(['B']);
  // Reviewed closes the item, not the failure: the check still fails.
  expect(snap().dimensions[DIM].unproven).toContain('The check "A" fails.');
});

it('a decision the owner marked not needed asks for nothing and says nothing', () => {
  check('A', false, 1);
  must(writeDecision(G, { dimension: DIM, action: 'na', reason: 'A text game', by: 'you' }, at(2)));
  expect(open()).toEqual([]);
  expect(snap().dimensions[DIM].unproven).toBeUndefined();
});

it('the Hall and the decision page get the reason', () => {
  check('A', false, 1);
  const g = floorGame(G, { db, now: at(99).now, root: null, snapshot: snap() });
  if (!g.ok) throw new Error('no game');
  const none = new Map<string, never>();
  const d = buildDecisions(g.data, { explorationsByDim: none, studioQuestionByDim: none, optionsByDim: none }).decisions.find((x) => x.dimension === DIM);
  expect(d?.unproven).toEqual(['The check "A" fails.']);
});
