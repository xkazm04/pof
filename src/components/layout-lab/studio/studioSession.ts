/**
 * One Studio thread as the screen holds it: the REST reads (thread, transcript, board) plus what the live stream
 * adds on top (the running turn's text and tool chips, refused ops). PURE — the hook (`useStudioSession`) owns the
 * fetching and the EventSource; this file owns how an event changes the state, so it can be tested without either.
 *
 * Rules:
 * - seq dedupe: an event with `seq <= lastSeq` was already applied and is dropped. Heartbeats carry no state,
 *   except that one below `lastSeq` reveals a server restart and resets the cursor (`serverRestarted`).
 * - `thread` / `board` events are whole snapshots; `message` upserts by message id (a REST re-read and a replayed
 *   event can both carry the same message).
 * - the live bubble belongs to ONE turn (the newest seen); it ends when the assistant's message lands or the
 *   thread stops running.
 * - a `delta` is the turn's running text: a delta that extends what is shown replaces it, anything else appends
 *   (the stream may carry either the cumulative text or the next chunk).
 * - a REST read is the truth: it replaces thread, messages and board, and keeps `lastSeq`.
 */
import type { StudioBoard, StudioEvent, StudioMessage, StudioRefusal, StudioThread } from '@/lib/studio/studioTypes';

export interface ToolChip { name: string; status: 'started' | 'done' | 'error' }
export interface LiveTurn { turn: number; text: string; tools: ToolChip[] }
export interface RefusedNote { seq: number; turn: number; refusal: StudioRefusal; reason: string }

export interface StudioSession {
  lastSeq: number;
  thread: StudioThread | null;
  messages: StudioMessage[];
  board: StudioBoard | null;
  live: LiveTurn | null;
  refused: RefusedNote[];
}

export const EMPTY_SESSION: StudioSession = { lastSeq: 0, thread: null, messages: [], board: null, live: null, refused: [] };

/** Keep the newest few refusals only: they are notes, not a log. */
const MAX_REFUSED = 6;

function upsertMessage(list: StudioMessage[], m: StudioMessage): StudioMessage[] {
  const i = list.findIndex((x) => x.id === m.id);
  const next = i === -1 ? [...list, m] : list.map((x) => (x.id === m.id ? m : x));
  return i === -1 ? next.sort((a, b) => a.id - b.id) : next;
}

/** The live turn an event of turn `turn` writes into (a newer turn starts fresh; an older one is ignored). */
function liveFor(live: LiveTurn | null, turn: number): LiveTurn | null {
  if (!live || turn > live.turn) return { turn, text: '', tools: [] };
  return turn === live.turn ? live : null;
}

function withTool(tools: ToolChip[], name: string, status: ToolChip['status']): ToolChip[] {
  if (status === 'started') return [...tools, { name, status }];
  for (let i = tools.length - 1; i >= 0; i--) {
    if (tools[i].name === name && tools[i].status === 'started') return tools.map((x, j) => (j === i ? { name, status } : x));
  }
  return [...tools, { name, status }];
}

/**
 * A heartbeat carries the channel's current seq. One BELOW ours means the server lost its registry (a restart):
 * its next events restart from there, so the cursor must drop to it or they would all be taken for repeats.
 */
export function serverRestarted(s: StudioSession, ev: StudioEvent): boolean {
  return ev.type === 'heartbeat' && ev.seq < s.lastSeq;
}

export function applyStudioEvent(s: StudioSession, ev: StudioEvent): StudioSession {
  if (serverRestarted(s, ev)) return { ...s, lastSeq: ev.seq, live: null };
  if (ev.type === 'heartbeat' || ev.seq <= s.lastSeq) return s;
  const base = { ...s, lastSeq: ev.seq };
  switch (ev.type) {
    case 'thread':
      return { ...base, thread: ev.thread, live: ev.thread.state === 'running' ? s.live : null };
    case 'message':
      return { ...base, messages: upsertMessage(s.messages, ev.message), live: ev.message.role === 'assistant' ? null : s.live };
    case 'board':
      return { ...base, board: ev.board };
    case 'delta': {
      const live = liveFor(s.live, ev.turn);
      if (!live) return base;
      const text = ev.text.startsWith(live.text) ? ev.text : live.text + ev.text;
      return { ...base, live: { ...live, text } };
    }
    case 'tool': {
      const live = liveFor(s.live, ev.turn);
      if (!live) return base;
      return { ...base, live: { ...live, tools: withTool(live.tools, ev.name, ev.status) } };
    }
    case 'refused':
      return { ...base, refused: [...s.refused, { seq: ev.seq, turn: ev.turn, refusal: ev.refusal, reason: ev.reason }].slice(-MAX_REFUSED) };
  }
}

/** Fold a REST read in: it is the truth for what it carries (`board` absent = keep the current one). */
export function applyRestRead(s: StudioSession, read: { thread: StudioThread; messages: StudioMessage[]; board?: StudioBoard }): StudioSession {
  return {
    ...s,
    thread: read.thread,
    messages: [...read.messages].sort((a, b) => a.id - b.id),
    board: read.board ?? s.board,
    live: read.thread.state === 'running' ? s.live : null,
  };
}
