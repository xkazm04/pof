'use client';
import { useEffect, useRef } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { LabView, ProductionTab } from './useLabPrefs';

const byTestId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

/**
 * A view change can take the control that had the focus with it: the Floor Plan brings a header of its own, so the
 * "Studio" that was pressed is gone with the plan. The focus then goes to the switch of the view on show, or to the
 * view itself, instead of to the top of the page. The same for a page of Production: a Matrix cell opens its step and
 * is gone, so the focus goes to the step's canvas, and on the way back to the page's own tab. The old page can fade
 * out first, so this waits a moment for the control to leave. A page nobody has touched yet keeps its focus.
 */
export function useViewFocus(view: LabView, tab: ProductionTab): void {
  const last = useRef<Element | null>(null);
  const place = view === 'production' ? `${view}/${tab}` : view;
  const was = useRef({ place, view });
  useEffect(() => {
    const note = (e: FocusEvent) => { last.current = e.target instanceof Element ? e.target : null; };
    document.addEventListener('focusin', note);
    return () => document.removeEventListener('focusin', note);
  }, []);
  useEffect(() => {
    if (was.current.place === place) return;
    const samePart = was.current.view === view;
    was.current = { place, view };
    const left = last.current;
    if (!left) return;
    const target = () => (view === 'cockpit' ? document.getElementById('lab-view')
      : !samePart ? byTestId(`lab-view-${view}`)
        : tab === 'catalogs' ? document.getElementById('lab-canvas') : byTestId(`lab-production-${tab}`));
    /** True when there is nothing more to wait for. */
    const settle = (): boolean => {
      if (last.current !== left) return true; // the owner went on
      if (left.isConnected) return false;
      const next = target();
      next?.focus({ preventScroll: true });
      return !!next;
    };
    if (settle()) return;
    const watch = new MutationObserver(() => { if (settle()) watch.disconnect(); });
    watch.observe(document.body, { childList: true, subtree: true });
    const stop = setTimeout(() => watch.disconnect(), UI_TIMEOUTS.viewFocusWait);
    return () => { watch.disconnect(); clearTimeout(stop); };
  }, [place, view, tab]);
}
