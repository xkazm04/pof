'use client';

/**
 * The room's pointer hint (the prototype's `data-hint` + `#hint`, Q0 C13): any element inside the room with a
 * `data-hint` shows its text beside the pointer. One element, positioned on pointer move without a React render;
 * the strip writes richer text through `show`.
 */
import { useCallback, useMemo, useRef, type PointerEvent } from 'react';
import s from './hint.module.css';

export interface HintApi {
  show: (x: number, y: number, text: string) => void;
  hide: () => void;
}

export function useHint() {
  const el = useRef<HTMLDivElement>(null);
  const show = useCallback((x: number, y: number, text: string) => {
    const h = el.current;
    if (!h) return;
    if (h.textContent !== text) h.textContent = text;
    h.hidden = false;
    const w = h.offsetWidth;
    const hh = h.offsetHeight;
    h.style.left = `${Math.max(6, Math.min(window.innerWidth - w - 8, x + 12))}px`;
    h.style.top = `${y + hh + 22 > window.innerHeight ? Math.max(4, y - hh - 12) : y + 18}px`;
  }, []);
  const hide = useCallback(() => { if (el.current) el.current.hidden = true; }, []);
  const api: HintApi = useMemo(() => ({ show, hide }), [show, hide]);
  const onPointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    const t = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-hint]') : null;
    if (t?.dataset.hint) show(e.clientX, e.clientY, t.dataset.hint);
    else if (!(e.target instanceof Element && e.target.closest('[data-scan]'))) hide();
  }, [show, hide]);
  const node = <div ref={el} className={s.hint} role="tooltip" hidden />;
  return { api, node, onPointerMove, onPointerLeave: hide, onPointerDown: hide };
}
