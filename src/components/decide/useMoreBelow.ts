'use client';

/**
 * How many of a scroller's children are cut off below its visible edge, kept current on scroll and resize. The board
 * shows it as "4 more below" over a fade, so a round whose cards do not all fit never hides that it has more. Zero
 * when the scroller does not scroll (every phone layout, and a round that fits).
 */
import { useCallback, useEffect, useState, type RefObject } from 'react';

/** A card counts as "below" while less than this share of it shows (an image without its headline is not seen). */
const SEEN = 0.75;

export function countBelow(scroller: HTMLElement): number {
  if (scroller.scrollHeight - scroller.clientHeight < 2) return 0;
  const bottom = scroller.getBoundingClientRect().bottom;
  return [...scroller.children].filter((c) => {
    const r = c.getBoundingClientRect();
    return r.bottom > bottom && r.height > 0 && (bottom - r.top) / r.height < SEEN;
  }).length;
}

export function useMoreBelow(ref: RefObject<HTMLElement | null>, enabled: boolean): { below: number; scrollOn: () => void } {
  const [below, setBelow] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const update = () => setBelow(countBelow(el));
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    ro?.observe(el);
    return () => { el.removeEventListener('scroll', update); ro?.disconnect(); };
  }, [ref, enabled]);
  const scrollOn = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ top: Math.round(el.clientHeight * 0.8), behavior: reduce ? 'auto' : 'smooth' });
  }, [ref]);
  return { below: enabled ? below : 0, scrollOn };
}
