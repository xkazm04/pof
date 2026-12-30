/** What a check's write answers, and what it puts in the history, is what the page then reads: in every situation a decision can be in. */
import Database from 'better-sqlite3';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { addEvidence, fixProblem, openProblem, recordOwnerAction, writeDecision, type WriteResult } from '@/lib/game-status/writes';
import { dropReports, keptReport } from '@/__tests__/helpers/keptReport';

const G = 'gtai';
const DIM = 'ship.budget';
const NOW = new Date('2026-12-28T12:00:00.000Z');
let db: Database.Database;
const opts = () => ({ db, now: NOW });
const must = <T>(r: WriteResult<T>): T => { if (!r.ok) throw new Error(r.error); return r.data; };

beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  must(writeDecision(G, { dimension: DIM, action: 'confirm', value: 'Small' }, opts()));
});
afterEach(() => { db.close(); });
afterAll(dropReports);

const problem = (severity: 'blocked' | 'attention', dimension = DIM) => must(openProblem(G, { id: 'p-x', kind: 'budget', dimension, severity, title: 'The quote ran out' }, opts()));
const check = (name: string, passed: boolean, runRef?: string) => must(writeDecision(G, { dimension: DIM, action: 'evidence', evidence: { name, passed, runRef } }, opts()));
const lock = () => must(recordOwnerAction(G, { kind: 'move', dimension: DIM, value: 'locked' }, opts()));
const view = () => buildSnapshot(G, NOW, { db })!.dimensions[DIM];
const lastLine = () => db.prepare('SELECT kind, to_val FROM gs_history ORDER BY id DESC LIMIT 1').get() as { kind: string; to_val: string };

/** Each situation, and what a pass with a readable report makes of it. */
const SITUATIONS: [string, () => void, string][] = [
  ['nothing else', () => {}, 'evidenced'],
  ['another check fails', () => { check('Other', false); }, 'confirmed'],
  ['a problem to look at is open', () => { problem('attention'); }, 'confirmed'],
  ['a blocking problem is open', () => { problem('blocked'); }, 'blocked'],
  ['a blocking problem stored under the old id is open', () => { problem('blocked'); db.exec(`UPDATE gs_problems SET dimension = 'production.budget'`); }, 'blocked'],
  ['its problem is fixed', () => { problem('blocked'); must(fixProblem(G, { id: 'p-x' }, opts())); }, 'evidenced'],
  ['the problem is on another decision', () => { problem('blocked', 'look.art'); }, 'evidenced'],
  ['locked', () => { lock(); }, 'locked'],
  ['locked, with a blocking problem', () => { lock(); problem('blocked'); }, 'blocked'],
];

describe.each(SITUATIONS)('%s', (_name, before, passes) => {
  it.each<[string, () => ReturnType<typeof check>]>([
    ['a pass with a report', () => check('Budget sheet', true, keptReport(G))],
    ['a pass that names no file', () => check('Budget sheet', true)],
    ['a fail', () => check('Budget sheet', false)],
  ])('%s', (kind, write) => {
    before();
    const r = write();
    expect(r.state).toBe(view().state);
    expect(lastLine().to_val).toBe(view().state);
    if (kind === 'a pass with a report') expect(r.state).toBe(passes);
    // "Proved" is said only of a decision nothing stands against, and the answer names what does.
    expect(lastLine().kind === 'proven').toBe(r.notProven === undefined);
    if (view().state !== 'evidenced' && view().state !== 'locked') expect(r.notProven).toBeDefined();
  });
});

it('names the open problem, in both ways to record a pass', () => {
  problem('attention');
  expect(check('Budget sheet', true, keptReport(G)).notProven).toContain('The problem "The quote ran out" (p-x) is still open.');
  expect(must(addEvidence(G, { dimension: DIM, name: 'Budget sheet', passed: true, runRef: keptReport(G) }, opts())).notProven).toContain('(p-x) is still open.');
});
