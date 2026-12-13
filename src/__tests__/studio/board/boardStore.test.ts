import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThreadRow } from '@/lib/studio/threadStore';
import type { StudioEvent } from '@/lib/studio/studioTypes';

const threads = vi.hoisted(() => new Map<string, ThreadRow>());
vi.mock('@/lib/studio/threadStore', () => ({
  getThreadRow: (g: string, s: string) => threads.get(`${g}/${s}`),
  ensureInboxThread: () => { throw new Error('not in this suite'); },
}));
// The real bindings load the whole catalog registry; the door's binding rules are covered in boardDoor.test.ts.
vi.mock('@/lib/studio/board/bindings', () => ({
  GIT_TIMEOUT_MS: 10_000,
  realBindings: () => ({
    ask: () => null, artRound: () => null, night: () => null, entityStep: () => null, voiceCharacter: () => null,
    worktreeFile: () => null, worktreePath: () => null, gitRef: () => null, simPreset: () => null,
  }),
}));

import {
  applyOwnerControl, applyShow, effects, readBoard, restoreBeforeTurn,
} from '@/lib/studio/boardStore';
import { getStudioDb } from '@/lib/studio/studioDb';
import { subscribeStudio } from '@/lib/studio/studioEvents';
import { STUDIO_MAX_CARDS, STUDIO_MAX_OPS_PER_TURN } from '@/lib/studio/studioTypes';
import { insertThread } from '@/__tests__/studio/board/studioFixture';

let t: ThreadRow;
let events: StudioEvent[];
let unsub: () => void;

