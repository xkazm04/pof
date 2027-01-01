/**
 * "Proven" needs a file Poof can read, and the file proves only what it says. Everything else stays recorded and reads as
 * reported, with its reason. Until 2027-01-01 these tests expected a report holding `{}` to prove a decision; it is one of
 * the planted false proofs now, and the report that proves is a check file (`checkFile`).
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeAll, beforeEach, afterAll, expect, it } from 'vitest';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { achievementPages } from '@/lib/floor/read/l1/storyPages';
import { summarize } from '@/components/floor/plan/summary';
import { setProduction } from '@/lib/game-status/productionWrites';
import { floorGame } from '@/lib/floor/read/game';
import { buildDecisions } from '@/lib/floor/read/hall/decisions';
import { tracked, unchanged } from '@/lib/floor/read/deps';
import { getGameRecord, setRecords } from '@/lib/game-status/records';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { addEvidence, writeDecision } from '@/lib/game-status/writes';
import { checkFile, commitIn } from '@/__tests__/helpers/keptReport';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'gtai';
const DIM = 'look.art';
const NOW = new Date('2026-12-21T12:00:00.000Z');
/** `head` is the commit the game is at, `old` the one before it. */
let db: Database.Database, dir: string, report: string, old: string, head: string;
const places = () => ({ gameRoot: dir, pofDir: path.join(dir, 'pof') });
const opts = () => ({ db, now: NOW, places: places() });

beforeAll(() => {
  dir = makeTempDir('pof-test-proven-');
  report = path.join(dir, 'report.json');
  old = commitIn(dir);
  head = commitIn(dir);
});
afterAll(() => { if (fs.existsSync(report)) fs.unlinkSync(report); });
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  fs.writeFileSync(report, checkFile(G, head));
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

/** False proofs, each in a file that is there and readable. `work`: nothing in it says it is a check, so as the proof of a part it is work to look at. */
const PLANTED: { name: string; text: () => string; why: RegExp; work?: true }[] = [
  { name: 'an empty file', text: () => '', why: /report\.json is empty, so it shows nothing\.$/ },
  { name: 'a file of blank lines', text: () => ' \n\n', why: /is empty/ },
  { name: 'a long file of blank lines', text: () => '\n'.repeat(3000), why: /is empty/ },
  { name: 'an empty object', text: () => '{}', why: /is empty/ },
  { name: 'an empty list', text: () => '[ ]\n', why: /is empty/ },
  { name: 'a word that it passed', text: () => 'All 12 tests passed', why: /is not a check file Poof can read \(pof\.evidence\/1\): unparseable JSON/, work: true },
  { name: 'JSON of its own making', text: () => '{"passed":true}', why: /is not a check file Poof can read/, work: true },
  { name: 'a check file cut short', text: () => checkFile(G, head).slice(0, -5), why: /is not a check file Poof can read/ },
  { name: 'a failure too long to be read whole', text: () => checkFile(G, head, { status: 'fail', summary: 'x'.repeat(1024 * 1024) }), why: /is too large to be a check file\.$/ },
  { name: 'no commit', text: () => checkFile(G, head, { commit: undefined }), why: /is not a check file Poof can read.*commit/ },
  { name: 'another commit', text: () => checkFile(G, old), why: /ran on commit [0-9a-f]{7}, and the game was at [0-9a-f]{7} when it was recorded\.$/ },
  { name: 'a commit of nobody', text: () => checkFile(G, 'c'.repeat(40)), why: /ran on commit ccccccc, and the game was at/ },
  { name: 'another game', text: () => checkFile('someone-else', head), why: /gameId someone-else, expected gtai/ },
  { name: 'no counts', text: () => checkFile(G, head, { counts: undefined }), why: /does not say what it counted, so it shows no pass\.$/ },
  { name: 'nothing counted', text: () => checkFile(G, head, { counts: { passed: 0, failed: 0, skipped: 0 } }), why: /counted nothing, so it shows no pass\.$/ },
  { name: 'all of it skipped', text: () => checkFile(G, head, { counts: { passed: 0, failed: 0, skipped: 9 } }), why: /counted nothing/ },
  { name: 'a failure', text: () => checkFile(G, head, { status: 'fail' }), why: /says itself that the check failed\.$/ },
  { name: 'a pass that counts a failure', text: () => checkFile(G, head, { counts: { passed: 3, failed: 1, skipped: 0 } }), why: /says itself that the check failed/ },
];

