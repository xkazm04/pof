'use client';

/**
 * Builds Find's index when Find opens (never at boot). The open game's rooms are there at once (the plan is already
 * read), the open room's records next, then the rest of the game, then the other games. Reading is spread over a few
 * requests at a time and indexing over short slices, so typing never waits for either. A game stays indexed for the
 * session and is read again in the background when Find opens and its copy is a minute old.
 */
import { pickSource } from '../shell/sources';
import type { FloorLore, FloorHall, FloorL1 } from '@/lib/floor/types';
import { areaDocs, headOf } from './docs';
import { GameIndex } from './engine';
import { fill } from './findIndex';

const SLICE_MS = 6;
const AT_ONCE = 6;
const STALE_MS = 60_000;
const TELL_MS = 90;

export interface GameState { index: GameIndex | null; read: number; of: number; done: boolean; failed: number; error?: string; at: number }
export interface FindState { games: ReadonlyMap<string, GameState>; version: number }

let state: FindState = { games: new Map(), version: 0 };
const listeners = new Set<() => void>();
const running = new Set<string>();
let telling: ReturnType<typeof setTimeout> | null = null;
let lastTold = 0;

export const findState = (): FindState => state;
export function onFindState(cb: () => void): () => void { listeners.add(cb); return () => { listeners.delete(cb); }; }

function tell(): void {
  telling = null;
  lastTold = Date.now();
  state = { games: new Map(state.games), version: state.version + 1 };
  for (const cb of listeners) cb();
}
/** Results refresh at most every `TELL_MS` while records stream in. */
function changed(now = false): void {
  if (now) { if (telling) clearTimeout(telling); tell(); return; }
  telling ??= setTimeout(tell, Math.max(0, TELL_MS - (Date.now() - lastTold)));
}

const rest = (): Promise<void> => new Promise((go) => { setTimeout(go, 0); });

/** Runs the steps in slices of a few milliseconds, letting the page paint and take keys in between. */
export async function sliced(steps: Generator<void>, ms = SLICE_MS): Promise<void> {
  for (;;) {
    const end = performance.now() + ms;
    do { if (steps.next().done) return; } while (performance.now() < end);
    await rest();
  }
}

async function build(gameId: string, room: string | undefined): Promise<void> {
  const before = state.games.get(gameId);
  const quiet = before?.done === true && !before.error;
  const put = (s: Partial<GameState>) => {
    const cur = state.games.get(gameId) ?? { index: null, read: 0, of: 0, done: false, failed: 0, at: 0 };
    (state.games as Map<string, GameState>).set(gameId, { ...cur, ...s });
  };
  const picked = await pickSource(gameId);
  if (!picked.ok) { if (!quiet) { put({ done: true, error: picked.error, at: Date.now() }); changed(); } return; }
  const { source, l0 } = picked;
  const index = new GameIndex(gameId);
  areaDocs(headOf(gameId, l0), l0, index.add);
  const rooms = [...l0.areas].sort((a, b) => Number(b.id === room) - Number(a.id === room));
  let read = 0, failed = 0;
  if (!quiet) { put({ index, of: rooms.length, read: 0, failed: 0, done: false, error: undefined }); changed(true); }

  const pages = source.l2Index(gameId);
  const lore = source.lore(gameId), hall = source.hall(gameId);
  const l2 = await pages;
  const l2Index = l2.ok ? l2.data : {};
  // One room is indexed at a time, in the plan's order, whichever answers first.
  const answers = new Map<number, FloorL1 | null>();
  let next = 0, written = 0, writing: Promise<void> = Promise.resolve();
  const write = () => {
    writing = writing.then(async () => {
      while (answers.has(written)) {
        const c = answers.get(written);
        answers.delete(written++);
        if (c) await sliced(fill(index, { l0, l1: [c], l2Index }));
        read++;
        if (!quiet) { put({ read, failed }); changed(); }
      }
    });
    return writing;
  };
  const reader = async () => {
    while (next < rooms.length) {
      const i = next++;
      const r = await source.l1(gameId, rooms[i].id).catch(() => null);
      if (!r?.ok) failed++;
      answers.set(i, r?.ok ? r.data : null);
      void write();
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, reader));
  await write();
  const [lr, hr] = await Promise.all([lore, hall]);
  const more: { lore?: FloorLore | null; hall?: FloorHall } = { ...(lr.ok ? { lore: lr.data } : {}), ...(hr.ok ? { hall: hr.data } : {}) };
  await sliced(fill(index, { l0, l2Index, ...more }));
  put({ index, of: rooms.length, read: rooms.length, failed: failed + (l2.ok ? 0 : 1) + (lr.ok ? 0 : 1) + (hr.ok ? 0 : 1), done: true, at: Date.now() });
  changed();
}

/** Starts (or refreshes) the index of these games, the first one first. A game that could not be read is asked for again. */
export async function loadFind(games: readonly string[], room?: string): Promise<void> {
  for (const [i, id] of games.entries()) {
    const have = state.games.get(id);
    if (running.has(id) || (have?.done && !have.error && (i > 0 || Date.now() - have.at < STALE_MS))) continue;
    running.add(id);
    try { await build(id, i === 0 ? room : undefined); } catch (e) {
      (state.games as Map<string, GameState>).set(id, { index: null, read: 0, of: 0, done: true, failed: 0, error: e instanceof Error ? e.message : String(e), at: Date.now() });
      changed();
    } finally { running.delete(id); }
  }
}
