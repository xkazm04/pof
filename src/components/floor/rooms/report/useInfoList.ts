'use client';

/**
 * The list state of a room that is not a Punchcard (decisions, tech, spend, economy), in the same address grammar as
 * the tables' (`model/listUrl`): the search and the room's one filter are read when the room opens and written a
 * moment after they change, and the row the reader opened is focused at its old offset on the way back. The state
 * itself stays with the room (`RoomBody` owns the search and the mast's filter); this only joins it to the address.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';
import { listOwner, readList, readPlace, withPlace, writeList, type Place } from '../model/listUrl';
import type { PunchView } from '../model/view';

const PLAIN: PunchView = { q: '', filter: {}, mode: 'entries', order: '', page: 0, sel: null, pattern: null, act: null, show: 'all' };
const search = () => window.location.search;
const viewOf = (q: string, key: string, value: string): PunchView => ({ ...PLAIN, q, filter: value ? { [key]: value } : {} });

function writeAddress(next: string, state: unknown = window.history.state): void {
  if (next === search().replace(/^\?/, '') && state === window.history.state) return;
  window.history.replaceState(state, '', `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`);
}

export interface InfoListState {
  node: string;
  root: RefObject<HTMLElement | null>;
  q: string;
  onQuery: (q: string) => void;
  /** The room's one filter: its name in the address, its value (`''` = none). */
  filterKey: string;
  filter: string;
  onFilter: (v: string) => void;
}

const rowsOf = (root: HTMLElement | null) => [...(root?.querySelectorAll<HTMLElement>('[data-key]') ?? [])];
const boxOf = (el: Element | undefined) => el?.closest<HTMLElement>('[data-role="l1-scroller"]') ?? null;

function land(root: HTMLElement | null, place: Place): void {
  const row = rowsOf(root).find((x) => x.dataset.key === place.id);
  const box = boxOf(row);
  if (box) box.scrollTop = place.top;
  row?.focus({ preventScroll: true });
}

/** Returns `leave(key)`: called as a row opens its record, it writes the list and the row into the entry Back returns to. */
export function useInfoList(p: InfoListState): (key: string) => void {
  const live = useRef(p);
  useEffect(() => { live.current = p; });
  const { node, q, filterKey, filter } = p;
  const [asked] = useState(() => (typeof window === 'undefined' ? null : readList(search(), node, PLAIN)));

  // Before the first paint, so the unfiltered list never flashes.
  const read = useRef(false);
  useLayoutEffect(() => {
    if (read.current || !asked) return;
    read.current = true;
    const { onQuery, onFilter } = live.current;
    if (asked.q) onQuery(asked.q);
    const v = asked.filter[filterKey];
    if (v) onFilter(v);
  }, [asked, filterKey]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      const owner = listOwner(search());
      if (owner === node || owner === null) return undefined;
    }
    const t = window.setTimeout(() => writeAddress(writeList(search(), node, viewOf(q, filterKey, filter), PLAIN)), UI_TIMEOUTS.textEditDebounce);
    return () => window.clearTimeout(t);
  }, [node, q, filterKey, filter]);

  // Back from a record: once the list reads as it did, the same offset and the same row. The shell keeps a room behind
  // the record it opened and only hides it, which ends its effects: so this is asked again each time the room shows.
  const landed = useRef(false);
  useLayoutEffect(() => () => { landed.current = false; }, []);
  useLayoutEffect(() => {
    if (landed.current) return;
    const place = readPlace(window.history.state, node);
    const list = readList(search(), node, PLAIN);
    if (q !== list.q || filter !== (list.filter[filterKey] ?? '')) return;
    landed.current = true;
    if (place) land(live.current.root.current, place);
  }, [node, q, filterKey, filter]);

  return useCallback((key: string) => {
    const { node: n, root, q: text, filterKey: k, filter: v } = live.current;
    const row = rowsOf(root.current).find((x) => x.dataset.key === key);
    writeAddress(writeList(search(), n, viewOf(text, k, v), PLAIN), withPlace(window.history.state, { node: n, id: key, top: boxOf(row)?.scrollTop ?? 0 }));
  }, []);
}

/** A row that takes the focus comes into view (Home and End move the focus without scrolling). */
export const showFocused = (e: { target: EventTarget }): void => {
  if (e.target instanceof HTMLElement && e.target.matches('[data-pick]') && typeof e.target.scrollIntoView === 'function') e.target.scrollIntoView({ block: 'nearest' });
};
