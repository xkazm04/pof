'use client';
import { useEffect, useRef } from 'react';
import type { LabView } from './useLabPrefs';

/**
 * A view change can take the control that had the focus with it: the Floor Plan brings a header of its own, so the
 * "Studio" that was pressed is gone with the plan. The focus then goes to the switch of the view on show, or to the
 * view itself, instead of to the top of the page. A page nobody has touched yet keeps its focus where it is.
 */
export function useViewFocus(view: LabView): void {
  const last = useRef<Element | null>(null);
  const was = useRef(view);
  useEffect(() => {
    const note = (e: FocusEvent) => { last.current = e.target instanceof Element ? e.target : null; };
    document.addEventListener('focusin', note);
    return () => document.removeEventListener('focusin', note);
  }, []);
  useEffect(() => {
    if (was.current === view) return;
    was.current = view;
    const here = document.activeElement;
    if ((here && here !== document.body) || !last.current || last.current.isConnected) return;
    const next = document.querySelector<HTMLElement>(`[data-testid="lab-view-${view}"]`) ?? document.getElementById('lab-view');
    next?.focus({ preventScroll: true });
  }, [view]);
}
