'use client';

/**
 * The Punchcard's state and its derivation (the prototype's `room.js` `v` and its click/change handlers). The search
 * text is deferred, so typing never waits for a pass over a large room; the derivation is memoised on the index and
 * the view, and the table renders one page. A filter or a demo toggle elsewhere never resets this state (Q0 S13: D
 * wiped the room's filters).
 */
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import type { FloorL1 } from '@/lib/floor/types';
import type { Entry, Filters, RoomIndex } from '../model/catalog';
import { deriveView, initialView, locate as locateView, pageOf, type Derived, type Mode, type Order, type PunchView, type Show } from '../model/view';

export interface PunchApi {
  view: PunchView;
  derived: Derived;
  /** The rows (or patterns) on the current page. */
  shown: Entry[] | [string, Entry[]][];
  setQuery: (q: string) => void;
  setShow: (s: Show) => void;
  setOrder: (o: Order) => void;
  setMode: (m: Mode) => void;
  setPage: (p: number) => void;
  setFilters: (f: Filters) => void;
  removeFilter: (k: string) => void;
  toggleAlpha: () => void;
  toggleDensity: () => void;
  toggleSel: (id: string) => void;
  choosePattern: (sig: string | null) => void;
  chooseAct: (act: string | null) => void;
  showAll: () => void;
  reset: () => void;
  locate: (d: Entry) => void;
  /** Anything narrows the default view (shows Reset). */
  narrowed: boolean;
}

export function usePunchView(idx: RoomIndex, kind: FloorL1['kindHint']): PunchApi {
  const [view, setView] = useState<PunchView>(() => initialView(idx, kind));
  const q = useDeferredValue(view.q);
  const derived = useMemo(() => deriveView(idx, { ...view, q }), [idx, view, q]);
  const shown = useMemo(
    () => (view.mode === 'patterns' ? pageOf(derived.patterns, derived.page) : pageOf(derived.visible, derived.page)),
    [view.mode, derived],
  );
  const base = useCallback((v: PunchView): PunchView => ({ ...v, page: 0, sel: null }), []);
  const fresh = useCallback(() => initialView(idx, kind), [idx, kind]);

  const api = useMemo(() => ({
    setQuery: (text: string) => setView((v) => ({ ...base(v), q: text, show: 'all', mode: 'entries' })),
    setShow: (show: Show) => setView((v) => ({ ...base(v), show })),
    setOrder: (order: Order) => setView((v) => ({ ...base(v), order })),
    setMode: (mode: Mode) => setView((v) => ({ ...base(v), mode })),
    setPage: (page: number) => setView((v) => ({ ...v, page, sel: null })),
    setFilters: (filter: Filters) => setView((v) => ({ ...base(v), filter, show: 'all', mode: 'entries' })),
    removeFilter: (k: string) => setView((v) => {
      const filter = { ...v.filter };
      delete filter[k];
      return { ...base(v), filter };
    }),
    toggleAlpha: () => setView((v) => (v.mode === 'patterns' ? v : { ...base(v), order: v.order === 'name' ? 'source' : 'name' })),
    toggleDensity: () => setView((v) => ({ ...v, mini: !v.mini })),
    toggleSel: (id: string) => setView((v) => ({ ...v, sel: v.sel === id ? null : id })),
    choosePattern: (sig: string | null) => setView((v) => ({ ...base(v), mode: 'entries', pattern: sig, ...(sig ? { show: 'all' as const } : {}) })),
    chooseAct: (act: string | null) => setView(() => ({ ...fresh(), act })),
    showAll: () => setView((v) => ({ ...v, show: 'all', page: 0 })),
    reset: () => setView(() => ({ ...fresh(), show: 'all' })),
    locate: (d: Entry) => setView(() => locateView(idx, kind, d)),
  }), [base, fresh, idx, kind]);

  const def = fresh();
  const narrowed = Boolean(view.q || view.pattern || Object.keys(view.filter).length || (view.show !== 'all' && view.show !== def.show));
  return { view, derived, shown, narrowed, ...api };
}
