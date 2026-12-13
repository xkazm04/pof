/**
 * The Studio session reducer: seq dedupe, board snapshots, the live turn (cumulative or chunked deltas, tool chips),
 * the assistant's message closing the live bubble, a stopped thread dropping it, and a REST read as the truth.
 */
import { describe, expect, it } from 'vitest';
import { EMPTY_SESSION, applyRestRead, applyStudioEvent, type StudioSession } from '@/components/layout-lab/studio/studioSession';
import type { StudioBoard, StudioEvent, StudioThread } from '@/lib/studio/studioTypes';

const thread = (over: Partial<StudioThread> = {}): StudioThread => ({
  gameId: 'gtai', slug: 'boss', title: 'Boss fight', state: 'running', branch: 'studio/boss', openAsks: 0,
  createdAt: '2026-12-13T10:00:00Z', updatedAt: '2026-12-13T10:00:00Z', ...over,
});
const board = (ids: string[]): StudioBoard => ({
  gameId: 'gtai', slug: 'boss', readAt: '2026-12-13T10:00:00Z', ops: [],
  cards: ids.map((id, order) => ({ id, view: 'lanes', params: {}, title: 'Lanes', span: 6, order, pinned: false, highlighted: false, createdAt: '2026-12-13T10:00:00Z' })),
});
const run = (events: StudioEvent[], from: StudioSession = EMPTY_SESSION) => events.reduce(applyStudioEvent, from);

describe('applyStudioEvent', () => {
  it('applies a board snapshot and drops an event whose seq was already seen', () => {
    const s = run([
      { seq: 1, type: 'board', board: board(['a']) },
      { seq: 2, type: 'board', board: board(['a', 'b']) },
      { seq: 2, type: 'board', board: board(['stale']) },
      { seq: 1, type: 'board', board: board(['older']) },
    ]);
    expect(s.lastSeq).toBe(2);
    expect(s.board?.cards.map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('ignores heartbeats at or above the cursor', () => {
    const s = run([{ seq: 3, type: 'board', board: board(['a']) }, { seq: 3, type: 'heartbeat' }, { seq: 9, type: 'heartbeat' }]);
    expect(s.lastSeq).toBe(3);
  });

  it('drops the cursor when a heartbeat reveals a server restart, so the new numbering is not taken for repeats', () => {
    const s = run([
      { seq: 40, type: 'board', board: board(['a']) },
      { seq: 0, type: 'heartbeat' },
      { seq: 1, type: 'board', board: board(['after-restart']) },
    ]);
    expect(s.lastSeq).toBe(1);
    expect(s.board?.cards[0].id).toBe('after-restart');
  });

  it('builds the live turn from cumulative or chunked deltas, and tool chips by name', () => {
    const s = run([
      { seq: 1, type: 'thread', thread: thread() },
      { seq: 2, type: 'delta', turn: 4, text: 'Look' },
      { seq: 3, type: 'delta', turn: 4, text: 'Looking at' },
      { seq: 4, type: 'delta', turn: 4, text: ' the arena.' },
      { seq: 5, type: 'tool', turn: 4, name: 'mcp__pof-mcp__pof_studio_show', status: 'started' },
      { seq: 6, type: 'tool', turn: 4, name: 'mcp__pof-mcp__pof_studio_show', status: 'done' },
      { seq: 7, type: 'tool', turn: 4, name: 'Read', status: 'started' },
      { seq: 8, type: 'delta', turn: 3, text: 'an older turn' },
    ]);
    expect(s.live?.text).toBe('Looking at the arena.');
    expect(s.live?.tools).toEqual([{ name: 'mcp__pof-mcp__pof_studio_show', status: 'done' }, { name: 'Read', status: 'started' }]);
  });

  it("ends the live bubble when the assistant's message lands or the thread stops running", () => {
    const live = run([{ seq: 1, type: 'thread', thread: thread() }, { seq: 2, type: 'delta', turn: 1, text: 'hi' }]);
    const done = applyStudioEvent(live, { seq: 3, type: 'message', message: { id: 7, role: 'assistant', text: 'hi', at: 'x' } });
    expect(done.live).toBeNull();
    expect(done.messages.map((m) => m.id)).toEqual([7]);
    expect(applyStudioEvent(live, { seq: 3, type: 'thread', thread: thread({ state: 'idle' }) }).live).toBeNull();
  });

  it('upserts messages by id and keeps the newest refusals', () => {
    const s = run([
      { seq: 1, type: 'message', message: { id: 2, role: 'owner', text: 'b', at: 'x' } },
      { seq: 2, type: 'message', message: { id: 1, role: 'owner', text: 'a', at: 'x' } },
      { seq: 3, type: 'message', message: { id: 2, role: 'owner', text: 'b2', at: 'x' } },
      { seq: 4, type: 'refused', turn: 1, refusal: 'board-full', reason: 'eight cards already' },
    ]);
    expect(s.messages.map((m) => m.text)).toEqual(['a', 'b2']);
    expect(s.refused).toEqual([{ seq: 4, turn: 1, refusal: 'board-full', reason: 'eight cards already' }]);
  });
});

describe('applyRestRead', () => {
  it('replaces thread, messages and board, keeps lastSeq, and drops a live turn the thread no longer runs', () => {
    const live = run([{ seq: 5, type: 'thread', thread: thread() }, { seq: 6, type: 'delta', turn: 1, text: 'x' }]);
    const s = applyRestRead(live, { thread: thread({ state: 'idle' }), messages: [{ id: 1, role: 'owner', text: 'go', at: 'x' }], board: board(['z']) });
    expect(s.lastSeq).toBe(6);
    expect(s.live).toBeNull();
    expect(s.board?.cards[0].id).toBe('z');
    expect(applyRestRead(s, { thread: thread({ state: 'idle' }), messages: [] }).board?.cards[0].id).toBe('z');
  });
});