const track = (row: ThreadRow) => { threads.set(`${row.gameId}/${row.slug}`, row); return row; };
const show = (view: string, params: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => applyShow('gtai', t.slug, { view, params, ...extra }, 'assistant');
const idsInOrder = () => readBoard('gtai', t.slug).cards.map((c) => c.id);
const opCount = () => (getStudioDb().prepare('SELECT COUNT(*) AS n FROM studio_ops WHERE thread_id = ?').get(t.id) as { n: number }).n;
const nextTurn = () => { t = track({ ...t, turn: t.turn + 1 }); };

beforeEach(() => {
  t = track(insertThread({ turn: 1 }));
  events = [];
  unsub = subscribeStudio('gtai', t.slug, 0, (e) => events.push(e));
});
afterEach(() => { unsub(); vi.restoreAllMocks(); });

describe('applyShow', () => {
  it('places cards in reading order with a host-written line and publishes a board event', () => {
    const a = show('art-round', { round: 'targets-2026-11-04' });
    expect(a).toMatchObject({ ok: true, op: { kind: 'show', by: 'assistant', turn: 1, undone: false, line: 'Showing the art round targets-2026-11-04.' } });
    const b = show('lanes', {}, { title: 'Lanes 4 ever' });
    expect(b.ok && b.op.line).toBe("Showing the lanes. (the title held a figure, so the card uses its own name.)");
    const board = readBoard('gtai', t.slug);
    expect(board.cards.map((c) => [c.view, c.order, c.title])).toEqual([['art-round', 0, 'Art round'], ['lanes', 1, 'Lanes']]);
    expect(board.ops.map((o) => o.kind)).toEqual(['show', 'show']);
    expect(events.filter((e) => e.type === 'board')).toHaveLength(2);
  });

  it('a refusal writes nothing and publishes a refused event', () => {
    const r = show('lanes', {}, { caption: 'up 3 points' });
    expect(r).toMatchObject({ ok: false, refusal: 'figure-in-caption' });
    expect(opCount()).toBe(0);
    expect(events).toEqual([expect.objectContaining({ type: 'refused', turn: 1, refusal: 'figure-in-caption' })]);
  });

  it('record-before-effect: an effect that throws leaves no op and no card', () => {
    vi.spyOn(effects, 'putCard').mockImplementation(() => { throw new Error('disk on fire'); });
    expect(() => show('lanes')).toThrow('disk on fire');
    expect(opCount()).toBe(0);
    expect(readBoard('gtai', t.slug).cards).toEqual([]);
  });

  it('focus moves a card to the top without changing the others\' order; highlight toggles only the marker', () => {
    const ids = ['lanes', 'where', 'decisions', 'combat-lab'].map((v) => { const r = show(v); return r.ok ? r.card!.id : ''; });
    nextTurn();
    applyShow('gtai', t.slug, { focus: { cardId: ids[2], kind: 'focus' } }, 'assistant');
    expect(idsInOrder()).toEqual([ids[2], ids[0], ids[1], ids[3]]);
    const h = applyShow('gtai', t.slug, { focus: { cardId: ids[1], kind: 'highlight' } }, 'assistant');
    expect(h).toMatchObject({ ok: true, op: { kind: 'highlight' }, card: { highlighted: true, order: 2 } });
    expect(idsInOrder()).toEqual([ids[2], ids[0], ids[1], ids[3]]);
    expect(applyShow('gtai', t.slug, { focus: { cardId: 'card-gone', kind: 'focus' } }, 'assistant')).toMatchObject({ ok: false, refusal: 'stale-target' });
  });

  it('the model can remove a card (a full board never locks it out), never a pinned one; undo brings it back', () => {
    const ids = ['lanes', 'where', 'decisions'].map((v) => { const r = show(v); return r.ok ? r.card!.id : ''; });
    nextTurn();
    expect(applyShow('gtai', t.slug, { focus: { cardId: ids[1], kind: 'remove' } }, 'assistant')).toMatchObject({ ok: true, op: { kind: 'remove' } });
    expect(idsInOrder()).toEqual([ids[0], ids[2]]);
    applyOwnerControl('gtai', t.slug, { action: 'pin', cardId: ids[0] });
    expect(applyShow('gtai', t.slug, { focus: { cardId: ids[0], kind: 'remove' } }, 'assistant')).toMatchObject({ ok: false, refusal: 'stale-target' });
    applyOwnerControl('gtai', t.slug, { action: 'undo' });
    expect(idsInOrder()).toContain(ids[1]);
  });

  it('board-full at the card limit, op-cap at the per-turn limit', () => {
    for (let i = 0; i < STUDIO_MAX_OPS_PER_TURN; i++) expect(show('lanes').ok).toBe(true);
    expect(show('lanes')).toMatchObject({ ok: false, refusal: 'op-cap' });
    nextTurn();
    while (readBoard('gtai', t.slug).cards.length < STUDIO_MAX_CARDS) expect(show('where').ok).toBe(true);
    expect(show('where')).toMatchObject({ ok: false, refusal: 'board-full' });
  });

  it('refuses a thread that is not running (a late tool call after Stop)', () => {
    t = track({ ...t, state: 'idle' });
    expect(show('lanes')).toMatchObject({ ok: false, refusal: 'thread-not-running' });
  });
});

describe('owner controls', () => {
  it('undo restores the exact prior card: a focus, then a removal, then a show', () => {
    const [a, b, c] = ['lanes', 'where', 'decisions'].map((v) => { const r = show(v); return r.ok ? r.card! : undefined!; });
    const before = readBoard('gtai', t.slug).cards;
    applyShow('gtai', t.slug, { focus: { cardId: c.id, kind: 'focus' } }, 'assistant');
    const removed = applyOwnerControl('gtai', t.slug, { action: 'remove-card', cardId: b.id });
    expect(removed).toMatchObject({ ok: true, op: { kind: 'remove', by: 'owner', line: 'Removed "Where it stands".' } });
    expect(idsInOrder()).toEqual([c.id, a.id]);

    expect(applyOwnerControl('gtai', t.slug, { action: 'undo' })).toMatchObject({ ok: true, op: { kind: 'remove', undone: true } });
    expect(idsInOrder()).toEqual([c.id, a.id, b.id]);
    applyOwnerControl('gtai', t.slug, { action: 'undo' });
    expect(readBoard('gtai', t.slug).cards).toEqual(before);
    applyOwnerControl('gtai', t.slug, { action: 'undo' });
    expect(idsInOrder()).toEqual([a.id, b.id]);
    expect(readBoard('gtai', t.slug).ops.filter((o) => o.undone).map((o) => o.kind)).toEqual(['remove', 'focus', 'show']);
  });

  it('undo with nothing left is refused; pin is a marker that undo leaves alone', () => {
    expect(applyOwnerControl('gtai', t.slug, { action: 'undo' })).toMatchObject({ ok: false, refusal: 'stale-target' });
    const r = show('lanes');
    const id = r.ok ? r.card!.id : '';
    applyShow('gtai', t.slug, { focus: { cardId: id, kind: 'highlight' } }, 'assistant');
    const pinned = applyOwnerControl('gtai', t.slug, { action: 'pin', cardId: id });
    expect(pinned).toMatchObject({ ok: true, board: { cards: [{ pinned: true, highlighted: true }] } });
    expect(pinned.ok && pinned.op).toBeUndefined();
    applyOwnerControl('gtai', t.slug, { action: 'undo' });
    expect(readBoard('gtai', t.slug).cards[0]).toMatchObject({ pinned: true, highlighted: false });
    expect(applyOwnerControl('gtai', t.slug, { action: 'remove-card', cardId: 'card-nope' })).toMatchObject({ ok: false, refusal: 'stale-target' });
  });
});

describe('restoreBeforeTurn (Stop)', () => {
  it('rolls back only that turn\'s assistant ops, newest first, and keeps the owner\'s hand', () => {
    const keep = show('lanes');
    nextTurn();
    const fresh = show('where');
    const keepId = keep.ok ? keep.card!.id : '';
    applyShow('gtai', t.slug, { focus: { cardId: fresh.ok ? fresh.card!.id : '', kind: 'focus' } }, 'assistant');
    applyShow('gtai', t.slug, { focus: { cardId: keepId, kind: 'highlight' } }, 'assistant');
    const third = show('decisions');
    applyOwnerControl('gtai', t.slug, { action: 'remove-card', cardId: third.ok ? third.card!.id : '' });

    expect(restoreBeforeTurn(t.id, t.turn)).toBe(4);
    const board = readBoard('gtai', t.slug);
    expect(board.cards.map((c) => [c.id, c.order, c.highlighted])).toEqual([[keepId, 0, false]]);
    expect(board.ops.find((o) => o.kind === 'remove')?.undone).toBe(false);
    expect(board.ops.filter((o) => o.turn === 1).every((o) => !o.undone)).toBe(true);
    expect(restoreBeforeTurn(t.id, t.turn)).toBe(0);
    expect(events.at(-1)?.type).toBe('board');
  });
});
