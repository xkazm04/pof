'use client';

/**
 * The lines of the chosen quest: from what it needs and to what it opens, only across columns, at most 12 a side (the
 * pane names them all). Drawn inside the grid, under the acts and the place names, so they never cover them or the pane.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import s from './Board.module.css';

const PER_SIDE = 12;
interface Line { d: string; side: 'needs' | 'opens' }

function measure(grid: HTMLElement): Line[] {
  const me = grid.querySelector<HTMLElement>('[data-rel="me"]');
  if (!me) return [];
  const o = grid.getBoundingClientRect();
  const at = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top + r.height / 2, w: r.width }; };
  const m = at(me);
  const far = (side: 'needs' | 'opens') => [...grid.querySelectorAll<HTMLElement>(`[data-rel="${side}"]`)].filter((el) => el.dataset.c !== me.dataset.c).slice(0, PER_SIDE);
  const curve = (a: ReturnType<typeof at>, z: ReturnType<typeof at>) => {
    const x1 = a.x + a.w, x2 = z.x, k = Math.max(30, Math.abs(x2 - x1) / 2);
    return `M${x1} ${a.y}C${x1 + k} ${a.y} ${x2 - k} ${z.y} ${x2} ${z.y}`;
  };
  return [...far('needs').map((el): Line => ({ d: curve(at(el), m), side: 'needs' })), ...far('opens').map((el): Line => ({ d: curve(m, at(el)), side: 'opens' }))];
}

/** `what` changes when the marks may have moved: the chosen quest, the open places, the columns. */
export function Wires({ what }: { what: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  useLayoutEffect(() => {
    const grid = svg.current?.parentElement;
    if (grid) setLines(measure(grid));
  }, [what]);
  // The window or the board changed its size.
  useEffect(() => {
    const grid = svg.current?.parentElement;
    if (!grid || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => setLines(measure(grid)));
    ro.observe(grid);
    return () => ro.disconnect();
  }, []);
  return (
    <svg ref={svg} className={s.wires} aria-hidden="true" data-role="story-wires">
      {lines.map((l) => <path key={`${l.side}${l.d}`} d={l.d} data-side={l.side} />)}
    </svg>
  );
}
