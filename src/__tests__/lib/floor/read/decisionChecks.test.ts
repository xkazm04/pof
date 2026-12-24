/** A decision's failing check reaches the plan, and the plan counts the same checks the Hall still lists. */
import Database from 'better-sqlite3';
import { afterAll, afterEach, beforeEach, expect, it } from 'vitest';
import { parseStatusSnapshot } from '@pof-std/contracts';
import { firstAttention } from '@/components/floor/plan/attention';
import { failingChecks } from '@/components/floor/plan/broken';
import { summarize } from '@/components/floor/plan/summary';
import { floorGame } from '@/lib/floor/read/game';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import { buildL0 } from '@/lib/floor/read/l0';
import { FloorL0Schema } from '@/lib/floor/types';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { addEvidence, recordOwnerAction, writeDecision } from '@/lib/game-status/writes';
import { dropReports, keptReport } from '@/__tests__/helpers/keptReport';

const G = 'gtai';
const T0 = new Date('2026-12-21T12:00:00.000Z');
const at = (min: number) => ({ db, now: new Date(T0.getTime() + min * 60_000) });
let db: Database.Database;

beforeEach(() => { db = new Database(':memory:'); ensureStatusTables(db); });
afterEach(() => { db.close(); });
afterAll(dropReports);

const must = (r: { ok: boolean }) => expect(r).toMatchObject({ ok: true });
const decide = (dimension: string) => must(writeDecision(G, { dimension, action: 'confirm', value: 'yes' }, at(0)));
const check = (dimension: string, name: string, passed: boolean, min: number) =>
  must(addEvidence(G, { dimension, name, passed, runRef: passed ? keptReport(G) : undefined }, at(min)));
function read() {
  const snap = parseStatusSnapshot(buildSnapshot(G, at(99).now, { db }));
  if (!snap.ok) throw new Error(JSON.stringify(snap.issues));
  const game = floorGame(G, { db, now: at(99).now, root: null, snapshot: snap.value });
  if (!game.ok) throw new Error('no game');
  const l0 = FloorL0Schema.parse(buildL0(game.data));
  const held = buildOperations(game.data).operations.filter((o) => o.kind === 'failing-gate' && o.open);
  return { snap: snap.value, l0, sums: l0.areas.map((a) => summarize(a, l0.images)), held };
}
const inRoom = (sums: ReturnType<typeof read>['sums'], id: string) => {
  const s = sums.find((x) => x.id === id);
  if (!s) throw new Error(`no room ${id}`);
  return failingChecks(s);
};

it('names a room\u2019s failed checks, and counts what the Hall lists', () => {
  decide('systems.save'); decide('systems.ai');
  check('systems.save', 'Load after quit', false, 1);
  check('systems.save', 'Slot list', false, 2);
  check('systems.save', 'Slot list', true, 3);
  check('systems.ai', 'Chase', false, 4);
  const r = read();
  expect(r.snap.dimensions['systems.save'].failing).toEqual(['Load after quit']);
  expect(inRoom(r.sums, 'saving')).toEqual({ names: ['Load after quit'], count: 1 });
  expect(inRoom(r.sums, 'ai-difficulty')).toEqual({ names: ['Chase'], count: 1 });
  expect(r.held.map((o) => o.title).sort()).toEqual(['Chase', 'Load after quit']);
  expect(firstAttention(r.sums, [])).toMatchObject({ kind: 'fails' });
});

it('drops a check the owner marked reviewed, as the Hall does; the decision still says it fails', () => {
  decide('systems.save');
  check('systems.save', 'Load after quit', false, 1);
  const gate = read().held[0].id.split(':gate:')[1];
  must(recordOwnerAction(G, { kind: 'reviewed', gate }, at(2)));
  const r = read();
  expect(r.held).toEqual([]);
  expect(inRoom(r.sums, 'saving').count).toBe(0);
  expect(r.snap.dimensions['systems.save'].failing).toEqual(['Load after quit']);
});

it('has none for a decision that is not needed, and caps the names but not the count', () => {
  decide('systems.save'); decide('systems.ai');
  check('systems.ai', 'Chase', false, 1);
  must(writeDecision(G, { dimension: 'systems.ai', action: 'na', reason: 'no enemies' }, at(2)));
  for (let i = 0; i < 11; i++) check('systems.save', `Check ${i}`, false, 3 + i);
  const r = read();
  expect(r.snap.dimensions['systems.ai'].failing).toBeUndefined();
  expect(inRoom(r.sums, 'saving')).toMatchObject({ count: 11 });
  expect(inRoom(r.sums, 'saving').names).toHaveLength(8);
  expect(r.held).toHaveLength(11);
});
