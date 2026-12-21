'use client';

/**
 * `fp=2` in the address: the cockpit renders the new Floor Plan (port WP0) instead of the old one. Kept apart from
 * `FloorApp` so reading the flag never loads the Floor Plan's chunk.
 */
import { useSyncExternalStore } from 'react';
import { wantsFloorV2 } from '@/lib/floor/url';

const EVENTS = ['popstate', 'pof:room-change'] as const;

function subscribe(cb: () => void): () => void {
  for (const e of EVENTS) window.addEventListener(e, cb);
  return () => { for (const e of EVENTS) window.removeEventListener(e, cb); };
}

export function useFloorV2(): boolean {
  return useSyncExternalStore(subscribe, () => wantsFloorV2(window.location.search), () => false);
}
