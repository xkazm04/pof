'use client';

/**
 * The room's hint: any element inside the room with a `data-hint` shows its text beside the pointer, or under itself
 * when the keyboard reaches it. One
 * element, positioned on pointer move without a React render; the strip writes its own text through `show`.
 *  - `data-hint-clip`: only when the element's text is cut off (a hint that repeats what is readable is noise);
 *  - `data-pic`: the picture at a readable size above the text, so a 30 px thumbnail can be told apart in place.
 */
import { useCallback, useMemo, useRef, type FocusEvent, type PointerEvent } from 'react';
import s from './hint.module.css';

export interface HintApi {
  show: (x: number, y: number, text: string, picture?: string) => void;
  hide: () => void;
}

/** A hint that only repeats what is readable stays silent. */
const speaks = (t: HTMLElement) => t.dataset.hintClip === undefined || t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1;

export function useHint() {
  const el = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const show = useCallback((x: number, y: number, text: string, picture?: string) => {
    const h = el.current;
    if (!h || !words.current || !img.current) return;
    if (words.current.textContent !== text) words.current.textContent = text;
    if ((img.current.getAttribute('src') ?? '') !== (picture ?? '')) {
      if (picture) img.current.setAttribute('src', picture); else img.current.removeAttribute('src');
    }
    img.current.hidden = !picture;
    h.hidden = false;
    const w = h.offsetWidth;
    const hh = h.offsetHeight;
    h.style.left = `${Math.max(6, Math.min(window.innerWidth - w - 8, x + 14))}px`;
    h.style.top = `${y + hh + 22 > window.innerHeight ? Math.max(4, y - hh - 12) : y + 18}px`;
  }, []);
  const hide = useCallback(() => { if (el.current) el.current.hidden = true; }, []);
  const api: HintApi = useMemo(() => ({ show, hide }), [show, hide]);
  const onPointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    const t = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-hint]') : null;
    if (t?.dataset.hint && speaks(t)) show(e.clientX, e.clientY, t.dataset.hint, t.dataset.pic);
    else if (!(e.target instanceof Element && e.target.closest('[data-scan]'))) hide();
  }, [show, hide]);
  /** Only a control's own hint: a row's cells keep theirs for the pointer, its name already says them. */
  const onFocus = useCallback((e: FocusEvent<HTMLElement>) => {
    const t = e.target;
    if (!t.dataset.hint || !speaks(t) || !t.matches(':focus-visible')) return;
    const b = t.getBoundingClientRect();
    show(b.left, b.bottom - 10, t.dataset.hint, t.dataset.pic);
  }, [show]);
  const onBlur = useCallback((e: FocusEvent<HTMLElement>) => { if (e.target.dataset.hint) hide(); }, [hide]);
  const node = (
    <div ref={el} className={s.hint} role="tooltip" hidden>
      {/* A game file served as it is by the media route; its source is set while the pointer moves. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={img} alt="" hidden />
      <span ref={words} />
    </div>
  );
  return { api, node, onPointerMove, onPointerLeave: hide, onPointerDown: hide, onFocus, onBlur };
}
