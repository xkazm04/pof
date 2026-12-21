'use client';

/**
 * Is this element worth animating? False while the browser tab is hidden, while the element is not laid out (a page
 * kept in the background) and while it is scrolled out of view. Players stop their clock on it and go on where they
 * were. Without an IntersectionObserver the element counts as shown.
 */
import { useEffect, useState, type RefObject } from 'react';

export function useShown(ref: RefObject<HTMLElement | null>): boolean {
  const [tab, setTab] = useState(true);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const onTab = () => setTab(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onTab);
    const el = ref.current;
    let io: IntersectionObserver | undefined;
    if (el && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver((es) => { const e = es[es.length - 1]; if (e) setInView(e.isIntersecting); });
      io.observe(el);
    }
    return () => { document.removeEventListener('visibilitychange', onTab); io?.disconnect(); };
  }, [ref]);
  return tab && inView;
}
