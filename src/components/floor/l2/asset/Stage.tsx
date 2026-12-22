'use client';

/**
 * The inspection stage: one picture at a stated scale on a chosen ground, its edges measured in pixels. It is a real
 * scroller, so the wheel, a trackpad, the scrollbars and (once focused) the arrow keys pan it; dragging pans too, and
 * Ctrl or Cmd with the wheel zooms at the pointer. A double click switches between fit and true pixels.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from 'react';
import type { Picture } from '@/lib/floor/model/l2/asset';
import { fitScale, stepZoom } from './words';
import s from './Asset.module.css';

export type Ground = 'checker' | 'paper' | 'dark';
export type Zoom = 'fit' | number;

/** Where the whole file lies so that only one drawing of its sheet shows; undefined for a picture shown whole. */
export function cropStyle(cell: Picture['cell']): CSSProperties | undefined {
  if (!cell) return undefined;
  const [l, t, r, b] = cell.show;
  const pc = (n: number) => `${Math.round(n * 1e5) / 1e3}%`;
  return {
    width: pc(1 / (r - l)), height: pc(1 / (b - t)), left: pc(-l / (r - l)), top: pc(-t / (b - t)),
    // A neighbour's cape may reach into this part of the file: only the drawing's own area is painted.
    ...(cell.ink ? { clipPath: `inset(${pc(cell.ink[1])} ${pc(1 - cell.ink[2])} ${pc(1 - cell.ink[3])} ${pc(cell.ink[0])})` } : {}),
  };
}

const ROOM_X = 116;
const ROOM_Y = 78;

/** The size of an element, kept up to date (0 x 0 until it is laid out). */
export function useBox(ref: RefObject<HTMLElement | null>): { w: number; h: number } {
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // The outer size, so a scrollbar that appears never changes the fit it came from.
    const ro = new ResizeObserver(() => setBox({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return box;
}

/** Drag to pan a scroller. */
export function useDragPan(ref: RefObject<HTMLElement | null>) {
  const from = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  return {
    onPointerDown: (e: PointerEvent) => {
      const el = ref.current;
      if (!el || e.button !== 0 || e.pointerType === 'touch') return;
      from.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    },
    onPointerMove: (e: PointerEvent) => {
      const el = ref.current;
      const f = from.current;
      if (!el || !f || !(e.buttons & 1)) return;
      el.scrollLeft = f.left - (e.clientX - f.x);
      el.scrollTop = f.top - (e.clientY - f.y);
    },
    onPointerUp: () => { from.current = null; },
    onPointerLeave: () => { from.current = null; },
  };
}

export function Stage({ picture, src, ground, zoom, onZoom, onScale }: {
  picture: Picture; src: string; ground: Ground; zoom: Zoom; onZoom: (z: Zoom) => void; onScale: (scale: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useBox(ref);
  const [natural, setNatural] = useState<{ src: string; w: number; h: number } | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const w = picture.w ?? (natural?.src === src ? natural.w : 0);
  const h = picture.h ?? (natural?.src === src ? natural.h : 0);
  const fit = fitScale(w, h, box.w - ROOM_X, box.h - ROOM_Y);
  const scale = zoom === 'fit' ? fit : zoom;
  const over = w * scale + ROOM_X > box.w + 1 || h * scale + ROOM_Y > box.h + 1;
  const drag = useDragPan(ref);

  const live = useRef({ scale, onZoom, onScale });
  useEffect(() => { live.current = { scale, onZoom, onScale }; });
  useEffect(() => { if (box.w) live.current.onScale(scale); }, [scale, box.w]);

  // Zooming keeps the point under the pointer (else the middle) where it was.
  const anchor = useRef<{ x: number; y: number } | null>(null);
  const before = useRef(scale);
  useLayoutEffect(() => {
    const el = ref.current;
    const was = before.current;
    before.current = scale;
    if (!el || !was || was === scale) return;
    const at = anchor.current ?? { x: el.clientWidth / 2, y: el.clientHeight / 2 };
    anchor.current = null;
    el.scrollLeft = (el.scrollLeft + at.x) * (scale / was) - at.x;
    el.scrollTop = (el.scrollTop + at.y) * (scale / was) - at.y;
  }, [scale]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Not passive: the browser would zoom the whole page.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      anchor.current = { x: e.clientX - r.left, y: e.clientY - r.top };
      live.current.onZoom(stepZoom(live.current.scale, e.deltaY < 0 ? 1 : -1));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  return (
    <div
      ref={ref} className={s.stage} data-ground={ground} data-pan={over || undefined} data-role="asset-stage" tabIndex={0} role="region"
      aria-label={`${picture.name}, shown at ${Math.round(scale * 100)} percent. Scroll to move, plus and minus or Ctrl and wheel to zoom, zero to fit.`}
      onDoubleClick={() => onZoom(zoom === 'fit' ? 1 : 'fit')} {...drag}
    >
      {lost === src ? <Empty title="The picture could not be read">The file is listed, but it did not load.</Empty> : (
        <div className={s.table}>
          <div className={s.piece} style={w && h ? { width: w * scale, height: h * scale } : undefined}>
            {/* A game picture is shown pixel for pixel; next/image would re-encode it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className={s.crop}><img
              key={src} src={src} alt={picture.name} draggable={false} data-crisp={scale >= 3 || undefined} style={cropStyle(picture.cell)}
              onLoad={(e) => { if (!picture.w) setNatural({ src, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight }); }}
              onError={() => setLost(src)}
            /></div>
            {w && h ? <><i className={s.across} aria-hidden="true"><span>{w} px</span></i><i className={s.down} aria-hidden="true"><span>{h} px</span></i></> : null}
          </div>
        </div>
      )}
    </div>
  );
}

/** What stands where a picture would, in words. */
export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <div className={s.empty} data-role="asset-empty"><div><b>{title}</b><p>{children}</p></div></div>;
}
