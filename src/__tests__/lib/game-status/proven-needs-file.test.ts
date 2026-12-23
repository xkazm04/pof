/** "Proven" needs a file Poof can read. Everything else stays recorded and reads as reported, with its reason. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeAll, beforeEach, afterAll, expect, it } from 'vitest';
import { achievementsArea } from '@/lib/floor/read/l0/productionAreas';
import { floorGame } from '@/lib/floor/read/game';
import { buildDecisions } from '@/lib/floor/read/hall/decisions';
import { tracked, unchanged } from '@/lib/floor/read/deps';
import { setRecords } from '@/lib/game-status/records';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { addEvidence, writeDecision } from '@/lib/game-status/writes';

const G = 'gtai';
const DIM = 'look.art';
const NOW = new Date('2026-12-21T12:00:00.000Z');
let db: Database.Database, dir: string, report: string;
const places = () => ({ gameRoot: dir, pofDir: path.join(dir, 'pof') });
const opts = () => ({ db, now: NOW, places: places() });

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-test-proven-'));
  report = path.join(dir, 'report.json');
});
afterAll(() => { if (fs.existsSync(report)) fs.unlinkSync(report); });
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  fs.writeFileSync(report, '{}');
  expect(writeDecision(G, { dimension: DIM, action: 'confirm', value: 'Riso' }, opts()).ok).toBe(true);
});
afterEach(() => { db.close(); });

const prove = (runRef?: string, name = 'Style') => {
  const r = writeDecision(G, { dimension: DIM, action: 'evidence', evidence: { name, passed: true, runRef } }, opts());
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const snap = () => buildSnapshot(G, NOW, { db, places: places() })!;

/** The count as readiness, the area (room and tile) and the decision page read it. */
function counted() {
  const s = snap();
  const g = floorGame(G, { db, now: NOW, root: dir, snapshot: s });
  if (!g.ok) throw new Error('no game');
  const none = new Map<string, never>();
  const page = buildDecisions(g.data, { explorationsByDim: none, studioQuestionByDim: none, optionsByDim: none }).decisions.filter((d) => d.state === 'evidenced').length;
  const all = [s.readiness.proven, s.areas.reduce((n, a) => n + a.counts.evidenced, 0), page];
  expect(new Set(all).size).toBe(1);
  return all[0];
}

it('a readable report proves the decision, in every place that counts it', () => {
  expect(prove('report.json')).toMatchObject({ state: 'evidenced' });
  expect(counted()).toBe(1);
  expect(snap().dimensions[DIM].unproven).toBeUndefined();
});

it('a pass that names no file is recorded, reads as reported, and the answer says what is missing', () => {
  const r = prove('run #4');
  expect(r.state).toBe('confirmed');
  expect(r.notProven).toContain('The check "Style" names no file.');
  expect(r.notProven).toContain('runRef');
  expect(counted()).toBe(0);
  expect(snap().dimensions[DIM].unproven).toEqual(['The check "Style" names no file.']);
});

it('addEvidence says it too, and one check with a file is enough', () => {
  const r = addEvidence(G, { dimension: DIM, name: 'Feel', passed: true, runRef: 'gone.log' }, opts());
  expect(r.ok && r.data.notProven).toContain('The check "Feel": the file is not there: gone.log.');
  expect(prove('report.json')).toMatchObject({ state: 'evidenced' });
});

it('an old row counts again when its file comes back, and a cached page notices', () => {
  prove('report.json');
  fs.unlinkSync(report);
  const before = tracked(snap);
  expect(before.value.dimensions[DIM]).toMatchObject({ state: 'confirmed', unproven: ['The check "Style": the file is not there: report.json.'] });
  fs.writeFileSync(report, '{}');
  expect(unchanged(before.deps)).toBe(false);
  expect(counted()).toBe(1);
});

it('a failing check stored under an old id blocks the write answer as it blocks the page', () => {
  db.prepare("INSERT INTO gs_evidence (game_id, dimension, name, run_ref, checked, passed, at) VALUES (?, 'production.budget', 'Old', NULL, NULL, 0, ?)").run(G, NOW.toISOString());
  expect(writeDecision(G, { dimension: 'ship.budget', action: 'confirm', value: 'Small' }, opts()).ok).toBe(true);
  const r = writeDecision(G, { dimension: 'ship.budget', action: 'evidence', evidence: { name: 'New', passed: true, runRef: 'report.json' } }, opts());
  expect(r.ok && r.data.notProven).toContain('The check "Old" fails.');
});

it('a record part is proven only with a readable file, and the write says which is not', () => {
  const r = setRecords(G, { collection: 'items', label: 'Items', parts: ['Model', 'Icon'], records: [{ id: 'sword', name: 'Sword', parts: { Model: { state: 'done', proof: 'report.json' }, Icon: { state: 'done', proof: 'looks right' } } }] }, opts());
  expect(r.ok && r.data.notProven).toContain('"sword" icon: names no file');
  expect(r.ok && r.data.notProven).not.toContain('model:');
});

it('an achievement names no file, so none reads as proven', () => {
  const stages = { icon: 'done', conditions: 'done', implemented: 'done' } as const;
  const area = achievementsArea({ source: 'a.json', basis: { icon: 'a', conditions: 'b', implemented: 'c' }, items: [{ id: 'a', name: 'First', stages }] });
  expect(area?.metrics[0].breakdown).toMatchObject({ proven: 0, 'reported built': 1 });
  expect(area?.note).toBe('1 of 1 reported built; none names a file that shows it');
});
