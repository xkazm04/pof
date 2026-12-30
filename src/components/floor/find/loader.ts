'use client';

/**
 * Builds Find's index when Find opens (never at boot). The open game's rooms are there at once (the plan is already
 * read), the open room's records next, then the rest of the game, then the other games, one game at a time. Reading is
 * spread over a few requests at a time and indexing over short slices, so typing never waits for either. Every game
 * stays indexed for the session and is read again, quietly, when Find opens and its copy is a minute old; a part that
 * failed keeps its last lines (`./kept`) and is asked again at the next opening. What waits for the owner is taken
 * from the Hall anew after every write, whether Find is open or not.
 */
import { pickSource } from '../shell/sources';
import { subscribeChecks } from '../data/floorCache';
import { subscribeFloor } from '../data/floorSource';
import type { FloorHall } from '@/lib/floor/types';
import { areaDocs, canonDocs, headOf } from './docs';
import { readCanonRows } from '@/components/series/reads';
import type { CanonRow } from '@/lib/series/wire';
import type { Result } from '@/types/result';
import { GameIndex } from './engine';
import { fill } from './findIndex';
import { oldOf, putHall, take, waitsOf, type Kept, type Old, type Part, type Waits } from './kept';

const SLICE_MS = 6;
const AT_ONCE = 6;
const STALE_MS = 60_000;
const TELL_MS = 90;

export interface GameState { index: GameIndex | null; read: number; of: number; done: boolean; failed: number; error?: string; at: number; waits?: Waits; old?: Old }
export interface FindState { games: ReadonlyMap<string, GameState>; version: number }

let state: FindState = { games: new Map(), version: 0 };
const listeners = new Set<() => void>();
const running = new Set<string>();
const kept = new Map<string, Kept>();
const followed = new Set<string>();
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

function put(gameId: string, s: Partial<GameState>): void {
  const cur = state.games.get(gameId) ?? { index: null, read: 0, of: 0, done: false, failed: 0, at: 0 };
  (state.games as Map<string, GameState>).set(gameId, { ...cur, ...s });
}
/** What the state says of a game's kept parts. */
const health = (gameId: string, k: Kept) => ({ failed: k.failed.size + (k.shut ? 1 : 0), old: oldOf(k), waits: waitsOf(gameId, k) });

/** A newer Hall, or none any more: its lines and what waits are replaced in place. */
function newHall(gameId: string, k: Kept, hall: FloorHall | undefined): void {
  k.hall = hall;
  k.checking = false;
  if (k.index) putHall(gameId, k, k.index);
  put(gameId, health(gameId, k));
  changed(true);
}

/** Once per game: a write makes what waits unknown until the Hall answers; a newer Hall read by the page is taken. */
function follow(gameId: string): void {
  if (followed.has(gameId)) return;
  followed.add(gameId);
  subscribeFloor(gameId, (url) => {
    const k = kept.get(gameId);
    if (url !== undefined || !k) return;
    const gen = ++k.gen;
    k.checking = true;
    k.failed.delete('hall');
    put(gameId, { at: 0, ...health(gameId, k) });
    changed(true);
    void k.source.hall(gameId).then((r) => {
      if (k.gen !== gen) return;
      let hall = k.hall;
      take(k, 'hall', r, (v) => { hall = v; });
      if (k.failed.has('hall')) { put(gameId, health(gameId, k)); changed(true); } else newHall(gameId, k, hall);
    });
  });
}
subscribeChecks(() => {
  for (const [gameId, k] of kept) {
    const hall = k.checking ? undefined : k.source.peek?.hall(gameId);
    if (!hall || !k.hall || hall === k.hall) continue;
    k.good.set('hall', Date.now());
    k.failed.delete('hall');
    newHall(gameId, k, hall);
  }
});

/** Reads a game and indexes it. With `only`, just those parts are asked for; the rest is what is kept. */
type ReadCanon = (id: string) => Promise<Result<CanonRow[], string>>;

