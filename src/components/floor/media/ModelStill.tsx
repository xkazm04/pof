'use client';

/**
 * A 3D model as a small picture where nobody kept one: `children` (its mark) stands until the browser has drawn it.
 * It is asked for only while it is on the screen, and three.js is fetched only then (`model/still.ts`).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useShown } from './useShown';

export function ModelStill({ path, urlOf, className, children }: { path: string; urlOf: (path: string) => string; className?: string; children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null), shown = useShown(box), address = useRef(urlOf);
  const [still, setStill] = useState<{ path: string; src?: string } | null>(null);
  const src = still?.path === path ? still.src : undefined, asked = still?.path === path;
  useEffect(() => { address.current = urlOf; });
  useEffect(() => {
    if (!shown || asked) return;
    let live = true, stop = () => {};
    void import('./model/still').then(({ askStill }) => { if (live) stop = askStill(path, address.current, (x) => { if (live) setStill({ path, src: x }); }); }, () => undefined);
    return () => { live = false; stop(); };
  }, [shown, asked, path]);
  return (
    <span ref={box} className={className} data-role="model-still" data-drawn={src ? '' : undefined}>
      {/* A picture this page drew itself, held in memory. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" draggable={false} /> : children}
    </span>
  );
}
