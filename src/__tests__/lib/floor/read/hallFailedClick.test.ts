/**
 * A click the agent could not apply is asked for until the owner dealt with it: a later click on the same target, or
 * a dismissal through the page's door. The agent's reason stays on record either way.
 */
import { NextRequest } from 'next/server';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { POST as actionsPOST } from '@/app/api/games/[gameId]/status/actions/route';
import { floorFixture } from '@/lib/floor/fixtures';
import { floorGame } from '@/lib/floor/read/game';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import { buildDocket } from '@/components/floor/hall/docket';
import { finalPlan, newDraft } from '@/components/floor/hall/reply';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { ackInbox, listInbox, openProblem, recordOwnerAction, setMeta, type OwnerAction } from '@/lib/game-status/writes';
import type { HallOperation } from '@/lib/floor/types';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
const G = 'gtai';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { db.close(); });

function operations(): HallOperation[] {
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  return buildOperations(g.data).operations;
}
type Click = HallOperation & { note?: string; settledNote?: string };
const click = (id: string) => operations().find((o) => o.id === `${G}:inbox:${id}`) as Click;
const act = (input: OwnerAction, min: number) => {
  const r = recordOwnerAction(G, input, { db, now: later(min) });
  if (!r.ok) throw new Error(r.error);
  return r.data.inboxId;
};
/** An owner click the agent reported it could not apply. */
function failed(input: OwnerAction, min = 1): string {
  const id = act(input, min);
  expect(ackInbox(G, { id, state: 'failed', note: 'The file is locked' }, { db, now: later(min + 1) }).ok).toBe(true);
  return id;
}
const conflict = () => expect(openProblem(G, {
  id: 'p-1', kind: 'conflict', dimension: 'look.art', severity: 'attention', title: 'Two answers disagree',
  action: { who: 'you', what: 'Pick one', needsHuman: true, choices: [{ label: 'Riso', then: 'riso stays' }, { label: 'Painterly', then: 'repaint' }] },
}, { db, now: NOW }).ok).toBe(true);

it('stays open with the reason until the same decision is answered again', () => {
  const id = failed({ kind: 'answer', dimension: 'look.art', value: 'Riso' });
  expect(click(id)).toMatchObject({ open: true, needs: 'acknowledge', settledNote: 'The file is locked' });
  act({ kind: 'answer', dimension: 'look.ui', value: 'Flat' }, 3);
  expect(click(id)).toMatchObject({ open: true });
  act({ kind: 'answer', dimension: 'look.art', value: 'Painterly' }, 4);
  expect(click(id)).toMatchObject({ open: false, needs: 'none', status: 'failed', settledNote: 'The file is locked', note: 'you answered again after this; nothing to do' });
});

it('a problem is answered again by the problem, not by its decision', () => {
  conflict();
  const id = failed({ kind: 'answer', problemId: 'p-1', choice: 'Riso' });
  act({ kind: 'answer', dimension: 'look.art', value: 'Riso' }, 3);
  expect(click(id)).toMatchObject({ open: true });
  act({ kind: 'answer', problemId: 'p-1', choice: 'Painterly' }, 4);
  expect(click(id)).toMatchObject({ open: false, needs: 'none', settledNote: 'The file is locked' });
});

it('a check is answered again by the same check', () => {
  db.prepare("INSERT INTO gs_evidence (game_id, dimension, name, run_ref, checked, passed, at) VALUES (?, 'look.art', 'Style check', NULL, NULL, 0, ?)").run(G, NOW.toISOString());
  const gate = String(operations().find((o) => o.kind === 'failing-gate')?.id.split(':').at(-1));
  const id = failed({ kind: 'recheck', gate });
  act({ kind: 'answer', dimension: 'look.art', value: 'Riso' }, 3);
  expect(click(id)).toMatchObject({ open: true });
  act({ kind: 'reviewed', gate }, 4);
  expect(click(id)).toMatchObject({ open: false, needs: 'none' });
});

it('dismiss takes it off the list, keeps the reason, tells the agent nothing, and is harmless twice', () => {
  const id = failed({ kind: 'answer', dimension: 'look.art', value: 'Riso' });
  const rows = listInbox(G, undefined, { db }).length;
  const first = recordOwnerAction(G, { kind: 'dismiss', inboxId: id }, { db, now: later(5) });
  expect(first).toMatchObject({ ok: true, data: { inboxId: id } });
  expect(click(id)).toMatchObject({ open: false, needs: 'none', settledNote: 'The file is locked', note: 'you dismissed this; nothing to do' });
  expect(listInbox(G, undefined, { db })).toHaveLength(rows);
  expect(listInbox(G, 'pending', { db })).toEqual([]);
  const lines = () => (db.prepare("SELECT what FROM gs_history WHERE kind = 'owner-action' AND what LIKE 'You dismissed%'").all());
  expect(lines()).toEqual([{ what: 'You dismissed your answer click that could not be applied: The file is locked' }]);
  expect(recordOwnerAction(G, { kind: 'dismiss', inboxId: id }, { db, now: later(6) })).toMatchObject({ ok: true });
  expect(lines()).toHaveLength(1);
});

it('refuses, in words, a click of another game, one that did not fail, and a replaced one', () => {
  const id = failed({ kind: 'answer', dimension: 'look.art', value: 'Riso' });
  expect(recordOwnerAction('rtai', { kind: 'dismiss', inboxId: id }, { db, now: later(5) })).toMatchObject({ ok: false, status: 404 });
  const pending = act({ kind: 'answer', dimension: 'look.ui', value: 'Flat' }, 6);
  expect(recordOwnerAction(G, { kind: 'dismiss', inboxId: pending }, { db, now: later(7) }))
    .toMatchObject({ ok: false, status: 409, error: 'only a click the agent could not apply can be dismissed; this one is pending' });
  act({ kind: 'answer', dimension: 'look.ui', value: 'Painted' }, 8);
  expect(recordOwnerAction(G, { kind: 'dismiss', inboxId: pending }, { db, now: later(9) })).toMatchObject({ ok: false, status: 409 });
  expect(recordOwnerAction(G, { kind: 'dismiss' }, { db, now: later(9) })).toMatchObject({ ok: false, status: 400 });
});

it('an agent without the page token gets 403', async () => {
  const req = new NextRequest('http://localhost/api/games/gtai/status/actions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'dismiss', inboxId: 'x' }),
  });
  expect((await actionsPOST(req, { params: Promise.resolve({ gameId: G }) })).status).toBe(403);
});

it('the reply bar offers it as one action', () => {
  const hall = floorFixture('rtai').hall;
  const op: HallOperation = { id: 'rtai:inbox:ib-7', kind: 'inbox', title: 'Answered: Riso', needs: 'acknowledge', open: true, status: 'failed', at: NOW.toISOString(), src: ['db:gs_inbox'] };
  const e = buildDocket({ ...hall, operations: [op] }, null).byId.get(op.id);
  if (!e) throw new Error('no entry');
  expect(finalPlan(e, newDraft(e))).toMatchObject({ valid: true, label: 'Dismiss', write: { door: 'status/actions', body: { kind: 'dismiss', inboxId: 'ib-7' } } });
});
