'use client';

/**
 * The session cache behind `apiSource` (one per page load, in memory only): in-flight dedupe, stale-while-revalidate
 * and explicit invalidation. No React here; `./floorSource` gives it the routes, `./live` the refresh signals.
 *
 * What a read answers:
 *  - nothing cached, or invalidated: the network's answer (every caller of one key shares one request);
 *  - cached and checked within `FRESH_MS`: the cached value, no request (a double effect or two surfaces cost one read);
 *  - cached and older: the cached value at once, and one conditional request behind it (`If-None-Match`; the server
 *    answers 304 when the model did not change). When it did change the listeners of that game are told;
 *  - `verify`: never the cached value unless the server confirmed it within `FRESH_MS` and nothing was written since (the
 *    Hall: what waits for the owner is never guessed). Its four readers all hear of one change, and share one answer.
 *
 * A read that fails never empties what is held; it is remembered (`failures`) until that model is read again, so the
 * page can say that it may be old. A 404 is not such a failure: the model is gone, not unread.
 *
 * Writes: `invalidate(gameId)` marks everything held for the game stale and voids the requests already in flight, so
 * an answer read before the write can never be served after it. The old value stays readable through `peek` (marked
 * `stale`) so a surface can keep its picture until the new one lands. A failed read is never cached.
 *
 * Listeners hear the url that changed when a surface may be showing the old value (it was handed out while the check
 * ran, or the read was a `refresh`), never when the reader waited for the answer itself: a model that differs on every
 * read (the Hall's ages) would otherwise re-read itself for ever.
 */
import type { Result } from '@/types/result';

/** A value checked this recently is not checked again (covers React's double effects and sibling surfaces). */
export const FRESH_MS = 2000;
/** Most entries held; the least recently used ones go first. */
export const MAX_ENTRIES = 240;

/** What the transport answers: a new value with its tag, "unchanged since `tag`", or why it failed. */
export type Fetched = { status: 'ok'; data: unknown; tag?: string } | { status: 'same' } | { status: 'error'; error: string; code?: number };
export type Fetcher = (url: string, tag: string | undefined, signal?: AbortSignal) => Promise<Fetched>;

type CacheResult = Result<unknown, string> & { gone?: true };

interface Flight { gen: number; tell: boolean; stop: AbortController; promise: Promise<CacheResult> }
interface Entry { gameId: string; url: string; held?: { data: unknown }; tag?: string; checkedAt: number; stale: boolean; gen: number; flight?: Flight; failed?: { error: string; at: number } }

/** A model that could not be read: since when, and when it was last read (0 = never). */
export interface ReadFailure { url: string; error: string; failedAt: number; checkedAt: number; held: boolean }

export interface ReadOpts {
  /** Wait for the server's word when the held value was not confirmed just now. */
  verify?: boolean;
  /** The server may have moved on (a status event, the tab came back): wait for its word and tell the listeners. */
  refresh?: boolean;
}

export interface FloorCache {
  read(gameId: string, url: string, opts?: ReadOpts): Promise<CacheResult>;
  /** What is held now, without a request; `stale` = invalidated and not re-read yet. */
  peek(url: string): { data: unknown; stale: boolean } | undefined;
  /** A write happened: nothing held for the game (every game when omitted) is served again unchecked. */
  invalidate(gameId?: string): void;
  /** Gives up every read still on its way and asks anew; whoever waits gets the new answer, never the old one. */
  retry(): void;
  /** Called with the url of a value that changed, or with nothing after an `invalidate`. */
  subscribe(gameId: string, cb: (url?: string) => void): () => void;
  /** The game's models whose last read failed. */
  failures(gameId: string): ReadFailure[];
  /** Called when a model started to fail or was read again. */
  subscribeFailures(gameId: string, cb: () => void): () => void;
}

/** When each model was last confirmed by the server (a new value, or "unchanged"); a failed read does not move it. */
const checks = new Map<string, number>();
const checkListeners = new Set<() => void>();
export const lastChecked = (url: string): number | undefined => checks.get(url);
export function subscribeChecks(cb: () => void): () => void {
  checkListeners.add(cb);
  return () => { checkListeners.delete(cb); };
}
function noteCheck(url: string, at: number): void {
  checks.set(url, at);
  for (const cb of [...checkListeners]) cb();
}

