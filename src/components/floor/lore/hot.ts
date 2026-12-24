/**
 * What the pointer or the grid cursor is on, outside React state: moving across the board re-renders the caption, the
 * header strip and one column band, never the rows (measured before: every column crossed re-rendered the board).
 */
import { useSyncExternalStore } from 'react';
import type { Sec } from '@/lib/floor/lore/model';

export interface HotAt {
  /** The event column (-1: none). */
  col: number;
  /** A facet cell: the row and its facet key. */
  facet: { n: number; k: string } | null;
  /** A column heading: its section and facet key. */
  head: { sec: Sec; k: string } | null;
  /** A part of the story, by its heading. */
  act: string | null;
  /** The row whose story line the pointer is on (-1: none, or the header strips). */
  row: number;
}
export interface HotStore {
  get(): HotAt;
  /** An event column, on a row's line or on the strips. */
  set(col: number, row?: number): void;
  facet(n: number, k: string): void;
  head(sec: Sec, k: string): void;
  act(act: string): void;
  subscribe(cb: () => void): () => void;
}

const NONE: HotAt = { col: -1, facet: null, head: null, act: null, row: -1 };
const same = (x: HotAt, y: HotAt) => x.col === y.col && x.row === y.row && x.act === y.act && x.facet?.n === y.facet?.n && x.facet?.k === y.facet?.k && x.head?.sec === y.head?.sec && x.head?.k === y.head?.k;

export function createHot(): HotStore {
  let at = NONE;
  const subs = new Set<() => void>();
  const put = (next: HotAt) => {
    if (same(at, next)) return;
    at = next;
    subs.forEach((f) => f());
  };
  return {
    get: () => at,
    set: (col, row = -1) => put(col < 0 ? NONE : { ...NONE, col, row }),
    facet: (n, k) => put({ ...NONE, facet: { n, k } }),
    head: (sec, k) => put({ ...NONE, head: { sec, k } }),
    act: (act) => put({ ...NONE, act }),
    subscribe(cb) { subs.add(cb); return () => { subs.delete(cb); }; },
  };
}

const none = () => NONE;
export const useHot = (h: HotStore): HotAt => useSyncExternalStore(h.subscribe, h.get, none);
/** Only the event column: a component that draws columns does not render again for a cell or another row. */
export const useHotCol = (h: HotStore): number => useSyncExternalStore(h.subscribe, () => h.get().col, () => -1);