async function build(gameId: string, room: string | undefined, canonOf: ReadCanon, only?: ReadonlySet<Part>): Promise<void> {
  const before = state.games.get(gameId);
  const quiet = before?.done === true && !before.error && kept.has(gameId);
  const shut = (k: Kept) => { k.shut = true; put(gameId, { at: Date.now(), ...health(gameId, k) }); changed(); };
  const was = quiet ? kept.get(gameId) : undefined;
  let source = was?.source, l0 = was?.l0;
  if (was?.source.fresh) {
    // Read again, a held model must be the server's word, not the copy in the page.
    if (!only) {
      const r = await was.source.fresh.l0(gameId);
      if (!r.ok) { shut(was); return; }
      l0 = r.data;
    }
  } else {
    const picked = await pickSource(gameId);
    if (!picked.ok) {
      if (was) shut(was); else { put(gameId, { done: true, error: picked.error, at: Date.now() }); changed(); }
      return;
    }
    ({ source, l0 } = picked);
  }
  if (!source || !l0) return;
  const reads = quiet ? source.fresh ?? source : source;
  const k: Kept = was ?? { source, l0, rooms: new Map(), places: {}, good: new Map(), failed: new Set(), shut: false, gen: 0, checking: false };
  Object.assign(k, { source, l0, shut: false });
  k.good.set('l0', Date.now());
  kept.set(gameId, k);
  follow(gameId);
  const ask = (p: Part) => !only || only.has(p);
  const index = new GameIndex(gameId);
  areaDocs(headOf(gameId, l0), l0, index.add);
  const rooms = [...l0.areas].sort((a, b) => Number(b.id === room) - Number(a.id === room));
  let read = 0, written = 0, next = 0;
  if (!quiet) { put(gameId, { index, of: rooms.length, read: 0, failed: 0, done: false, error: undefined }); changed(true); }

  const pages = ask('l2') ? reads.l2Index(gameId) : undefined;
  const lore = ask('lore') ? reads.lore(gameId) : undefined;
  const series = l0.series;
  if (k.canon?.series !== series?.id || !series) k.canon = undefined;
  if (!series) { k.good.delete('canon'); k.failed.delete('canon'); }
  const canon = series && (ask('canon') || !k.canon) ? canonOf(series.id) : undefined;
  const story = ask('story') ? reads.story?.(gameId) : undefined, combat = ask('combat') ? reads.combat?.(gameId) : undefined;
  const gen = k.gen, hall = ask('hall') ? reads.hall(gameId) : undefined;
  if (pages) take(k, 'l2', await pages, (v) => { k.l2Index = v; });
  const l2Index = k.l2Index ?? {};
  // One room is indexed at a time, in the plan's order, whichever answers first.
  const answered = new Set<number>();
  let writing: Promise<void> = Promise.resolve();
  const write = () => {
    writing = writing.then(async () => {
      while (answered.has(written)) {
        const c = k.rooms.get(rooms[written++].id);
        if (c) await sliced(fill(index, { l0, l1: [c], l2Index }));
        read++;
        if (!quiet) { put(gameId, { read, failed: k.failed.size }); changed(); }
      }
    });
    return writing;
  };
  const reader = async () => {
    while (next < rooms.length) {
      const i = next++, id = rooms[i].id, part = `room:${id}`;
      if (ask(part) || !k.rooms.has(id)) {
        const r = await reads.l1(gameId, id).catch((e: unknown) => ({ ok: false as const, error: String(e) }));
        take(k, part, r, (v) => { if (v === undefined) k.rooms.delete(id); else k.rooms.set(id, v); });
      }
      answered.add(i);
      void write();
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, reader));
  await write();
  if (lore) take(k, 'lore', await lore, (v) => { k.lore = v; });
  if (story) take(k, 'story', await story, (v) => { k.places.story = Boolean(v); });
  if (combat) take(k, 'combat', await combat, (v) => { k.places.combat = Boolean(v?.results.length); });
  const hr = await hall;
  // Asked before a write, it says nothing about now: the write's own read does.
  if (hr && k.gen === gen) { take(k, 'hall', hr, (v) => { k.hall = v; }); if (hr.ok) k.checking = false; }
  await sliced(fill(index, { l0, l2Index, places: k.places, ...(k.lore ? { lore: k.lore } : {}) }));
  if (canon && series) take(k, 'canon', await canon, (rows) => { k.canon = rows ? { series: series.id, rows } : undefined; });
  if (series && k.canon) await sliced(canonDocs(headOf(gameId, l0), series, k.canon.rows, index.add));
  k.index = undefined;
  putHall(gameId, k, index);
  const at = only && before ? before.at : Date.now();
  put(gameId, { index, of: rooms.length, read: rooms.length, done: true, error: undefined, at: k.gen === gen ? at : 0, ...health(gameId, k) });
  changed();
}

async function load(gameId: string, canonOf: ReadCanon, room?: string): Promise<void> {
  if (running.has(gameId)) return;
  const have = state.games.get(gameId), k = kept.get(gameId);
  let only: ReadonlySet<Part> | undefined;
  if (have?.done && !have.error && k) {
    // What this visit recorded since counts at once.
    put(gameId, { waits: waitsOf(gameId, k) });
    changed();
    if (Date.now() - have.at < STALE_MS) {
      if (!k.failed.size && !k.shut) return;
      if (!k.shut) only = new Set(k.failed);
    }
  }
  running.add(gameId);
  try { await build(gameId, room, canonOf, only); } catch (e) {
    put(gameId, { index: null, read: 0, of: 0, done: true, failed: 0, error: e instanceof Error ? e.message : String(e), at: Date.now() });
    changed();
  } finally { running.delete(gameId); }
}

/** The other games are read one after another, also when Find is opened again while one is on its way. */
let others: Promise<void> = Promise.resolve();

/** Starts (or refreshes) the index of these games, the first one first. A game that could not be read is asked for again. */
export async function loadFind(games: readonly string[], room?: string): Promise<void> {
  const asks = new Map<string, ReturnType<ReadCanon>>();
  const canonOf: ReadCanon = (id) => {
    const held = asks.get(id);
    if (held) return held;
    const pending = readCanonRows(id, {}).then(
      (data) => ({ ok: true as const, data }),
      (error: unknown) => ({ ok: false as const, error: String(error) }),
    );
    asks.set(id, pending);
    return pending;
  };
  const [open, ...rest] = games;
  if (open) await load(open, canonOf, room);
  for (const id of rest) await (others = others.then(() => load(id, canonOf)));
}
