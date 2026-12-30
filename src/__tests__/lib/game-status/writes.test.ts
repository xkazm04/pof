import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import {
  INBOX_TTL_MS, SUPERSEDED_NOTE, ackInbox, addEvidence, expireInbox, fixProblem, importAssets, listInbox, openProblem,
  recordOwnerAction, setMeta, writeDecision,
} from '@/lib/game-status/writes';
import { dropReports, keptReport } from '@/__tests__/helpers/keptReport';
import { subscribeStatus } from '@/lib/game-status/events';

let n = 0;
/** A fresh game id per test: every table is keyed by game_id, so tests never see each other's rows. */
const freshGame = () => `gs-w-${process.pid}-${Date.now().toString(36)}-${++n}`;

const db = () => getStatusDb();
afterAll(dropReports);
const count = (table: string, gameId: string) => (db().prepare(`SELECT count(*) AS c FROM ${table} WHERE game_id = ?`).get(gameId) as { c: number }).c;
const decision = (gameId: string, dim: string) => db().prepare('SELECT * FROM gs_decisions WHERE game_id = ? AND dimension = ?').get(gameId, dim) as Record<string, string | null> | undefined;
const inbox = (id: string) => db().prepare('SELECT * FROM gs_inbox WHERE id = ?').get(id) as Record<string, string | null>;

const T0 = new Date('2026-12-17T10:00:00.000Z');
const at = (ms: number) => new Date(T0.getTime() + ms);

function onboard(gameId: string) {
  const r = setMeta(gameId, { pitch: 'A keeper trades memories with the sea.', engine: 'Godot' }, { now: T0 });
  expect(r.ok).toBe(true);
}

afterEach(() => { db().exec('DROP TRIGGER IF EXISTS temp.gs_test_fail_inbox'); });

