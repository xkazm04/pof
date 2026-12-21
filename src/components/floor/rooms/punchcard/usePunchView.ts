'use client';

/**
 * The Punchcard's state and its derivation. The search text is deferred, so typing never waits for a pass over a
 * large room; the derivation is memoised on the index and the view, and the table renders one page. The state is
 * read from the address when the room opens and written back a moment after it changes (`model/listUrl`), so Back
 * from a record, a reload and a shared link return to the same list.
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { FloorL1 } from '@/lib/floor/types';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { Entry, Filters, RoomIndex } from '../model/catalog';
import { deriveView, initialView, locate as locateView, pageOf, type Derived, type Mode, type Order, type PunchView, type Show } from '../model/view';
import { dropList, listOwner, readList, readPlace, withoutPlace, withPlace, writeList, type Place } from '../model/listUrl';
import { picturePreference, rememberPicturePreference } from '../model/preference';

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
  /** Every filter, pattern and coverage choice off; the search stays. */
  clearFilters: () => void;
  /** A column heading: its order, reversed, then the source order again. */
  cycleOrder: (key: string) => void;
  toggleSel: (id: string) => void;
  choosePattern: (sig: string | null) => void;
  chooseAct: (act: string | null) => void;
  showAll: () => void;
  reset: () => void;
  locate: (d: Entry) => void;
  /** Anything narrows the list (shows Reset). */
  narrowed: boolean;
  /** Where the reader was when a record opened from this list, once, on the way back. */
  place: Place | null;
  /** Called as a record opens: writes the list and the row into the entry Back returns to. */
  leave: (id: string, top: number) => void;
}

const search = () => (typeof window === 'undefined' ? '' : window.location.search);

function writeAddress(next: string, state: unknown = window.history.state): void {
  const now = window.location.search.replace(/^\?/, '');
  if (next === now && state === window.history.state) return;
  window.history.replaceState(state, '', `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`);
}

/** `guest`: this list is its room's second view, so the address always names it. */
export function usePunchView(idx: RoomIndex, kind: FloorL1['kindHint'], node: string, guest = false): PunchApi {
  const def = useMemo<PunchView>(() => {
    const v = initialView(idx, kind);
    return v.mode === 'pictures' && picturePreference() === 'table' ? { ...v, mode: 'entries' } : v;
  }, [idx, kind]);
  const [view, setView] = useState<PunchView>(() => readList(search(), node, def));
  const [place] = useState<Place | null>(() => (typeof window === 'undefined' ? null : readPlace(window.history.state, node)));
  const q = useDeferredValue(view.q);
  const derived = useMemo(() => deriveView(idx, { ...view, q }), [idx, view, q]);
  const shown = useMemo(
    () => (view.mode === 'patterns' ? pageOf(derived.patterns, derived.page) : pageOf(derived.visible, derived.page)),
    [view.mode, derived],
  );

  const live = useRef({ view, def });
  useEffect(() => { live.current = { view, def }; });
  const first = useRef(true);
  /** The address of the room this list lives in (a record's address continues it). */
  const home = useRef('');
  useEffect(() => { home.current = (new URLSearchParams(search()).get('at') ?? '').split('/')[0]; }, []);
  useEffect(() => {
    // The first pass only clears parameters another room left behind; after that a change is written once it settles.
    if (first.current) {
      first.current = false;
      const owner = listOwner(search());
      if (owner === node || (owner === null && !guest)) return undefined;
    }
    const t = window.setTimeout(() => writeAddress(writeList(search(), node, view, def, guest)), UI_TIMEOUTS.textEditDebounce);
    return () => window.clearTimeout(t);
  }, [node, view, def, guest]);
  useEffect(() => () => {
    // Left for somewhere that is not a record of this room: its list state does not follow.
    const at = new URLSearchParams(search()).get('at') ?? '';
    if (at === home.current || at.startsWith(`${home.current}/`)) return;
    if (listOwner(search()) === node || readPlace(window.history.state, node)) writeAddress(dropList(search()), withoutPlace(window.history.state));
  }, [node]);

  const api = useMemo(() => {
    const base = (v: PunchView): PunchView => ({ ...v, page: 0, sel: null });
    /** Narrowing a story room's acts lists its records. */
    const list = (v: PunchView): Mode => (v.mode === 'acts' || v.mode === 'patterns' ? 'entries' : v.mode);
    return {
      setQuery: (text: string) => setView((v) => ({ ...base(v), q: text, show: 'all', mode: text ? list(v) : def.mode === 'acts' && !v.act ? 'acts' : v.mode })),
      setShow: (show: Show) => setView((v) => ({ ...base(v), show, mode: show !== 'all' && v.mode === 'acts' ? 'entries' : v.mode })),
      setOrder: (order: Order) => setView((v) => ({ ...base(v), order, mode: v.mode === 'acts' ? 'entries' : v.mode })),
      setMode: (mode: Mode) => {
        if (mode === 'pictures' || (mode === 'entries' && initialView(idx, kind).mode === 'pictures')) rememberPicturePreference(mode === 'pictures' ? 'pictures' : 'table');
        setView((v) => (mode === 'acts' ? { ...def, mode, show: 'all' } : { ...base(v), mode }));
      },
      setPage: (page: number) => setView((v) => ({ ...v, page, sel: null })),
      setFilters: (filter: Filters) => setView((v) => ({ ...base(v), filter, show: 'all', mode: list(v) })),
      removeFilter: (k: string) => setView((v) => {
        const filter = { ...v.filter };
        delete filter[k];
        return { ...base(v), filter };
      }),
      clearFilters: () => setView((v) => ({ ...base(v), filter: {}, pattern: null, show: 'all' })),
      cycleOrder: (key: string) => setView((v) => ({ ...base(v), order: v.order === key ? `-${key}` : v.order === `-${key}` ? def.order : key })),
      toggleSel: (id: string) => setView((v) => ({ ...v, sel: v.sel === id ? null : id })),
      choosePattern: (sig: string | null) => setView((v) => ({ ...base(v), mode: 'entries', pattern: sig, ...(sig ? { show: 'all' as const } : {}) })),
      chooseAct: (act: string | null) => setView(() => ({ ...def, act, show: 'all', mode: act ? 'entries' : def.mode })),
      showAll: () => setView((v) => ({ ...v, show: 'all', page: 0 })),
      reset: () => setView((v) => ({ ...def, show: 'all', mode: v.mode === 'patterns' ? def.mode : v.mode })),
      locate: (d: Entry) => setView(() => locateView(idx, kind, d)),
    };
  }, [def, idx, kind]);

  const leave = useCallback((id: string, top: number) => {
    const { view: v, def: d } = live.current;
    writeAddress(writeList(search(), node, v, d, guest), withPlace(window.history.state, { node, id, top }));
  }, [node, guest]);

  const narrowed = Boolean(view.q || view.pattern || Object.keys(view.filter).length || (view.show !== 'all' && view.show !== def.show));
  return { view, derived, shown, narrowed, place, leave, ...api };
}
