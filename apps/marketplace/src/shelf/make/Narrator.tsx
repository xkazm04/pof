'use client';
// The spread's black narrator panel (prototype genres.js `narration`, `narrate`): it names the framework,
// then whichever genre panel is under the mouse or has the focus.
import { useEffect, useRef, useState } from 'react';
import { pad } from '../format';
import { prefersReducedMotion } from '../runtime/motion';

export interface NarratedGenre {
  readonly id: string;
  readonly name: string;
  readonly hook: string;
  readonly knows: readonly string[];
}

export function Narrator({ framework, line, genres }: { framework: string; line: string; genres: readonly NarratedGenre[] }) {
  const [current, setCurrent] = useState<number>(-1);
  const holder = useRef<HTMLDivElement>(null);
  const shown = useRef(-1);

  useEffect(() => {
    const narrate = (tile: Element | null | undefined) => {
      const id = (tile as HTMLElement | null | undefined)?.dataset?.genre;
      const k = id ? genres.findIndex((g) => g.id === id) : -1;
      if (k < 0 || shown.current === k) return;
      shown.current = k;
      setCurrent(k);
    };
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const tile = (e.target as Element | null)?.closest('.genre');
      if (tile && !tile.contains(e.relatedTarget as Node | null)) narrate(tile);
    };
    const onFocus = (e: FocusEvent) => narrate((e.target as Element | null)?.closest('.genre'));
    document.addEventListener('pointerover', onOver);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('focusin', onFocus);
    };
  }, [genres]);

  useEffect(() => {
    if (current < 0 || prefersReducedMotion()) return;
    holder.current?.animate([{ opacity: 0.3, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
  }, [current]);

  const g = genres[current];
  return (
    <div className="narr-in" aria-live="polite" ref={holder}>
      {g ? (
        <>
          <span className="narr-k">
            {pad(current + 1)} · {framework}
          </span>
          <strong className="display">{g.name}</strong>
          <span className="narr-hook">{g.hook}</span>
          <span className="narr-knows">What agents read first: {g.knows.join(' · ')}</span>
        </>
      ) : (
        <>
          <span className="narr-k">Framework · In development</span>
          <strong className="display">{framework}</strong>
          <span className="narr-hook">{line}</span>
          <span className="narr-knows">Pick a panel to see what Poof brings to it</span>
        </>
      )}
    </div>
  );
}
