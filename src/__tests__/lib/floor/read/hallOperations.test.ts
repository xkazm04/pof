/**
 * The Hall's operations keep the words of the stores they read: paused work is still open, a thought that stopped and
 * waits for the owner is the owner's move, and an item nothing can close is not left open.
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { WorkStateSchema } from '@pof-std/contracts';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { MERGE_WAIT_REASON } from '@/lib/dispatch/apply';
import { floorGame } from '@/lib/floor/read/game';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import type { HallOperation } from '@/lib/floor/types';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { logWork } from '@/lib/game-status/productionWrites';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { ackInbox, INBOX_TTL_MS, openProblem, recordOwnerAction, setMeta, writeDecision } from '@/lib/game-status/writes';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const AT = NOW.toISOString();
const G = 'gtai';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { db.close(); });

function operations(gameId = G): HallOperation[] {
  const g = floorGame(gameId, { db, now: NOW, root: null, snapshot: buildSnapshot(gameId, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  return buildOperations(g.data).operations;
}
const thought = (id: string, state: string, reason: string | null) => db.prepare(`INSERT INTO gs_thoughts
  (game_id, id, kind, text, title, room, state, part_index, reason, branch, work_run_id, fitting, recipe_json, session_id, worktree, turns, created_at, updated_at, ended_at)
  VALUES (?, ?, 'mission', 'text', 'A rooftop chase', 'quests', ?, 0, ?, NULL, '', 0, NULL, NULL, NULL, 0, ?, ?, NULL)`).run(G, id, state, reason, AT, AT);

it('work that is not finished is open, whatever word the store has for it', () => {
  for (const state of WorkStateSchema.options) expect(logWork(G, { title: `Run ${state}`, state, by: 'agent' }, { db, now: NOW }).ok).toBe(true);
  const open = operations().filter((o) => o.kind === 'work-run' && o.open).map((o) => o.status).sort();
  expect(open).toEqual(['paused', 'planned', 'running']);
});

it('a thought that stopped and waits for the owner is the owner\'s move, with its reason', () => {
  thought('t-00000001', 'stuck', 'Which roof is it?');
  thought('t-00000002', 'interrupted', null);
  thought('t-00000003', 'running', null);
  const by = new Map(operations().filter((o) => o.kind === 'thought-recipe').map((o) => [o.status, o]));
  expect(by.get('stuck')?.needs).toBe('review');
  expect((by.get('stuck') as Record<string, unknown>).waitingOn).toBe('It is stuck and needs you: Which roof is it?');
  expect(by.get('interrupted')?.needs).toBe('review');
  expect((by.get('interrupted') as Record<string, unknown>).waitingOn).toBe('It was interrupted and waits to be resumed.');
  expect(by.get('running')?.needs).toBe('none');
});

it('a thought that waits for another merge says so and asks nothing of the owner', () => {
  thought('t-00000004', 'applying', MERGE_WAIT_REASON);
  thought('t-00000005', 'applying', null);
  const [waits, merges] = ['t-00000004', 't-00000005'].map((id) => operations().find((o) => o.id === `${G}:thought:${id}`) as HallOperation & { waitingOn?: string });
  expect([waits.needs, waits.waitingOn]).toEqual(['none', 'It waits for another change to be merged first.']);
  expect([merges.needs, merges.waitingOn]).toEqual(['none', undefined]);
});

it('a failed check carries the file it names, only when that file can be opened', () => {
  const root = makeTempDir('pof-test-hall-report-');
  fs.writeFileSync(path.join(root, 'report.txt'), 'failed: the lamp is off');
  for (const [name, ref] of [['lamp', 'report.txt'], ['door', 'gone.txt'], ['key', null]] as const) {
    db.prepare("INSERT INTO gs_evidence (game_id, dimension, name, run_ref, checked, passed, at) VALUES (?, 'look.art', ?, ?, NULL, 0, ?)").run(G, name, ref, AT);
  }
  const g = floorGame(G, { db, now: NOW, root, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  const report = new Map(buildOperations(g.data).operations.filter((o) => o.kind === 'failing-gate').map((o) => [o.title, (o as { report?: unknown }).report]));
  expect(report.get('lamp')).toMatchObject({ path: 'report.txt', kind: 'text' });
  expect([report.get('door'), report.get('key')]).toEqual([undefined, undefined]);
});

it('a failed check stops waiting for review once its decision is marked not needed', () => {
  db.prepare("INSERT INTO gs_evidence (game_id, dimension, name, run_ref, checked, passed, at) VALUES (?, 'look.art', 'Style check', NULL, NULL, 0, ?)").run(G, AT);
  const gate = () => operations().find((o) => o.kind === 'failing-gate');
  expect(gate()).toMatchObject({ open: true, needs: 'review', status: 'failing' });
  expect(writeDecision(G, { dimension: 'look.art', action: 'na', reason: 'A text game', by: 'you' }, { db, now: NOW }).ok).toBe(true);
  expect(gate()).toMatchObject({ open: false, needs: 'none', status: 'not needed' });
});

it('a click a later click replaced says so, without claiming both said the same', () => {
  expect(openProblem(G, {
    id: 'p-1', kind: 'conflict', dimension: 'look.art', severity: 'attention', title: 'Two answers disagree',
    action: { who: 'you', what: 'Pick one', needsHuman: true, choices: [{ label: 'Riso', then: 'riso stays' }, { label: 'Painterly', then: 'repaint' }] },
  }, { db, now: NOW }).ok).toBe(true);
  for (const choice of ['Riso', 'Painterly']) expect(recordOwnerAction(G, { kind: 'answer', problemId: 'p-1', choice }, { db, now: NOW }).ok).toBe(true);
  const [first] = operations().filter((o) => o.kind === 'inbox' && !o.open) as (HallOperation & { note?: string })[];
  expect(first.note).toBe('replaced by your later answer; nothing to do');
});

it('a click that ran out says that it was not applied and what to do', () => {
  const before = new Date(NOW.getTime() - INBOX_TTL_MS - 1000);
  expect(recordOwnerAction(G, { kind: 'decide-for-me', dimension: 'look.art' }, { db, now: before }).ok).toBe(true);
  const click = operations().find((o) => o.kind === 'inbox') as HallOperation & { note?: string };
  expect(click).toMatchObject({ status: 'expired', open: false });
  expect(click.note).toBe('No agent read it within 7 days, so it was not applied. Answer again if you still want it.');
});

const fail = (name: string, at: string) => db.prepare("INSERT INTO gs_evidence (game_id, dimension, name, run_ref, checked, passed, at) VALUES (?, 'look.art', ?, NULL, NULL, 0, ?)").run(G, name, at);
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
const openGate = () => operations().filter((o) => o.kind === 'failing-gate' && o.open);

it('a stored click that can not be read does not refuse the next recheck', () => {
  fail('Style check', AT);
  const gate = String(openGate()[0].id.split(':').at(-1));
  const old = recordOwnerAction(G, { kind: 'reviewed', gate }, { db, now: later(1) });
  if (!old.ok) throw new Error(old.error);
  db.prepare('UPDATE gs_inbox SET payload_json = ? WHERE id = ?').run('{"gate": ', old.data.inboxId);
  expect(recordOwnerAction(G, { kind: 'recheck', gate }, { db, now: later(2) })).toMatchObject({ ok: true });
});

it('a recheck is stored for the agent and shown as asked; it comes back to the owner when the agent settles it', () => {
  fail('Style check', AT);
  const gate = String(openGate()[0].id.split(':').at(-1));
  const r = recordOwnerAction(G, { kind: 'recheck', gate }, { db, now: later(1) });
  if (!r.ok) throw new Error(r.error);
  expect(openGate()).toMatchObject([{ needs: 'none', lane: 'agent', status: 'recheck requested', ownerAnswer: 'Recheck requested' }]);
  const click = operations().find((o) => o.kind === 'inbox');
  expect(click).toMatchObject({ subKind: 'recheck', open: true, title: 'Asked for a recheck: Style check', links: { gate: `gtai:gate:${gate}` } });
  // An answer on the same decision is another matter: it does not replace the recheck.
  expect(recordOwnerAction(G, { kind: 'answer', dimension: 'look.art', value: 'Riso' }, { db, now: later(2) })).toMatchObject({ ok: true, data: expect.not.objectContaining({ supersededId: expect.anything() }) });
  expect(ackInbox(G, { id: r.data.inboxId, state: 'applied', note: 'still fails' }, { db, now: later(3) }).ok).toBe(true);
  expect(openGate()).toMatchObject([{ needs: 'review', status: 'failing' }]);
});

it('a review closes the failed check with the result on record, until a newer failure', () => {
  fail('Style check', AT);
  const gate = String(openGate()[0].id.split(':').at(-1));
  const first = recordOwnerAction(G, { kind: 'recheck', gate }, { db, now: later(1) });
  const r = recordOwnerAction(G, { kind: 'reviewed', gate }, { db, now: later(2) });
  expect(r).toMatchObject({ ok: true, data: { supersededId: first.ok && first.data.inboxId } });
  expect(openGate()).toEqual([]);
  expect(operations().find((o) => o.kind === 'failing-gate')).toMatchObject({ status: 'reviewed', ownerAnswer: 'Marked reviewed' });
  expect(db.prepare('SELECT passed FROM gs_evidence').all()).toEqual([{ passed: 0 }]);
  fail('Style check', later(5).toISOString());
  expect(openGate()).toMatchObject([{ needs: 'review', status: 'failing' }]);
  // The old result is no longer the newest: an answer to it is refused, not stored.
  expect(recordOwnerAction(G, { kind: 'reviewed', gate }, { db, now: later(6) })).toMatchObject({ ok: false, status: 409 });
});

it('a judge review is answered for the failure that was read, also when the game has no status', () => {
  db.exec(`CREATE TABLE judge_verdicts (catalog_id TEXT, entity_id TEXT, step TEXT, judge TEXT, verdict TEXT, score INTEGER, findings TEXT, model TEXT, judged_at TEXT)`);
  const put = db.prepare("INSERT INTO judge_verdicts VALUES ('zone-map', 'e', 'Plan', 'j', 'fail', 20, 'weak', 'm', ?)");
  put.run('2026-12-21 11:00:00');
  const judge = () => operations('pof').find((o) => o.kind === 'failing-gate');
  expect(recordOwnerAction('pof', { kind: 'reviewed', gate: 'judge-zone-map', seen: '2026-12-20 11:00:00' }, { db, now: NOW })).toMatchObject({ ok: false, status: 409 });
  expect(recordOwnerAction('pof', { kind: 'reviewed', gate: 'judge-zone-map', seen: judge()?.at }, { db, now: NOW }).ok).toBe(true);
  expect(judge()).toMatchObject({ open: false, status: 'reviewed' });
  expect(db.prepare("SELECT count(*) AS n FROM gs_meta WHERE game_id = 'pof'").get()).toEqual({ n: 0 });
  put.run('2026-12-21 13:00:00');
  expect(judge()).toMatchObject({ open: true, needs: 'review' });
  expect(recordOwnerAction(G, { kind: 'recheck', gate: 'judge-zone-map' }, { db, now: NOW })).toMatchObject({ ok: false, status: 404 });
});

it('a step two judges reviewed in the same second is one step, and a failure among them counts', () => {
  db.exec(`CREATE TABLE judge_verdicts (catalog_id TEXT, entity_id TEXT, step TEXT, judge TEXT, verdict TEXT, score INTEGER, findings TEXT, model TEXT, judged_at TEXT)`);
  const put = db.prepare("INSERT INTO judge_verdicts VALUES ('zone-map', 'e', ?, ?, ?, ?, 'weak', 'm', ?)");
  put.run('Plan', 'content', 'pass', 80, AT);
  put.run('Plan', 'visual', 'fail', 20, AT);
  put.run('Build', 'content', 'fail', 10, '2026-12-01T00:00:00.000Z');
  put.run('Build', 'content', 'pass', 90, AT);
  expect(operations('pof').map((o) => o.title)).toEqual(['Zones: 1 of 2 judged steps fail the gate']);
});

it('a judge review is titled with the name the plan gives the room', () => {
  db.exec(`CREATE TABLE judge_verdicts (catalog_id TEXT, entity_id TEXT, step TEXT, judge TEXT, verdict TEXT, score INTEGER, findings TEXT, model TEXT, judged_at TEXT)`);
  const put = db.prepare("INSERT INTO judge_verdicts VALUES (?, 'e', 's', 'j', 'fail', 20, 'weak', 'm', ?)");
  put.run('zone-map', AT);
  put.run('progression-curves', AT);
  expect(operations('pof').map((o) => o.title)).toEqual(['Progression curves: 1 of 1 judged steps fail the gate', 'Zones: 1 of 1 judged steps fail the gate']);
});
