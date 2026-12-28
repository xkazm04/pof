/**
 * The owner's own words: a note beside a conflict choice, a recheck, a review or a draft confirmation goes with the
 * answer to the agent; an ask without choices is answered in words; nothing typed is deleted unsent.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';
import { floorGame } from '@/lib/floor/read/game';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import { buildDocket } from '@/components/floor/hall/docket';
import { finalPlan, newDraft, unsentOf, type Draft } from '@/components/floor/hall/reply';
import type { HallWrite, StatusActionBody } from '@/lib/floor/hallWrites';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { listInbox, openProblem, recordOwnerAction, setMeta, TEXT_MAX, writeDecision } from '@/lib/game-status/writes';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const G = 'gtai';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { db.close(); });

function docket() {
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  return buildDocket({ ...floorFixture('rtai').hall, operations: buildOperations(g.data).operations }, null);
}
const entry = (id: string) => {
  const e = docket().byId.get(id);
  if (!e) throw new Error(`no entry ${id}`);
  return e;
};
const bodyOf = (w: HallWrite | null) => {
  if (w?.door !== 'status/actions') throw new Error('not a status write');
  return w.body;
};
/** Sends what the reply bar planned, as the route would, and reads what the agent gets. */
function send(body: StatusActionBody) {
  const r = recordOwnerAction(G, body, { db, now: NOW });
  if (!r.ok) throw new Error(r.error);
  const row = listInbox(G, 'pending', { db }).find((x) => x.id === r.data.inboxId)!;
  const line = db.prepare('SELECT what FROM gs_history WHERE id = ?').get(r.data.historyId) as { what: string };
  return { payload: JSON.parse(row.payload_json) as Record<string, unknown>, what: line.what };
}
const ask = (id: string, choices: { label: string; then: string }[]) => expect(openProblem(G, {
  id, kind: 'conflict', dimension: 'look.art', severity: 'attention', title: 'Which roof is it',
  action: { who: 'you', what: 'Say which', needsHuman: true, choices },
}, { db, now: NOW }).ok).toBe(true);
const failedCheck = () => {
  db.prepare("INSERT INTO gs_evidence (game_id, dimension, name, run_ref, checked, passed, at) VALUES (?, 'look.art', 'Style check', NULL, NULL, 0, ?)").run(G, NOW.toISOString());
  return docket().ops.find((e) => e.gate)!;
};

describe('a note goes with the answer', () => {
  it('beside a conflict choice', () => {
    ask('p-1', [{ label: 'Riso', then: 'riso stays' }, { label: 'Painterly', then: 'repaint' }]);
    const e = entry(`${G}:problem:p-1`);
    const plan = finalPlan(e, { ...newDraft(e), pick: e.choices[0].id, note: '  keep the grain  ' });
    expect(plan.says).toMatch(/Your note goes with it\.$/);
    const got = send(bodyOf(plan.write));
    expect(got.payload).toMatchObject({ choice: 'Riso', note: 'keep the grain' });
    expect(got.what).toBe('You chose "Riso" for: Which roof is it. Your note: keep the grain');
  });

  it.each([['recheck', 'recheck'], ['review', 'reviewed']])('beside a %s of a failed check', (pick, kind) => {
    const e = failedCheck();
    const plan = finalPlan(e, { ...newDraft(e), pick, note: 'after the patch' });
    expect(plan.says).toMatch(/Your note goes with it\.$/);
    expect(bodyOf(plan.write).kind).toBe(kind);
    const got = send(bodyOf(plan.write));
    expect(got.payload.note).toBe('after the patch');
    expect(got.what).toMatch(/Your note: after the patch$/);
  });

  it('beside a draft confirmation', () => {
    expect(writeDecision(G, { dimension: 'look.art', action: 'propose', proposal: 'Riso print' }, { db, now: NOW }).ok).toBe(true);
    const e = floorFixture('rtai');
    const rtai = buildDocket(e.hall, e.l0).decisions.find((x) => x.decision?.proposal && !x.exploration)!;
    const plan = finalPlan(rtai, { ...newDraft(rtai), note: 'but warmer' });
    expect(plan.says).toMatch(/Your note goes with it\.$/);
    expect(bodyOf(plan.write)).toMatchObject({ kind: 'move', note: 'but warmer' });
    const got = send({ kind: 'move', dimension: 'look.art', value: 'confirmed', draft: 'Riso print', note: 'but warmer' });
    expect(got.payload.note).toBe('but warmer');
    expect(got.what).toMatch(/^You moved .+ to confirmed\. Your note: but warmer$/);
  });
});

describe('an ask without choices', () => {
  it('takes the owner\'s words as the answer', () => {
    ask('p-2', []);
    const e = entry(`${G}:problem:p-2`);
    expect(e.waiting).toBe(true);
    expect(finalPlan(e, newDraft(e))).toMatchObject({ valid: false, label: 'Send answer', says: 'Write your answer first, or press 1 to let the agent decide.' });
    const plan = finalPlan(e, { ...newDraft(e), note: 'The old roof' });
    expect(bodyOf(plan.write)).toEqual({ kind: 'answer', problemId: 'p-2', value: 'The old roof' });
    const got = send(bodyOf(plan.write));
    expect(got.payload).toMatchObject({ value: 'The old roof', applied: 'Answered: The old roof' });
    expect(got.what).toBe('You answered "The old roof" for: Which roof is it');
    expect(entry(`${G}:problem:p-2`)).toMatchObject({ waiting: false, answered: 'Answered: The old roof' });
  });

  it('a problem with choices still needs one of them', () => {
    ask('p-3', [{ label: 'Riso', then: 'riso stays' }]);
    expect(recordOwnerAction(G, { kind: 'answer', problemId: 'p-3', value: 'Neither' }, { db, now: NOW })).toMatchObject({ ok: false, error: 'choice is required' });
  });

  it('refuses a note over the limit and stores nothing', () => {
    ask('p-4', []);
    const r = recordOwnerAction(G, { kind: 'answer', problemId: 'p-4', value: 'Yes', note: 'x'.repeat(TEXT_MAX + 1) }, { db, now: NOW });
    expect(r).toMatchObject({ ok: false, status: 400, error: `note is longer than ${TEXT_MAX} characters` });
    expect(listInbox(G, undefined, { db })).toEqual([]);
  });
});

it('keeps the words a write did not carry', () => {
  const q: Draft = { round: 0, pick: 'recheck', note: 'mine', mode: 'pick', marks: {}, notes: {}, hold: '', blind: false, link: false, speed: 1 };
  const recheck = (note?: string): HallWrite => ({ door: 'status/actions', body: { kind: 'recheck', gate: 'evidence-1', note }, says: '' });
  expect(unsentOf(q, recheck('mine'))).toBeUndefined();
  expect(unsentOf(q, recheck())).toMatchObject({ note: 'mine', pick: '' });
  expect(unsentOf({ ...q, note: '', notes: { v1: 'greener' } }, recheck())).toMatchObject({ notes: { v1: 'greener' } });
  expect(unsentOf(q, { door: 'studio/submit', body: { explorationId: 'x', verdicts: [], override: 'mine' }, says: '' })).toBeUndefined();
});
