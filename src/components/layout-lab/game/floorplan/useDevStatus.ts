'use client';

/**
 * Development only: two query flags on the Floor Plan page that let the owner see the content at a depth or in a shape
 * the live status does not hold yet.
 *  - `?fixture=deep`: the plan drawn from a SYNTHETIC projection of the game about eight months in (`dev/deepFixture`);
 *    clicks are off, a banner says the numbers are invented.
 *  - `?views=preview`: the live status with the views the game's agent WOULD write under the current guide
 *    (`dev/previewViews`), applied in the page only (nothing is stored).
 * In a production build `process.env.NODE_ENV` is the literal "production", so both branches are dead code and the
 * dev modules are never imported.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';

export interface DevFlags { deep: boolean; preview: boolean }

const OFF: DevFlags = { deep: false, preview: false };
const noSubscribe = () => () => {};
const readSearch = () => window.location.search;
const serverSearch = () => '';

export function useDevFlags(): DevFlags {
  const search = useSyncExternalStore(noSubscribe, readSearch, serverSearch);
  if (process.env.NODE_ENV === 'production') return OFF;
  const q = new URLSearchParams(search);
  return { deep: q.get('fixture') === 'deep', preview: q.get('views') === 'preview' };
}

export type DevModule = typeof import('./dev/devStatus');

/** The dev module, loaded on first need (null until it has loaded, and always in production). */
export function useDevModule(on: boolean): DevModule | null {
  const [mod, setMod] = useState<DevModule | null>(null);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      if (!on || mod) return;
      let live = true;
      void import('./dev/devStatus').then((m) => { if (live) setMod(m); });
      return () => { live = false; };
    }
  }, [on, mod]);
  return mod;
}
