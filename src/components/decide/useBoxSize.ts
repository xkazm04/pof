'use client';

/**
 * An element's content-box size, kept current with a `ResizeObserver`. Where there is none (jsdom), the size stays
 * `null` and callers fall back to a fixed layout.
 */
import { useEffect, useState, type RefObject } from 'react';

export interface BoxSize { w: number; h: number }

export function useBoxSize(ref: RefObject<HTMLElement | null>): BoxSize | null {
  const [size, setSize] = useState<BoxSize | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((prev) => (prev && Math.abs(prev.w - width) < 1 && Math.abs(prev.h - height) < 1 ? prev : { w: width, h: height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}
