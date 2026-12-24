'use client';

/**
 * Which production step a record shows, kept in the address (`step=`, see `lib/floor/url`): a reload and a shared link
 * open the same step. Walking the rail stays one place, so it replaces the entry and Back still leaves the record. What
 * was chosen on the step left behind is chosen no more.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { STEP_PARAM, stepSlug, withPart, withStep } from '@/lib/floor/url';
import { NAV_EVENT } from '../../shell/route';

function subscribe(cb: () => void): () => void {
  window.addEventListener('popstate', cb);
  window.addEventListener(NAV_EVENT, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(NAV_EVENT, cb); };
}
const readStep = () => new URLSearchParams(window.location.search).get(STEP_PARAM) ?? '';

/** The index of the shown step (-1: the record itself) and the way to another. */
export function useStep(names: readonly string[]): [number, (i: number) => void] {
  const slug = useSyncExternalStore(subscribe, readStep, () => '');
  const at = slug ? names.findIndex((n) => stepSlug(n) === slug) : -1;
  const go = useCallback((i: number) => {
    const next = withPart(withStep(window.location.search, names[i] ?? null), null);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${next}${window.location.hash}`);
    window.dispatchEvent(new Event(NAV_EVENT));
  }, [names]);
  return [at, go];
}
