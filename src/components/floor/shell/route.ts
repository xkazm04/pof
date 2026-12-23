'use client';

/**
 * The Floor Plan's ONE history model (Q0 risk 2): the address's `at` is the truth for which layer shows, read through
 * `@/lib/floor/url` (never parsed here). Opening a deeper layer PUSHES one entry; Esc and the browser's Back both walk
 * back one layer: Back pops the entry; Esc pops it when this session pushed it, else REPLACES it with the parent layer
 * (a deep link arrival has nothing of ours to pop). Going sideways to another room by a click pushes too, so Back returns to
 * the room before; `[` and `]` replace, being one place however many steps they take. Every other parameter of the address is kept.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { STEP_PARAM, decodeAt, encodeAt, type FloorAt } from '@/lib/floor/url';
import { withoutPlace } from '../rooms/model/listUrl';
import { keepList, withList } from './listMemory';

export const NAV_EVENT = 'pof:floor-nav';
const DEPTH = 'floorDepth';
/** The place the entry was pushed from (`''` = the plan), so a named way back knows whether Back leads there. */
const FROM = 'floorFrom';

/** Calls back when the address changes: Back, Forward, or a move of our own. */
export function subscribePlace(cb: () => void): () => void {
  window.addEventListener('popstate', cb);
  window.addEventListener(NAV_EVENT, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(NAV_EVENT, cb); };
}
const readAt = () => new URLSearchParams(window.location.search).get('at') ?? '';

/** The layer the address names (`plan` for none or for an `at` that does not parse). */
export function useFloorAt(): FloorAt {
  const raw = useSyncExternalStore(subscribePlace, readAt, () => '');
  return useMemo(() => {
    const r = decodeAt(raw || null);
    return r.ok ? r.data : { layer: 'plan' };
  }, [raw]);
}

/** The current address with `at` set (or removed for the plan); `/` and `:` stay readable. A step belongs to the record left behind. */
export function hrefWithAt(at: FloorAt, href = window.location.href): string {
  const url = new URL(href);
  url.searchParams.delete('at');
  url.searchParams.delete(STEP_PARAM);
  const enc = encodeAt(at);
  const rest = url.searchParams.toString();
  const query = [rest, enc === null ? '' : `at=${enc}`].filter(Boolean).join('&');
  return `${url.pathname}${query ? `?${query}` : ''}${url.hash}`;
}

const depth = (): number => {
  const st: unknown = window.history.state;
  if (st && typeof st === 'object' && DEPTH in st) {
    const d = (st as Record<string, unknown>)[DEPTH];
    return typeof d === 'number' ? d : 0;
  }
  return 0;
};

const roomOf = (at: FloorAt): string | null => (at.layer === 'room' || at.layer === 'item' ? at.room : null);

export function navigate(at: FloorAt, mode: 'push' | 'replace' = 'push'): void {
  const from = readAt(), was = decodeAt(from || null), room = roomOf(at), left = was.ok ? roomOf(was.data) : null;
  let href = hrefWithAt(at);
  let prev: unknown = window.history.state;
  if (left !== room) {
    // Another room: the one left behind keeps its list for later, the one entered gets back its own.
    if (left) keepList(window.location.search, left);
    const url = new URL(window.location.href);
    url.search = withList(url.search, room);
    href = hrefWithAt(at, url.href);
    prev = withoutPlace(prev);
  }
  const base = prev && typeof prev === 'object' ? { ...(prev as Record<string, unknown>) } : {};
  if (mode === 'push') window.history.pushState({ ...base, [DEPTH]: depth() + 1, [FROM]: from }, '', href);
  else window.history.replaceState({ ...base, [DEPTH]: depth() }, '', href);
  window.dispatchEvent(new Event(NAV_EVENT));
}

/** One layer back: pop our own entry, or replace a deep-link arrival with the parent layer. */
export function navigateBack(parent: FloorAt): void {
  if (depth() > 0) window.history.back();
  else navigate(parent, 'replace');
}

/**
 * To a NAMED place above the open one (a button that carries the room's name): Back when the entry before this one is
 * that place, else this entry becomes it. After a link from one record to another, Back leads to the first record;
 * the button still leads to the room it names.
 */
export function navigateUp(to: FloorAt): void {
  const st: unknown = window.history.state;
  const from = st && typeof st === 'object' && FROM in st ? (st as Record<string, unknown>)[FROM] : null;
  if (depth() > 0 && from === (encodeAt(to) ?? '')) window.history.back();
  else navigate(to, 'replace');
}

/** The layer above a place: item -> room -> plan; the Hall -> plan. */
export function parentOf(at: FloorAt): FloorAt {
  if (at.layer === 'item') return { layer: 'room', room: at.room };
  return { layer: 'plan' };
}
