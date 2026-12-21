/**
 * What the pointer or the grid cursor is on, outside React state: moving across the board re-renders the caption, the
 * header strip and one column band, never the rows (measured before: every column crossed re-rendered the board).
 */
import { useSyncExternalStore } from 'react';

export interface HotAt {
  /** The event column (-1: none). */
  col: number;
  /** A facet cell under the pointer: the row and its facet key. */
  facet: { n: number; k: string } | null;
}
export interface HotStore {
  get(): HotAt;
  set(col: number, facet?: { n: number; k: string } | null): void;
  subscribe(cb: () => void): () => void;
}

const NONE: HotAt = { col: -1, facet: null };

export function createHot(): HotStore {
  let at = NONE;
  const subs = new Set<() => void>();
  return {
    get: () => at,
    set(col, facet = null) {
      if (at.col === col && at.facet?.n === facet?.n && at.facet?.k === facet?.k) return;
      at = col < 0 && !facet ? NONE : { col, facet };
      subs.forEach((f) => f());
    },
    subscribe(cb) { subs.add(cb); return () => { subs.delete(cb); }; },
  };
}

const none = () => NONE;
export const useHot = (h: HotStore): HotAt => useSyncExternalStore(h.subscribe, h.get, none);