it.each(PLANTED)('planted: $name proves no decision, and the answer and the page say why', ({ text, why }) => {
  fs.writeFileSync(report, text());
  const r = prove('report.json');
  expect(r.state).toBe('confirmed');
  expect(r.notProven).toContain('says in counts what it counted');
  expect(counted()).toBe(0);
  const unproven = snap().dimensions[DIM].unproven;
  expect(unproven).toHaveLength(1);
  expect(unproven![0]).toMatch(/^The check "Style": report\.json /);
  expect(unproven![0]).toMatch(why);
});

it.each(PLANTED.filter((p) => !p.work))('planted: $name proves no part of a record', ({ text }) => {
  fs.writeFileSync(report, text());
  const r = setRecords(G, { collection: 'items', label: 'Items', parts: ['Model'], records: [{ id: 'sword', name: 'Sword', parts: { Model: { state: 'done', proof: 'report.json' } } }] }, opts());
  expect(r.ok && r.data.notProven).toContain('"sword" model: report.json ');
});

it('a part may name any work as its proof, but not a page with nothing written on it', () => {
  const notProven = (text: string) => {
    fs.writeFileSync(path.join(dir, 'notes.md'), text);
    const r = setRecords(G, { collection: 'items', label: 'Items', parts: ['Model'], records: [{ id: 'sword', name: 'Sword', parts: { Model: { state: 'done', proof: 'notes.md' } } }] }, opts());
    if (!r.ok) throw new Error(r.error);
    return r.data.notProven;
  };
  for (const blank of ['', '\n', '\n'.repeat(3000)]) expect(notProven(blank)).toContain('"sword" model: notes.md is empty, so it shows nothing');
  expect(notProven('The sword, seen from three sides.')).toBeUndefined();
});

/** What the write says is missing when a part is reported done with this file as its proof. */
function partWith(file: string, content: string | Buffer): string | undefined {
  fs.writeFileSync(path.join(dir, file), content);
  const r = setRecords(G, { collection: 'items', label: 'Items', parts: ['Model'], records: [{ id: 'sword', name: 'Sword', parts: { Model: { state: 'done', proof: file } } }] }, opts());
  if (!r.ok) throw new Error(r.error);
  return r.data.notProven;
}

it.each([
  ['more than is read at first', 'notes.md', ' \n'.repeat(5000)],
  ['more than a check file may hold', 'notes.md', '\n'.repeat(1024 * 1024 + 1)],
  ['the same in a .json', 'long.json', '\n'.repeat(1024 * 1024 + 1)],
  ['UTF-16', 'wide.txt', Buffer.from(`\uFEFF${'\r\n'.repeat(5000)}`, 'utf16le')],
  ['an empty object behind blanks', 'notes.md', `${'\n'.repeat(5000)}{}`],
])('a blank file shows nothing, however long it is: %s', (_, file, content) => {
  expect(partWith(file, content)).toContain(`"sword" model: ${file} is empty, so it shows nothing`);
});

it.each(['report.txt', 'report.log', 'report.md'])('a check file by another name is held to what it says: %s', (file) => {
  const zero = checkFile(G, head, { counts: { passed: 0, failed: 0, skipped: 0 } });
  expect(partWith(file, zero)).toContain('counted nothing, so it shows no pass');
  expect(partWith(file, '\n'.repeat(5000) + zero)).toContain('counted nothing, so it shows no pass');
  expect(partWith(file, checkFile(G, old))).toContain('and the game was at');
  expect(partWith(file, checkFile(G, head).slice(0, -5))).toContain('is not a check file Poof can read');
  expect(partWith(file, checkFile(G, head, { status: 'fail', summary: 'x'.repeat(1024 * 1024) }))).toContain('is too large to be a check file');
});

it('a passing check file by another name keeps the commit it was reported at, as one named .json does', () => {
  expect(partWith('report.txt', checkFile(G, head))).toBeUndefined();
  expect(getGameRecord(db, G, 'items', 'sword')!.parts!.model.print?.commit).toBe(head);
});

