'use client';

/**
 * The plan's zoom level and ratio, outside React state: a zoom changes only the footer that reads it, never the root
 * and the layers under it.
 */
import { useSyncExternalStore } from 'react';
import type { Level } from '../plan/geometry';

export interface PlanZoom { level: Level; ratio: number }
export interface ZoomStore {
  get: () => PlanZoom;
  set: (next: Partial<PlanZoom>) => void;
  subscribe: (cb: () => void) => () => void;
}

export function createZoomStore(): ZoomStore {
  let value: PlanZoom = { level: 'plan', ratio: 1 };
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      const v = { ...value, ...next };
      if (v.level === value.level && v.ratio === value.ratio) return;
      value = v;
      for (const s of subs) s();
    },
    subscribe: (cb) => { subs.add(cb); return () => { subs.delete(cb); }; },
  };
}

export const useZoom = (store: ZoomStore): PlanZoom => useSyncExternalStore(store.subscribe, store.get, store.get);
