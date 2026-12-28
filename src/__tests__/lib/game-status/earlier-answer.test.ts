/** A check proves the answer it was recorded on. When the answer changes, its pass does not prove the new one. */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { floorGame } from '@/lib/floor/read/game';
import { dimensionFamily } from '@/lib/floor/read/l2/dimension';
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { addEvidence, recordOwnerAction, writeDecision, type DecisionWrite, type OwnerAction } from '@/lib/game-status/writes';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'gtai';
const DIM = 'look.art';
const EARLIER = 'The check "Palette" passed for an earlier answer.';
let db: Database.Database, dir: string, tick: number;
const opts = () => ({ db, now: new Date(Date.UTC(2026, 11, 21, 12, 0, ++tick)), places: { gameRoot: dir, pofDir: path.join(dir, 'pof') } });
function ok<T>(r: { ok: true; data: T } | { ok: false; error: string }): T { if (!r.ok) throw new Error(r.error); return r.data; }
const decide = (w: Omit<DecisionWrite, 'dimension'>) => ok(writeDecision(G, { dimension: DIM, ...w }, opts()));
const click = (a: OwnerAction) => ok(recordOwnerAction(G, a, opts()));
const pass = (name: string, runRef?: string) => decide({ action: 'evidence', evidence: { name, passed: true, runRef } });
const now = () => { const o = opts(); return buildSnapshot(G, o.now, o)!; };
const seen = () => now().dimensions[DIM];

beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  tick = 0;
  dir = makeTempDir('pof-test-earlier-');
  fs.writeFileSync(path.join(dir, 'report.json'), '{}');
  decide({ action: 'confirm', value: 'Riso print' });
  expect(pass('Palette', 'report.json').state).toBe('evidenced');
});
afterEach(() => { db.close(); });

it('a word about the new answer is not proven by the report on the old one', () => {
  decide({ action: 'change', value: 'Oil paint' });
  const r = pass('Looks right');
  expect(r).toMatchObject({ state: 'confirmed', notProven: expect.stringContaining('The check "Looks right" names no file.') });
  expect(r.notProven).toContain(EARLIER);
  expect(seen()).toMatchObject({ state: 'confirmed', answer: 'Oil paint', unproven: ['The check "Looks right" names no file.', EARLIER] });
  expect(now().readiness.proven).toBe(0);
});

it('running the check again on the new answer proves it, and so does another check with a file', () => {
  decide({ action: 'change', value: 'Oil paint' });
  expect(pass('Palette', 'report.json').state).toBe('evidenced');
  decide({ action: 'change', value: 'Woodcut' });
  expect(pass('Grain', 'report.json').state).toBe('evidenced');
  expect(seen().unproven).toBeUndefined();
});

it('the owner locks a proven answer and it stays proven; another answer in the lock does not inherit it', () => {
  click({ kind: 'move', dimension: DIM, value: 'locked' });
  expect(seen()).toMatchObject({ state: 'locked' });
  expect(seen().unproven).toBeUndefined();
  click({ kind: 'answer', dimension: DIM, value: 'Oil paint' });
  expect(seen()).toMatchObject({ state: 'locked', answer: 'Oil paint', unproven: [EARLIER] });
});

it('the decision page marks the old check after the owner answered anew', () => {
  const checks = () => {
    const g = floorGame(G, { db, now: opts().now, root: dir, snapshot: now() });
    if (!g.ok) throw new Error('no game');
    return (dimensionFamily.page({ game: g.data } as never, 'dimension', DIM)!.item as unknown as DimensionItem).checks;
  };
  expect(checks()).toMatchObject([{ name: 'Palette', passed: true }]);
  expect(checks()[0].stale).toBeUndefined();
  click({ kind: 'answer', dimension: DIM, value: 'Oil paint' });
  expect(checks()).toMatchObject([{ name: 'Palette', stale: true }]);
});

it('a check recorded before there was an answer, and a row from before this was stored, still count', () => {
  decide({ action: 'reopen' });
  ok(addEvidence(G, { dimension: DIM, name: 'Contrast', passed: true, runRef: 'report.json' }, opts()));
  decide({ action: 'confirm', value: 'Oil paint' });
  expect(pass('Looks right').state).toBe('evidenced');
  db.prepare("UPDATE gs_evidence SET answer = NULL WHERE name = 'Palette'").run();
  db.prepare("DELETE FROM gs_evidence WHERE name = 'Contrast'").run();
  expect(seen().state).toBe('evidenced');
});

it.each<[string, () => void]>([
  ['asked again', () => { decide({ action: 'ask' }); }],
  ['blocked', () => { decide({ action: 'block', reason: 'Waits for the artist' }); }],
])('a check recorded while the decision is %s is about the answer it still has, not about the next one', (_name, before) => {
  before();
  ok(addEvidence(G, { dimension: DIM, name: 'Palette', passed: true, runRef: 'report.json' }, opts()));
  decide({ action: 'confirm', value: 'Oil paint' });
  expect(pass('Looks right')).toMatchObject({ state: 'confirmed', notProven: expect.stringContaining(EARLIER) });
});

it('a changed answer does not shake off a check that fails', () => {
  decide({ action: 'evidence', evidence: { name: 'Palette', passed: false, runRef: 'report.json' } });
  decide({ action: 'change', value: 'Oil paint' });
  expect(pass('Grain', 'report.json')).toMatchObject({ state: 'confirmed', notProven: expect.stringContaining('The check "Palette" fails.') });
});
