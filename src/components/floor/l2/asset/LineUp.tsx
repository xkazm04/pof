'use client';

/** The whole collection at one scale on one ground line, so sizes and styles compare as they would in the game. */
import { useEffect, useRef, useState } from 'react';
import type { AssetSibling } from '@/lib/floor/model/l2/asset';
import { useReducedMotion } from '../../media/useReducedMotion';
import { useBox, useDragPan, type Ground, type Zoom } from './Stage';
import s from './Asset.module.css';

/** The scale that shows the current picture at about half the stage (without one, the tallest whole); at most 2. */
export function lineScale(currentH: number | undefined, tallest: number, boxH: number): number {
  if (boxH <= 0 || (!currentH && !tallest)) return 1;
  return Math.min(2, currentH ? (boxH * 0.5) / currentH : Math.max(60, boxH - 90) / tallest);
}

/** How many pictures lie wholly or mostly outside the view, on each side. */
export function hiddenSides(items: readonly { left: number; width: number }[], from: number, width: number): { left: number; right: number } {
  const mid = (x: { left: number; width: number }) => x.left + x.width / 2;
  return { left: items.filter((x) => mid(x) < from).length, right: items.filter((x) => mid(x) > from + width).length };
}

export function LineUp({ siblings, current, ground, zoom, onScale, media, onOpen }: {
  siblings: readonly AssetSibling[]; current: string; ground: Ground; zoom: Zoom; onScale: (n: number) => void; media: (path: string, size?: { w: number }) => string; onOpen: (key: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const here = useRef<HTMLButtonElement>(null);
  const box = useBox(ref);
  const drag = useDragPan(ref);
  const still = useReducedMotion();
  const [more, setMore] = useState({ left: 0, right: 0 });
  const look = () => {
    const el = ref.current;
    if (!el) return;
    const next = hiddenSides([...el.querySelectorAll('button')].map((b) => ({ left: b.offsetLeft, width: b.offsetWidth })), el.scrollLeft, el.clientWidth);
    setMore((m) => (m.left === next.left && m.right === next.right ? m : next));
  };
  const step = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.7, behavior: still ? 'auto' : 'smooth' });
  const shown = siblings.filter((x) => x.picture?.w && x.picture.h);
  const scale = zoom === 'fit' ? lineScale(siblings.find((x) => x.key === current)?.picture?.h, Math.max(0, ...shown.map((x) => x.picture?.h ?? 0)), box.h) : zoom;
  const report = useRef(onScale);
  useEffect(() => { report.current = onScale; });
  useEffect(() => {
    if (!box.w) return;
    report.current(scale);
    const el = ref.current;
    const b = here.current;
    // The ground line is at the bottom: tall pictures start there, and the current one is brought to the middle.
    if (el && b) { el.scrollLeft = b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2; el.scrollTop = el.scrollHeight; }
    look();
  }, [scale, box.w]);
  return (
    <div className={s.lineWrap}>
    <div ref={ref} onScroll={look} className={s.stage} data-ground={ground} data-pan="" data-role="asset-lineup" tabIndex={0} role="region" aria-label={`The collection side by side at ${Math.round(scale * 100)} percent`} {...drag}>
      <div className={s.lineup}>
        {shown.map((x) => x.picture ? (
          <button key={x.key} type="button" ref={x.key === current ? here : undefined} aria-current={x.key === current || undefined} onClick={() => onOpen(x.key)}>
            {/* Shown at the same scale as its neighbours: the game's own file from true pixels up, a smaller copy below that. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={media(x.picture.path, scale < 1 ? { w: Math.max(1, Math.round((x.picture.w ?? 1) * scale)) } : undefined)} alt="" draggable={false} loading="lazy" width={Math.max(1, Math.round((x.picture.w ?? 1) * scale))} height={Math.max(1, Math.round((x.picture.h ?? 1) * scale))} />
            <span>{x.name}</span>
          </button>
        ) : null)}
      </div>
    </div>
      {(['left', 'right'] as const).map((side) => (more[side] ? (
        <button key={side} type="button" className={s.lineMore} data-side={side} aria-label={`Show ${more[side]} more to the ${side}`} onClick={() => step(side === 'left' ? -1 : 1)}>
          <i aria-hidden="true">{side === 'left' ? '\u2190' : '\u2192'}</i><span>{more[side]} more</span>
        </button>
      ) : null))}
    </div>
  );
}
