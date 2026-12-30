/** A check proves the answer it was recorded for, not the one that came after it. */
import Database from 'better-sqlite3';
import { afterAll, afterEach, beforeEach, expect, it } from 'vitest';
import type { FloorGame } from '@/lib/floor/read/game';
import { buildL2Page } from '@/lib/floor/read/l2';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { addEvidence, recordOwnerAction, writeDecision, type DecisionWrite, type OwnerAction, type WriteResult } from '@/lib/game-status/writes';
import { dropReports, keptReport } from '@/__tests__/helpers/keptReport';

const G = 'gtai';
const DIM = 'tech.performance';
const T0 = Date.parse('2026-12-28T12:00:00.000Z');
let db: Database.Database, minute: number;
/** Every write is a minute after the one before it. */
const opts = () => ({ db, now: new Date(T0 + minute++ * 60_000) });
const must = <T>(r: WriteResult<T>): T => { if (!r.ok) throw new Error(r.error); return r.data; };

const agent = (w: Omit<DecisionWrite, 'dimension'>) => must(writeDecision(G, { dimension: DIM, ...w }, opts()));
const owner = (a: OwnerAction) => must(recordOwnerAction(G, { dimension: DIM, ...a }, opts()));
const pass = (name: string, runRef?: string) => agent({ action: 'evidence', evidence: { name, passed: true, runRef } });
const snap = () => buildSnapshot(G, new Date(T0 + 86_400_000), { db })!;
const view = () => snap().dimensions[DIM];
const earlier = (name: string) => `The check "${name}" passed for an earlier answer.`;

beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  minute = 0;
  agent({ action: 'confirm', value: '30 fps on a phone' });
  expect(pass('30 fps run', keptReport(G)).state).toBe('evidenced');
});
afterEach(() => { db.close(); });
afterAll(dropReports);

it.each<[string, () => void]>([
  ['the agent changes it', () => { agent({ action: 'change', value: '60 fps on a phone' }); }],
  ['the owner answers anew', () => { owner({ kind: 'answer', value: '60 fps on a phone' }); }],
])('%s: a new pass that names no file does not lean on the old report', (_name, change) => {
  change();
  const r = pass('Played it');
  expect(r.state).toBe('confirmed');
  expect(r.notProven).toContain(earlier('30 fps run'));
  expect(view()).toMatchObject({ state: 'confirmed', unproven: ['The check "Played it" names no file.', earlier('30 fps run')] });
  expect(snap().readiness.proven).toBe(0);
  // A report of the present answer is enough; the old check does not have to be run again.
  expect(pass('60 fps run', keptReport(G))).toMatchObject({ state: 'evidenced' });
  expect(view().unproven).toBeUndefined();
});

it('a check recorded with addEvidence knows its answer too', () => {
  must(addEvidence(G, { dimension: DIM, name: 'Profile', passed: true, runRef: keptReport(G) }, opts()));
  agent({ action: 'change', value: '60 fps on a phone' });
  expect(must(addEvidence(G, { dimension: DIM, name: 'Played it', passed: true }, opts())).notProven).toContain(earlier('Profile'));
});

it('a locked answer the owner words anew says its check was for the earlier one, and the page marks it', () => {
  owner({ kind: 'move', value: 'locked' });
  expect(view().unproven).toBeUndefined();
  owner({ kind: 'answer', value: '60 fps on a phone' });
  expect(view()).toMatchObject({ state: 'locked', unproven: [earlier('30 fps run')] });
  const game: FloorGame = { id: G, def: { id: G, title: 'Game', engine: { kind: 'web', root: null } }, root: null, snapshot: snap(), db, now: new Date(T0), dataIds: [G] };
  expect(buildL2Page(game, 'dimension', DIM)?.item).toMatchObject({ checks: [{ name: '30 fps run', stale: true }] });
});

it('confirming the same words again, or coming back to them, keeps the proof', () => {
  agent({ action: 'confirm', value: '30 fps on a phone' });
  expect(pass('Played it').state).toBe('evidenced');
  agent({ action: 'change', value: '60 fps on a phone' });
  agent({ action: 'change', value: '30 fps on a phone' });
  expect(pass('Played it').state).toBe('evidenced');
});

it('a failing check of the earlier answer still counts until it passes', () => {
  agent({ action: 'evidence', evidence: { name: 'Heat', passed: false } });
  agent({ action: 'change', value: '60 fps on a phone' });
  expect(pass('60 fps run', keptReport(G)).notProven).toContain('The check "Heat" fails.');
});

it('a row from before the answer was kept counts as it did', () => {
  db.exec('UPDATE gs_evidence SET answer = NULL');
  agent({ action: 'change', value: '60 fps on a phone' });
  expect(pass('Played it').state).toBe('evidenced');
});