export function createFloorCache(fetcher: Fetcher, now: () => number = () => Date.now(), max = MAX_ENTRIES): FloorCache {
  const entries = new Map<string, Entry>();
  const listeners = new Map<string, Set<(url?: string) => void>>();
  const tell = (gameId: string, url?: string) => { for (const cb of [...(listeners.get(gameId) ?? [])]) cb(url); };
  const watchers = new Map<string, Set<() => void>>();
  /** Keeps what the last answer said about an entry's health. */
  function mark(e: Entry, got: Fetched): void {
    const was = e.failed;
    e.failed = got.status === 'error' && got.code !== 404 ? { error: got.error, at: was?.at ?? now() } : undefined;
    if (!was !== !e.failed || was?.error !== e.failed?.error) for (const cb of [...(watchers.get(e.gameId) ?? [])]) cb();
  }

  /** The entry, moved to the young end; the oldest idle ones leave past `max`. */
  function entryOf(gameId: string, url: string): Entry {
    const hit = entries.get(url);
    const e = hit ?? { gameId, url, checkedAt: 0, stale: false, gen: 0 };
    if (hit) entries.delete(url);
    entries.set(url, e);
    if (entries.size > max) for (const [k, x] of entries) { if (entries.size <= max) break; if (!x.flight && x !== e) entries.delete(k); }
    return e;
  }

  function load(e: Entry, telling: boolean): Promise<CacheResult> {
    if (e.flight && e.flight.gen === e.gen) { e.flight.tell ||= telling; return e.flight.promise; }
    const flight: Flight = { gen: e.gen, tell: telling, stop: new AbortController(), promise: Promise.resolve({ ok: false, error: '' }) };
    flight.promise = (async (): Promise<CacheResult> => {
      let got: Fetched;
      try { got = await fetcher(e.url, e.held ? e.tag : undefined, flight.stop.signal); } catch (x) { got = { status: 'error', error: x instanceof Error ? x.message : String(x) }; }
      if (e.flight === flight) e.flight = undefined;
      // Invalidated while it was on the way: this answer may predate the write. Read again for whoever waits.
      if (e.gen !== flight.gen) return load(e, flight.tell);
      // A first value that arrives after a failure is news to whoever went without it.
      const missed = e.failed !== undefined && e.held === undefined;
      if (got.status === 'error' && got.code === 404) {
        const wasHeld = e.held !== undefined;
        e.held = undefined;
        e.tag = undefined;
        e.checkedAt = 0;
        mark(e, got);
        if (wasHeld && flight.tell) tell(e.gameId, e.url);
        return { ok: false, error: got.error, gone: true };
      }
      mark(e, got);
      if (got.status === 'error') return { ok: false, error: got.error };
      if (got.status === 'same') {
        if (!e.held) return { ok: false, error: 'the server said "unchanged" for a value this page does not hold' };
        e.checkedAt = now(); e.stale = false;
        noteCheck(e.url, e.checkedAt);
        return { ok: true, data: e.held.data };
      }
      const changed = e.held !== undefined && !(got.tag !== undefined && got.tag === e.tag);
      if (!changed && e.held) got = { ...got, data: e.held.data };
      e.held = { data: got.data }; e.tag = got.tag; e.checkedAt = now(); e.stale = false;
      noteCheck(e.url, e.checkedAt);
      if ((changed || missed) && flight.tell) tell(e.gameId, e.url);
      return { ok: true, data: got.data };
    })();
    e.flight = flight;
    return flight.promise;
  }

  return {
    read(gameId, url, opts = {}) {
      const e = entryOf(gameId, url);
      const old = now() - e.checkedAt > FRESH_MS;
      if (!e.held || e.stale || opts.refresh || (opts.verify && (old || e.flight))) return load(e, !!opts.refresh);
      if (old) void load(e, true);
      return Promise.resolve({ ok: true, data: e.held.data });
    },
    peek(url) {
      const e = entries.get(url);
      return e?.held ? { data: e.held.data, stale: e.stale } : undefined;
    },
    retry() {
      for (const e of [...entries.values()]) {
        const old = e.flight;
        if (!old || old.gen !== e.gen) continue;
        // The same rule as a write: the old answer is void, so it can not land on the new one.
        e.gen++;
        void load(e, old.tell);
        old.stop.abort();
      }
    },
    invalidate(gameId) {
      const games = new Set<string>();
      for (const e of entries.values()) if (gameId === undefined || e.gameId === gameId) { e.gen++; e.stale = true; games.add(e.gameId); }
      for (const g of games) tell(g);
    },
    subscribe(gameId, cb) {
      const set = listeners.get(gameId) ?? new Set();
      listeners.set(gameId, set);
      set.add(cb);
      return () => { set.delete(cb); };
    },
    failures(gameId) {
      const out: ReadFailure[] = [];
      for (const e of entries.values()) if (e.gameId === gameId && e.failed) out.push({ url: e.url, error: e.failed.error, failedAt: e.failed.at, checkedAt: e.checkedAt, held: e.held !== undefined });
      return out;
    },
    subscribeFailures(gameId, cb) {
      const set = watchers.get(gameId) ?? new Set();
      watchers.set(gameId, set);
      set.add(cb);
      return () => { set.delete(cb); };
    },
  };
}
