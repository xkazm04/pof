'use client';

/**
 * The Floor Plan's ONE history model (Q0 risk 2): the address's `at` is the truth for which layer shows, read through
 * `@/lib/floor/url` (never parsed here). Opening a deeper layer PUSHES one entry; Esc and the browser's Back both walk
 * back one layer: Back pops the entry; Esc pops it when this session pushed it, else REPLACES it with the parent layer
 * (a deep link arrival has nothing of ours to pop). Every other parameter of the cockpit address is kept.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { decodeAt, encodeAt, type FloorAt } from '@/lib/floor/url';

export const NAV_EVENT = 'pof:floor-nav';
const DEPTH = 'floorDepth';

function subscribe(cb: () => void): () => void {
  window.addEventListener('popstate', cb);
  window.addEventListener(NAV_EVENT, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(NAV_EVENT, cb); };
}
const readAt = () => new URLSearchParams(window.location.search).get('at') ?? '';

/** The layer the address names (`plan` for none or for an `at` that does not parse). */
export function useFloorAt(): FloorAt {
  const raw = useSyncExternalStore(subscribe, readAt, () => '');
  return useMemo(() => {
    const r = decodeAt(raw || null);
    return r.ok ? r.data : { layer: 'plan' };
  }, [raw]);
}

/** The current address with `at` set (or removed for the plan); `/` and `:` stay readable. */
export function hrefWithAt(at: FloorAt, href = window.location.href): string {
  const url = new URL(href);
  url.searchParams.delete('at');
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

export function navigate(at: FloorAt, mode: 'push' | 'replace' = 'push'): void {
  const href = hrefWithAt(at);
  const prev: unknown = window.history.state;
  const base = prev && typeof prev === 'object' ? { ...(prev as Record<string, unknown>) } : {};
  if (mode === 'push') window.history.pushState({ ...base, [DEPTH]: depth() + 1 }, '', href);
  else window.history.replaceState({ ...base, [DEPTH]: depth() }, '', href);
  window.dispatchEvent(new Event(NAV_EVENT));
}

/** One layer back: pop our own entry, or replace a deep-link arrival with the parent layer. */
export function navigateBack(parent: FloorAt): void {
  if (depth() > 0) window.history.back();
  else navigate(parent, 'replace');
}

/** The layer above a place: item -> room -> plan; the Hall -> plan. */
export function parentOf(at: FloorAt): FloorAt {
  if (at.layer === 'item') return { layer: 'room', room: at.room };
  return { layer: 'plan' };
}