describe('recordOwnerAction: one transaction', () => {
  it('commits the decision change, the history line and the inbox item together', () => {
    const g = freshGame();
    onboard(g);
    const events: string[] = [];
    const off = subscribeStatus(g, Number.MAX_SAFE_INTEGER, (e) => events.push(e.type));
    const r = recordOwnerAction(g, { kind: 'answer', dimension: 'vision.scope', value: 'A short game' }, { now: at(1000) });
    off();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(decision(g, 'vision.scope')).toMatchObject({ state: 'confirmed', answer: 'A short game', decided_by: 'you', source: 'ui' });
    const h = db().prepare('SELECT * FROM gs_history WHERE id = ?').get(r.data.historyId) as Record<string, string>;
    expect(h).toMatchObject({ game_id: g, who: 'you', kind: 'owner-action', dimension: 'vision.scope', to_val: 'A short game' });
    const item = inbox(r.data.inboxId);
    expect(item).toMatchObject({ game_id: g, kind: 'answer', dimension: 'vision.scope', state: 'pending' });
    expect(item.expires_at).toBe(at(1000 + INBOX_TTL_MS).toISOString());
    expect(JSON.parse(item.payload_json as string)).toMatchObject({ value: 'A short game', from: 'open', to: 'confirmed' });
    expect(events).toEqual(['status.changed']);
  });

  it('confirming a new draft on an answered decision records the draft, and only the one that was read', () => {
    const g = freshGame();
    onboard(g);
    const click = recordOwnerAction(g, { kind: 'answer', dimension: 'vision.scope', value: 'A short game' }, { now: at(1000) });
    expect(click.ok && ackInbox(g, { id: click.data.inboxId, state: 'applied' }, { now: at(1500) }).ok).toBe(true);
    writeDecision(g, { dimension: 'vision.scope', action: 'propose', proposal: 'Three acts' }, { now: at(2000) });
    expect(decision(g, 'vision.scope')).toMatchObject({ state: 'proposed', answer: 'A short game', proposal: 'Three acts' });
    writeDecision(g, { dimension: 'vision.scope', action: 'propose', proposal: 'Five acts' }, { now: at(3000) });
    expect(recordOwnerAction(g, { kind: 'move', dimension: 'vision.scope', value: 'confirmed', draft: 'Three acts' }, { now: at(4000) })).toMatchObject({ ok: false, status: 409 });
    expect(decision(g, 'vision.scope')).toMatchObject({ state: 'proposed', proposal: 'Five acts' });
    expect(recordOwnerAction(g, { kind: 'move', dimension: 'vision.scope', value: 'confirmed', draft: 'Five acts' }, { now: at(5000) }).ok).toBe(true);
    expect(decision(g, 'vision.scope')).toMatchObject({ state: 'confirmed', answer: 'Five acts', proposal: null });
  });

  it('confirming or accepting a drafted answer keeps the file it was drafted from', () => {
    const g = freshGame();
    onboard(g);
    writeDecision(g, { dimension: 'tech.engine', action: 'propose', proposal: 'Godot 4.7.2', source: 'versions.toml' }, { now: T0 });
    expect(recordOwnerAction(g, { kind: 'move', dimension: 'tech.engine', value: 'confirmed' }, { now: at(1000) }).ok).toBe(true);
    expect(decision(g, 'tech.engine')).toMatchObject({ state: 'confirmed', answer: 'Godot 4.7.2', source: 'versions.toml' });
    writeDecision(g, { dimension: 'look.art', action: 'propose', proposal: 'Inked Grime', source: 'pitch.md' }, { now: T0 });
    expect(recordOwnerAction(g, { kind: 'decide-for-me', dimension: 'look.art' }, { now: at(2000) }).ok).toBe(true);
    expect(decision(g, 'look.art')).toMatchObject({ state: 'confirmed', answer: 'Inked Grime', source: 'pitch.md' });
  });

  it('a forced failure inside the transaction leaves nothing behind', () => {
    const g = freshGame();
    onboard(g);
    writeDecision(g, { dimension: 'vision.scope', action: 'propose', proposal: 'A medium game' }, { now: T0 });
    const before = { dec: decision(g, 'vision.scope'), hist: count('gs_history', g), inbox: count('gs_inbox', g) };
    // The inbox insert is the LAST statement; a failure there must undo the decision change and the history line.
    db().exec(`CREATE TEMP TRIGGER gs_test_fail_inbox BEFORE INSERT ON gs_inbox BEGIN SELECT RAISE(ABORT, 'forced failure'); END;`);
    const r = recordOwnerAction(g, { kind: 'answer', dimension: 'vision.scope', value: 'A long game' }, { now: at(1000) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(500);
      expect(r.error).toMatch(/forced failure/);
    }
    expect(decision(g, 'vision.scope')).toEqual(before.dec);
    expect(count('gs_history', g)).toBe(before.hist);
    expect(count('gs_inbox', g)).toBe(before.inbox);
  });

  it('a newer click supersedes a pending one for the same decision: one winner', () => {
    const g = freshGame();
    onboard(g);
    const a = recordOwnerAction(g, { kind: 'answer', dimension: 'ship.price', value: 'Free' }, { now: at(1000) });
    const b = recordOwnerAction(g, { kind: 'answer', dimension: 'ship.price', value: 'Fixed price' }, { now: at(2000) });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(b.data.supersededId).toBe(a.data.inboxId);
    expect(inbox(a.data.inboxId)).toMatchObject({ state: 'failed', settled_note: SUPERSEDED_NOTE });
    expect(listInbox(g, 'pending').map((i) => i.id)).toEqual([b.data.inboxId]);
    expect(decision(g, 'ship.price')).toMatchObject({ answer: 'Fixed price' });
    // A click on another decision does not supersede it.
    const c = recordOwnerAction(g, { kind: 'move', dimension: 'ship.rating', value: 'na' }, { now: at(3000) });
    expect(c.ok && !('supersededId' in c.data)).toBe(true);
    expect(listInbox(g, 'pending')).toHaveLength(2);
  });

  it('refuses a game with no status, a malformed click, and a move on a problem', () => {
    const g = freshGame();
    const none = recordOwnerAction(g, { kind: 'answer', dimension: 'ship.price', value: 'Free' });
    expect(none).toMatchObject({ ok: false, status: 404 });
    onboard(g);
    expect(recordOwnerAction(g, { kind: 'answer', dimension: 'ship.price' })).toMatchObject({ ok: false, status: 400 });
    expect(recordOwnerAction(g, { kind: 'move', dimension: 'ship.price', value: 'evidenced' })).toMatchObject({ ok: false, status: 400 });
    expect(recordOwnerAction(g, { kind: 'answer', dimension: 'ship.price', problemId: 'x', value: 'Free' })).toMatchObject({ ok: false, status: 400 });
    openProblem(g, { id: 'p-fps', kind: 'fps', dimension: 'tech.performance', severity: 'attention', title: 'Linux runs at 42 fps' });
    expect(recordOwnerAction(g, { kind: 'move', problemId: 'p-fps', value: 'open' })).toMatchObject({ ok: false, status: 400 });
    expect(count('gs_inbox', g)).toBe(0);
  });

  it('a problem choice must be one of its offered choices', () => {
    const g = freshGame();
    onboard(g);
    openProblem(g, {
      id: 'p-lic', kind: 'unlicensed', dimension: 'rights.provenance', severity: 'blocked', title: '5 prop assets have no licence',
      action: { who: 'you', what: 'Choose how to fix it', needsHuman: true, choices: [{ label: 'Replace them', then: 'Claude Code regenerates them' }] },
    });
    expect(recordOwnerAction(g, { kind: 'answer', problemId: 'p-lic', choice: 'Ignore it' })).toMatchObject({ ok: false, status: 400 });
    const r = recordOwnerAction(g, { kind: 'answer', problemId: 'p-lic', choice: 'Replace them' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(inbox(r.data.inboxId)).toMatchObject({ problem_id: 'p-lic', dimension: null, kind: 'answer' });
  });
});

describe('ackInbox', () => {
  it('settles once; a second ack is refused with who settled it and changes nothing', () => {
    const g = freshGame();
    onboard(g);
    const r = recordOwnerAction(g, { kind: 'decide-for-me', dimension: 'vision.audience' }, { now: at(1000) });
    if (!r.ok) throw new Error(r.error);
    const first = ackInbox(g, { id: r.data.inboxId, state: 'applied', note: 'proposed an audience' }, { now: at(2000) });
    expect(first.ok).toBe(true);
    const settled = inbox(r.data.inboxId);
    const hist = count('gs_history', g);
    const second = ackInbox(g, { id: r.data.inboxId, state: 'failed', note: 'again' }, { now: at(3000) });
    expect(second).toMatchObject({ ok: false, status: 409 });
    if (!second.ok) expect(second.error).toMatch(/^already settled by the agent: applied at /);
    expect(inbox(r.data.inboxId)).toEqual(settled);
    expect(count('gs_history', g)).toBe(hist);
  });

  it('a superseded item reports the newer click as its settler', () => {
    const g = freshGame();
    onboard(g);
    const a = recordOwnerAction(g, { kind: 'answer', dimension: 'ship.price', value: 'Free' });
    recordOwnerAction(g, { kind: 'answer', dimension: 'ship.price', value: 'Fixed price' });
    if (!a.ok) throw new Error(a.error);
    const r = ackInbox(g, { id: a.data.inboxId, state: 'applied' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/^already settled by a newer click: failed/);
  });
});

describe('expireInbox is a write', () => {
  it('moves overdue pending items to expired, appends history, and an ack after that is refused', () => {
    const g = freshGame();
    onboard(g);
    const r = recordOwnerAction(g, { kind: 'answer', dimension: 'ship.price', value: 'Free' }, { now: at(0) });
    if (!r.ok) throw new Error(r.error);
    expect(expireInbox(at(INBOX_TTL_MS - 1), { gameId: g })).toMatchObject({ ok: true, data: { expired: [] } });
    const hist = count('gs_history', g);
    const e = expireInbox(at(INBOX_TTL_MS), { gameId: g });
    expect(e).toMatchObject({ ok: true, data: { expired: [r.data.inboxId] } });
    expect(inbox(r.data.inboxId)).toMatchObject({ state: 'expired', settled_at: at(INBOX_TTL_MS).toISOString() });
    expect(count('gs_history', g)).toBe(hist + 1);
    const ack = ackInbox(g, { id: r.data.inboxId, state: 'applied' }, { now: at(INBOX_TTL_MS + 1) });
    if (!ack.ok) expect(ack.error).toMatch(/^already settled by expiry/);
    expect(ack.ok).toBe(false);
  });

  it('an ack past the deadline expires the item first instead of reviving it', () => {
    const g = freshGame();
    onboard(g);
    const r = recordOwnerAction(g, { kind: 'answer', dimension: 'ship.price', value: 'Free' }, { now: at(0) });
    if (!r.ok) throw new Error(r.error);
    const ack = ackInbox(g, { id: r.data.inboxId, state: 'applied' }, { now: at(INBOX_TTL_MS + 5) });
    expect(ack).toMatchObject({ ok: false, status: 409 });
    expect(inbox(r.data.inboxId).state).toBe('expired');
  });
});

describe('history is append-only', () => {
  it('earlier lines are never rewritten by later writes, and the store refuses UPDATE and DELETE', () => {
    const g = freshGame();
    onboard(g);
    writeDecision(g, { dimension: 'look.art', action: 'propose', proposal: 'Hand-drawn' }, { now: at(1) });
    const before = db().prepare('SELECT * FROM gs_history WHERE game_id = ? ORDER BY id').all(g);
    writeDecision(g, { dimension: 'look.art', action: 'confirm' }, { now: at(2) });
    writeDecision(g, { dimension: 'look.art', action: 'change', value: 'Pixel art' }, { now: at(3) });
    const after = db().prepare('SELECT * FROM gs_history WHERE game_id = ? ORDER BY id').all(g);
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after).toHaveLength(before.length + 2);
    expect(() => db().prepare(`UPDATE gs_history SET what = 'x' WHERE game_id = ?`).run(g)).toThrow(/append-only/);
    expect(() => db().prepare('DELETE FROM gs_history WHERE game_id = ?').run(g)).toThrow(/append-only/);
  });

  it('no code under src/lib/game-status updates or deletes a history line', () => {
    const dir = path.resolve(__dirname, '..', '..', '..', 'lib', 'game-status');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/UPDATE\s+gs_history/i);
      expect(src, f).not.toMatch(/DELETE\s+FROM\s+gs_history/i);
    }
  });
});

describe('validation', () => {
  it('rejects an unknown dimension everywhere and writes nothing', () => {
    const g = freshGame();
    onboard(g);
    const hist = count('gs_history', g);
    expect(writeDecision(g, { dimension: 'play.ghost', action: 'propose', proposal: 'x' })).toMatchObject({ ok: false, status: 400 });
    expect(openProblem(g, { kind: 'fps', dimension: 'tech.ghost', severity: 'attention', title: 'x' })).toMatchObject({ ok: false, status: 400 });
    expect(addEvidence(g, { dimension: 'nope', name: 'x', passed: true })).toMatchObject({ ok: false, status: 400 });
    expect(recordOwnerAction(g, { kind: 'answer', dimension: 'vision.ghost', value: 'x' })).toMatchObject({ ok: false, status: 400 });
    expect(count('gs_history', g)).toBe(hist);
    expect(count('gs_decisions', g)).toBe(0);
  });

  it('a refusal names the fix: the id meant, and where the check\'s fields go', () => {
    const g = freshGame();
    onboard(g);
    const said = (r: { ok: boolean; error?: string }) => r.error ?? '';
    expect(said(writeDecision(g, { dimension: 'vision.pich', action: 'propose', proposal: 'x' }))).toMatch(/Did you mean "vision\.pitch"\?.*poof_status_get/);
    expect(said(addEvidence(g, { dimension: 'vision.pitch', evidence: { name: 'x', passed: true } } as never))).toContain('not inside evidence');
    expect(said(writeDecision(g, { dimension: 'vision.pitch', action: 'evidence' }))).toContain('inside evidence: {');
    expect(said(addEvidence(g, { dimension: 'vision.pitch', name: 'x' } as never))).toBe('passed must be true or false');
  });

  it('an agent cannot change a locked decision; the owner can', () => {
    const g = freshGame();
    onboard(g);
    writeDecision(g, { dimension: 'vision.scope', action: 'confirm', value: 'A medium game', by: 'you' });
    expect(recordOwnerAction(g, { kind: 'move', dimension: 'vision.scope', value: 'locked' }).ok).toBe(true);
    expect(writeDecision(g, { dimension: 'vision.scope', action: 'change', value: 'A large game' })).toMatchObject({ ok: false, status: 409 });
    // Evidence is still recorded, and the lock holds.
    expect(writeDecision(g, { dimension: 'vision.scope', action: 'evidence', evidence: { name: 'Scope review', passed: true } })).toMatchObject({ ok: true, data: { state: 'locked' } });
    const unlock = recordOwnerAction(g, { kind: 'move', dimension: 'vision.scope', value: 'confirmed' });
    expect(unlock.ok && ackInbox(g, { id: unlock.data.inboxId, state: 'applied' }).ok).toBe(true);
    expect(writeDecision(g, { dimension: 'vision.scope', action: 'change', value: 'A large game' }).ok).toBe(true);
  });

  it('an agent does not take away an answer of the owner it has not settled', () => {
    const g = freshGame();
    onboard(g);
    const dimension = 'look.art';
    writeDecision(g, { dimension, action: 'confirm', value: 'Riso print' }, { now: T0 });
    const click = recordOwnerAction(g, { kind: 'answer', dimension, value: 'Oil paint' }, { now: at(1000) });
    if (!click.ok) throw new Error(click.error);
    const before = { row: decision(g, dimension), lines: count('gs_history', g) };
    for (const w of [{ action: 'confirm', value: 'Woodcut' }, { action: 'change', value: 'Woodcut' }, { action: 'lock' }, { action: 'na', reason: 'x' }, { action: 'reopen' },
      { action: 'propose', proposal: 'Woodcut' }, { action: 'ask' }, { action: 'block', reason: 'x' }] as const) {
      const r = writeDecision(g, { dimension, ...w }, { now: at(2000) });
      expect(r).toMatchObject({ ok: false, status: 409 });
      if (!r.ok) expect(r.error).toMatch(new RegExp(`"Answered: Oil paint".*poof_inbox.*${click.data.inboxId}`));
    }
    expect({ row: decision(g, dimension), lines: count('gs_history', g) }).toEqual(before);
    // A check goes on, and so does another decision.
    expect(writeDecision(g, { dimension, action: 'evidence', evidence: { name: 'Style', passed: false } }, { now: at(3000) }).ok).toBe(true);
    expect(writeDecision(g, { dimension: 'vision.scope', action: 'confirm', value: 'Three acts' }, { now: at(3000) }).ok).toBe(true);
    // Settled, the click was read: the agent may write again.
    expect(ackInbox(g, { id: click.data.inboxId, state: 'applied' }, { now: at(4000) }).ok).toBe(true);
    expect(writeDecision(g, { dimension, action: 'change', value: 'Oil paint, thin' }, { now: at(5000) }).ok).toBe(true);
  });

  it('a decision the owner handed over is the agent\'s to write, and a click that ran out holds nothing back', () => {
    const g = freshGame();
    onboard(g);
    recordOwnerAction(g, { kind: 'decide-for-me', dimension: 'look.art' }, { now: at(1000) });
    expect(writeDecision(g, { dimension: 'look.art', action: 'confirm', value: 'Woodcut' }, { now: at(2000) }).ok).toBe(true);
    recordOwnerAction(g, { kind: 'move', dimension: 'look.art', value: 'open' }, { now: at(3000) });
    expect(writeDecision(g, { dimension: 'look.art', action: 'confirm', value: 'Woodcut' }, { now: at(4000) })).toMatchObject({ ok: false, status: 409 });
    expect(writeDecision(g, { dimension: 'look.art', action: 'confirm', value: 'Woodcut' }, { now: at(3000 + INBOX_TTL_MS) }).ok).toBe(true);
  });

  it('only a settled decision can be proven; a failed proof drops it to confirmed', () => {
    const g = freshGame();
    onboard(g);
    expect(writeDecision(g, { dimension: 'play.loop', action: 'evidence', evidence: { name: 'Bot run', passed: true } })).toMatchObject({ ok: false, status: 409 });
    writeDecision(g, { dimension: 'play.loop', action: 'confirm', value: 'Explore, solve, earn' });
    expect(writeDecision(g, { dimension: 'play.loop', action: 'evidence', evidence: { name: 'Bot run', runRef: keptReport(g), passed: true } })).toMatchObject({ ok: true, data: { state: 'evidenced' } });
    expect(writeDecision(g, { dimension: 'play.loop', action: 'evidence', evidence: { name: 'Bot run', runRef: '#346', passed: false } })).toMatchObject({ ok: true, data: { state: 'confirmed' } });
  });

  it('asking one decision returns the previously asked one to its queue', () => {
    const g = freshGame();
    onboard(g);
    writeDecision(g, { dimension: 'vision.goal', action: 'ask', proposal: 'For fun' });
    writeDecision(g, { dimension: 'vision.scope', action: 'ask' });
    expect(decision(g, 'vision.goal')).toMatchObject({ state: 'proposed' });
    expect(decision(g, 'vision.scope')).toMatchObject({ state: 'asked' });
  });

  it('a blocked decision that was asked, then left for another question, is still blocked', () => {
    const g = freshGame();
    onboard(g);
    writeDecision(g, { dimension: 'look.art', action: 'block', reason: 'Waits for the artist' });
    writeDecision(g, { dimension: 'look.art', action: 'ask' });
    writeDecision(g, { dimension: 'vision.scope', action: 'ask' });
    expect(decision(g, 'look.art')).toMatchObject({ state: 'blocked', reason: 'Waits for the artist' });
    writeDecision(g, { dimension: 'tech.engine', action: 'confirm', value: 'Godot' });
    writeDecision(g, { dimension: 'tech.engine', action: 'block', reason: 'Licence unclear' });
    writeDecision(g, { dimension: 'tech.engine', action: 'ask' });
    writeDecision(g, { dimension: 'vision.scope', action: 'ask' });
    expect(decision(g, 'tech.engine')).toMatchObject({ state: 'blocked', answer: 'Godot', reason: 'Licence unclear' });
  });

  it('a block outlives a question also when the decision has a draft, and only a new draft ends it', () => {
    const g = freshGame();
    onboard(g);
    const dimension = 'look.art', leave = () => writeDecision(g, { dimension: 'vision.scope', action: 'ask' });
    writeDecision(g, { dimension, action: 'propose', proposal: 'Riso print' });
    writeDecision(g, { dimension, action: 'block', reason: 'Waits for the artist' });
    writeDecision(g, { dimension, action: 'ask' });
    leave();
    expect(decision(g, dimension)).toMatchObject({ state: 'blocked', proposal: 'Riso print', reason: 'Waits for the artist' });
    // What it waited for is not why the draft was right.
    writeDecision(g, { dimension, action: 'ask' });
    recordOwnerAction(g, { kind: 'answer', dimension, value: 'Riso print' });
    expect(decision(g, dimension)).toMatchObject({ state: 'confirmed', answer: 'Riso print', reason: null });
    writeDecision(g, { dimension: 'tech.engine', action: 'block', reason: 'Licence unclear' });
    writeDecision(g, { dimension: 'tech.engine', action: 'ask', proposal: 'Godot', reason: 'The team knows it' });
    leave();
    expect(decision(g, 'tech.engine')).toMatchObject({ state: 'proposed', proposal: 'Godot', reason: 'The team knows it' });
  });

  it('a confirmed answer that was asked again, then left for another question, is still confirmed', () => {
    const g = freshGame();
    onboard(g);
    writeDecision(g, { dimension: 'vision.goal', action: 'confirm', value: 'For fun' });
    writeDecision(g, { dimension: 'vision.goal', action: 'ask' });
    writeDecision(g, { dimension: 'vision.scope', action: 'ask' });
    expect(decision(g, 'vision.goal')).toMatchObject({ state: 'confirmed', answer: 'For fun' });
    // Asked twice in a row: still the state it had before the first ask.
    writeDecision(g, { dimension: 'vision.goal', action: 'ask' });
    writeDecision(g, { dimension: 'vision.goal', action: 'ask' });
    writeDecision(g, { dimension: 'vision.scope', action: 'ask' });
    expect(decision(g, 'vision.goal')).toMatchObject({ state: 'confirmed', answer: 'For fun' });
    // With a new draft it still waits for the owner, beside the answer it had.
    writeDecision(g, { dimension: 'vision.goal', action: 'ask', proposal: 'For money' });
    writeDecision(g, { dimension: 'vision.scope', action: 'ask' });
    expect(decision(g, 'vision.goal')).toMatchObject({ state: 'proposed', answer: 'For fun', proposal: 'For money' });
  });

  it.each([
    { answer: null, proposal: undefined, state: 'blocked' },
    { answer: 'For fun', proposal: undefined, state: 'blocked' },
    { answer: null, proposal: 'For money', state: 'proposed' },
  ])('restores a blocked question to $state after switching questions (prior answer: $answer)', ({ answer, proposal, state }) => {
    const g = freshGame();
    const dimension = 'vision.goal';
    const reason = 'Waiting for the playtest results';
    if (answer) expect(writeDecision(g, { dimension, action: 'confirm', value: answer }).ok).toBe(true);
    expect(writeDecision(g, { dimension, action: 'block', reason }).ok).toBe(true);
    expect(writeDecision(g, { dimension, action: 'ask', proposal }).ok).toBe(true);
    expect(writeDecision(g, { dimension, action: 'ask' })).toMatchObject({ ok: true, data: { state: 'asked' } });
    expect(writeDecision(g, { dimension: 'vision.missing', action: 'ask' })).toMatchObject({ ok: false, status: 400 });
    const kept = proposal ? null : reason; // the reason of a block is not why this draft was written
    expect(decision(g, dimension)).toMatchObject({ state: 'asked', reason: kept });

    expect(writeDecision(g, { dimension: 'vision.scope', action: 'ask' })).toMatchObject({ ok: true, data: { state: 'asked' } });
    expect(decision(g, dimension)).toMatchObject({ state, reason: kept, answer, proposal: proposal ?? null });
  });

  it('keeps source when a later write omits it', () => {
    const g = freshGame();
    onboard(g);
    writeDecision(g, { dimension: 'look.art', action: 'propose', proposal: 'Hand-drawn', source: 'design-doc' });
    writeDecision(g, { dimension: 'look.art', action: 'confirm' });
    expect(decision(g, 'look.art')).toMatchObject({ source: 'design-doc', answer: 'Hand-drawn', proposal: null });
  });

  it('a problem whose stored choices do not read is shown without them, and the page still builds', () => {
    const g = freshGame();
    onboard(g);
    const p = openProblem(g, { kind: 'fps', dimension: 'tech.performance', severity: 'attention', title: 'Linux runs at 42 fps' });
    if (!p.ok) throw new Error(p.error);
    getStatusDb().prepare('UPDATE gs_problems SET action_json = ? WHERE id = ?').run('{"kind":', p.data.id);
    const shown = buildSnapshot(g)?.blockers.find((x) => x.id === p.data.id);
    expect(shown).toMatchObject({ title: 'Linux runs at 42 fps' });
    expect(shown?.action).toBeUndefined();
  });

  it('problems open once and fix once', () => {
    const g = freshGame();
    onboard(g);
    const p = openProblem(g, { kind: 'fps', dimension: 'tech.performance', severity: 'attention', title: 'Linux runs at 42 fps' });
    if (!p.ok) throw new Error(p.error);
    expect(p.data.id).toMatch(/^p-[0-9a-f]{8}$/);
    expect(openProblem(g, { id: p.data.id, kind: 'fps', dimension: 'tech.performance', severity: 'attention', title: 'again' })).toMatchObject({ ok: false, status: 409 });
    expect(fixProblem(g, { id: p.data.id }).ok).toBe(true);
    expect(fixProblem(g, { id: p.data.id })).toMatchObject({ ok: false, status: 409 });
    expect(fixProblem(g, { id: 'p-nope' })).toMatchObject({ ok: false, status: 404 });
  });

  it('importAssets is idempotent by id', () => {
    const g = freshGame();
    onboard(g);
    const assets = [
      { id: 'a1', name: 'Lantern', category: 'Props', stage: 'in-engine', licence: 'CC0' },
      { id: 'a2', name: 'Keeper', category: 'Characters', stage: 'drafted' },
    ];
    expect(importAssets(g, assets)).toMatchObject({ ok: true, data: { added: 2, updated: 0, unchanged: 0 } });
    const hist = count('gs_history', g);
    expect(importAssets(g, assets)).toMatchObject({ ok: true, data: { added: 0, updated: 0, unchanged: 2 } });
    expect(count('gs_history', g)).toBe(hist);
    expect(importAssets(g, [{ ...assets[1], stage: 'in-engine' }])).toMatchObject({ ok: true, data: { added: 0, updated: 1 } });
    expect(count('gs_assets', g)).toBe(2);
    expect(importAssets(g, [assets[0], assets[0]])).toMatchObject({ ok: false, status: 400 });
  });

  it('importAssets accepts repo-relative paths as ids, never parent or absolute paths', () => {
    const g = freshGame();
    onboard(g);
    expect(importAssets(g, [{ id: 'project/assets/art/hero sheet.png', name: 'Hero sheet' }])).toMatchObject({ ok: true, data: { added: 1 } });
    for (const id of ['../secrets.png', '/etc/hero.png', 'art\\hero.png', 'art/../../x.png']) {
      expect(importAssets(g, [{ id, name: 'Bad' }])).toMatchObject({ ok: false, status: 400 });
    }
  });

  it('refuses a malformed game id', () => {
    expect(setMeta('Not A Game', { pitch: 'x' })).toMatchObject({ ok: false, status: 400 });
  });
});
