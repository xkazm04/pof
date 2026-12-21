'use client';

/** The plan's measuring tape in the fonts of the theme on screen: a new one when the theme or a web font arrives. */
import { useEffect, useMemo, useState, type RefObject } from 'react';
import { approxMeasure, canvasMeasure, type Measure } from './text';

export function useMeasure(ref: RefObject<HTMLElement | null>): { measure: Measure; ready: boolean } {
  const [fonts, setFonts] = useState<string | null>(null);
  useEffect(() => {
    const el = ref.current, root = el?.closest<HTMLElement>('[data-floor-theme]') ?? el;
    if (!el || !root) return;
    let live = true, loads = 0;
    const read = () => {
      if (!live) return;
      const c = getComputedStyle(root), v = (n: string) => c.getPropertyValue(n).trim() || 'sans-serif';
      setFonts([v('--font-ui'), v('--font-display'), v('--font-label'), v('--label-case'), loads].join('\n'));
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(root, { attributes: true, attributeFilter: ['data-floor-theme', 'data-art-set'] });
    const loaded = () => { loads++; read(); };
    // The display and label faces are web fonts: ask for them, then measure again with the real ones.
    const c = getComputedStyle(root);
    void Promise.allSettled(['400 24px', '600 12px'].map((f, i) => document.fonts?.load(`${f} ${c.getPropertyValue(i ? '--font-label' : '--font-display')}`))).then(loaded);
    document.fonts?.addEventListener?.('loadingdone', loaded);
    return () => { live = false; mo.disconnect(); document.fonts?.removeEventListener?.('loadingdone', loaded); };
  }, [ref]);
  const measure = useMemo(() => {
    if (!fonts) return approxMeasure;
    const [ui, display, label, caps] = fonts.split('\n');
    return canvasMeasure({ ui, display, label, caps: caps === 'uppercase' });
  }, [fonts]);
  return { measure, ready: fonts !== null };
}