it('other long work is not judged: a picture, a text that opens with blanks, a page that quotes a check file', () => {
  expect(partWith('sword.png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(9000)]))).toBeUndefined();
  expect(partWith('notes.md', `${'\n'.repeat(5000)}The sword, seen from three sides.`)).toBeUndefined();
  expect(partWith('notes.md', `The check wrote this:\n${checkFile(G, old)}\n`)).toBeUndefined();
});

it('a file that says its check failed stands against the decision, whatever else passed', () => {
  fs.writeFileSync(path.join(dir, 'feel.json'), checkFile(G, head, { status: 'fail' }));
  prove('feel.json', 'Feel');
  expect(prove('report.json')).toMatchObject({ state: 'confirmed', notProven: expect.stringContaining('The check "Feel": feel.json says itself that the check failed.') });
  expect(counted()).toBe(0);
});

it('a proof is of the commit it was recorded at: it stands when the game moves on, and the same file proves nothing new', () => {
  prove('report.json');
  const before = head;
  old = head;
  head = commitIn(dir);
  expect(counted()).toBe(1);
  expect(prove('report.json', 'Feel').state).toBe('evidenced');
  db.prepare("DELETE FROM gs_evidence WHERE name = 'Style'").run();
  expect(snap().dimensions[DIM]).toMatchObject({ state: 'confirmed', unproven: [`The check "Feel": report.json ran on commit ${before.slice(0, 7)}, and the game was at ${head.slice(0, 7)} when it was recorded.`] });
});

it('a row that kept no commit is held against the commit the game is at, and a cached page notices the next one', () => {
  prove('report.json');
  db.prepare('UPDATE gs_evidence SET file_commit = NULL').run();
  const first = tracked(snap);
  expect(first.value.dimensions[DIM].state).toBe('evidenced');
  old = head;
  head = commitIn(dir);
  expect(unchanged(first.deps)).toBe(false);
  expect(snap().dimensions[DIM]).toMatchObject({ state: 'confirmed', unproven: [expect.stringMatching(/ran on commit \w{7}, and the game is at \w{7}\.$/)] });
});

it('a check file in the older Godot form proves as the present one does', () => {
  fs.writeFileSync(report, checkFile(G, head, { schema: 'pof.godot-evidence/1', engine: undefined, godotVersion: '4.7.2' }));
  expect(prove('report.json').state).toBe('evidenced');
});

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
  fs.writeFileSync(report, checkFile(G, head));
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

it('an achievement is proven only when built and its proof names a readable file, everywhere it is drawn', () => {
  const stages = { icon: 'done', conditions: 'done', implemented: 'done' } as const;
  const part = (items: { id: string; proof?: string }[]) => ({ source: 'a.json', basis: { icon: 'a', conditions: 'b', implemented: 'c' }, items: items.map((x) => ({ ...x, name: x.id, stages })) });
  const write = (items: { id: string; proof?: string }[]) => {
    const r = setProduction(G, { achievements: part(items) }, opts());
    if (!r.ok) throw new Error(r.error);
    return r.data.notProven;
  };
  /** The tile, the plan's bars, the room's column and the record page. */
  const read = () => {
    const g = floorGame(G, { db, now: NOW, root: dir, snapshot: snap() });
    if (!g.ok) throw new Error('no game');
    const area = buildL0(g.data).areas.find((x) => x.id === 'achievements')!;
    const room = buildL1(g.data, 'achievements')!;
    const page = achievementPages(g.data, room)[0].item as { record: unknown };
    return { area, plan: summarize(area, {}), rows: room.rows, record: page.record };
  };

  expect(write([{ id: 'shown', proof: 'report.json' }, { id: 'said' }, { id: 'gone', proof: 'gone.log' }]))
    .toMatch(/2 of the achievements reported built are not proven: "said": names no file; "gone": the file is not there: gone\.log\./);
  const mixed = read();
  expect(mixed.area.state).toBe('partial');
  expect(mixed.area.metrics[0].breakdown).toEqual({ proven: 1, 'reported built': 2, 'wired, unproven': 0, 'not built': 0 });
  expect(mixed.area.note).toBe('1 of 3 proven; 2 reported built with no file Poof can read');
  expect(mixed.plan).toMatchObject({ sub: '1 of 3 proven \u00b7 2 reported done', progress: { done: 1, partial: 0, reported: 2, todo: 0 } });
  expect(mixed.rows.map((r) => r.coverage.implemented)).toEqual(['done', 'reported', 'reported']);
  expect(mixed.rows[1].detail?.implemented).toBe('Reported built. No proof is named.');
  expect(mixed.record).toMatchObject({ coverage: { implemented: 'done' }, detail: { implemented: 'Reported built. Shown by report.json.' } });

  expect(write([{ id: 'shown', proof: 'report.json' }])).toBeUndefined();
  const all = read();
  expect(all.area).toMatchObject({ state: 'measured', note: '1 of 1 proven' });
  expect(all.plan).toMatchObject({ sub: '1 of 1 proven', progress: { done: 1, partial: 0 } });
});
