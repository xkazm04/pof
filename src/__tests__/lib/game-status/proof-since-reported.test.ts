/** A record's part keeps what its proof was when it was reported done. A proof written again, or gone, no longer shows it. */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { tracked, unchanged } from '@/lib/floor/read/deps';
import { floorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Page } from '@/lib/floor/read/l2';
import type { PipelineItem } from '@/lib/floor/model/l2/pipeline';
import { getGameRecord, setRecords } from '@/lib/game-status/records';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { checkFile, commitIn } from '@/__tests__/helpers/keptReport';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'gtai';
const NOW = new Date('2026-12-21T12:00:00.000Z'), LATER = new Date('2026-12-22T12:00:00.000Z');
let db: Database.Database, dir: string, report: string;
const opts = (now = NOW) => ({ db, now, places: { gameRoot: dir, pofDir: path.join(dir, 'pof') } });

beforeAll(() => {
  dir = makeTempDir('pof-test-since-');
  report = path.join(dir, 'lamp.json');
});
afterAll(() => { if (fs.existsSync(report)) fs.unlinkSync(report); });
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  put('{"ok":1}', '2026-12-01');
});
afterEach(() => { db.close(); });

const put = (text: string, day: string) => { fs.writeFileSync(report, text); const at = new Date(`${day}T00:00:00.000Z`); fs.utimesSync(report, at, at); };
const say = (now = NOW, part: Record<string, unknown> = { state: 'done', proof: 'lamp.json' }, by = 'builder') => {
  const r = setRecords(G, { collection: 'lamps', label: 'Lamps', parts: ['Model'], records: [{ id: 'lamp', name: 'Lamp', parts: { Model: part } }], by }, opts(now));
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const stored = () => getGameRecord(db, G, 'lamps', 'lamp')!.parts!.model;

/** The part as the plan's tile, the room and the record's page read it: they must say one thing. */
function seen() {
  const g = floorGame(G, { db, now: LATER, root: dir, snapshot: null });
  if (!g.ok) throw new Error('no game');
  const row = buildL1(g.data, 'lamps')!.rows[0], page = buildL2Page(g.data, 'pipeline', 'lamps.lamp')!.item as unknown as PipelineItem;
  const tile = JSON.stringify(buildL0(g.data).areas.find((a) => a.id === 'lamps')!.metrics);
  expect(page.steps[0].state).toBe(row.coverage.model);
  return { state: row.coverage.model, page: page.state, reason: page.steps[0].reason, room: row.detail?.model, tile };
}

it('stays Done while the proof is what it was, a new date with the same content included', () => {
  say();
  expect(seen()).toMatchObject({ state: 'done', page: 'done', reason: 'Shown by lamp.json.' });
  put('{"ok":1}', '2026-12-05');
  expect(seen().state).toBe('done');
});

it('a proof written again after the report no longer shows it: the room, the page and the tile say so, with why', () => {
  say();
  const before = seen();
  put('{"ok":0}', '2026-12-22');
  const now = seen(), why = 'Not proven: lamp.json changed since it was reported: reported on 21 Dec 2026, file changed on 22 Dec 2026.';
  expect(now).toMatchObject({ state: 'reported', page: 'reported', reason: why });
  expect(now.room).toContain(why);
  expect(now.tile).not.toBe(before.tile);
  // Nothing stored moved, so the file as it was counts again.
  put('{"ok":1}', '2026-12-23');
  expect(seen()).toMatchObject({ state: 'done', tile: before.tile });
});

it('reported again it stands for the file as it is now, by whoever looked at it; said twice, nothing changes', () => {
  say();
  put('{"ok":2}', '2026-12-06');
  expect(say(LATER, undefined, 'reviewer')).toMatchObject({ updated: 1, unchanged: 0 });
  expect(stored()).toMatchObject({ by: 'reviewer', at: LATER.toISOString() });
  expect(seen().state).toBe('done');
  expect(say(LATER)).toMatchObject({ updated: 0, unchanged: 1 });
});

it('a new date alone is no new report', () => {
  say();
  put('{"ok":1}', '2026-12-07');
  expect(say(LATER, undefined, 'reviewer')).toMatchObject({ unchanged: 1 });
  expect(stored()).toMatchObject({ by: 'builder', at: NOW.toISOString() });
});

it('a kept page notices the change, and a proof that is gone is said once', () => {
  say();
  const first = tracked(seen);
  put('{"ok":3}', '2026-12-08');
  expect(unchanged(first.deps)).toBe(false);
  fs.unlinkSync(report);
  expect(seen()).toMatchObject({ state: 'reported', reason: 'Not proven: the file is not there: lamp.json.' });
});

it('a part from before prints were kept reads as it did; only a part reported done keeps one', () => {
  say();
  db.prepare("UPDATE gs_records SET body_json = json_remove(body_json, '$.parts.model.print')").run();
  expect(stored()).not.toHaveProperty('print');
  put('{"ok":4}', '2026-12-09');
  expect(seen().state).toBe('done');
  say(NOW, { state: 'partial', proof: 'lamp.json' });
  expect(stored()).not.toHaveProperty('print');
});

it('a check file keeps the commit it was reported at: it stands when the game moves on, and proves nothing of another commit', () => {
  const ran = commitIn(dir);
  put(checkFile(G, ran), '2026-12-10');
  say();
  expect(stored().print?.commit).toBe(ran);
  expect(seen().state).toBe('done');
  const next = commitIn(dir);
  expect(seen().state).toBe('done');
  put(checkFile(G, ran, { summary: 'Written again, and not run again' }), '2026-12-11');
  say(LATER);
  expect(seen()).toMatchObject({ state: 'reported', reason: `Not proven: lamp.json ran on commit ${ran.slice(0, 7)}, and the game was at ${next.slice(0, 7)} when it was recorded.` });
});

it('the writer can not send a print of its own', () => {
  const r = setRecords(G, { collection: 'lamps', label: 'Lamps', parts: ['Model'], records: [{ id: 'lamp', name: 'Lamp', parts: { Model: { state: 'done', proof: 'lamp.json', print: { size: 1 } } } }] }, opts());
  expect(r.ok).toBe(false);
});
