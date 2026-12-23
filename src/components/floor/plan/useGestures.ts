'use client';

/**
 * Pointer and wheel on the plan. Drag pans, and a release in motion coasts to a stop; a mouse wheel zooms at the
 * pointer; a trackpad pans with two fingers and zooms with a pinch (the browser reports a pinch as ctrl + wheel); two
 * fingers on a touch screen zoom at the point between them (the stage turns the browser's own pinch off); a double click on open floor steps in. Listeners are native because React's `onWheel` cannot stop the page's own zoom.
 */
import { useEffect, useRef, type RefObject } from 'react';
import type { ViewApi } from './useView';

/** A notch of a wheel: a big whole step, one axis. A trackpad sends small, often fractional steps on both. */
export function isWheelNotch(e: Pick<WheelEvent, 'deltaMode' | 'deltaX' | 'deltaY'>): boolean {
  return e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 60 && Number.isInteger(Math.round(e.deltaY * 100) / 100));
}
interface Pinch { gap: number; x: number; y: number }
/** Two fingers: how far apart they are and the point between them. */
function pinchOf(at: ReadonlyMap<number, { x: number; y: number }>): Pinch {
  const [a, b] = [...at.values()];
  return { gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
const SLOP = 5, NOT_FLOOR = '[role="tooltip"],[data-plate-ui]';

export function useGestures(stageRef: RefObject<HTMLElement | null>, api: ViewApi, moving: RefObject<boolean>) {
  const live = useRef(api);
  useEffect(() => { live.current = api; });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let d: { id: number; x: number; y: number; tx: number; ty: number; k: number; trail: { t: number; x: number; y: number }[] } | null = null;
    let swallow = false, kind: 'notch' | 'pad' | null = null, kindAt = 0;
    const on = (t: EventTarget | null, sel: string) => t instanceof Element && !!t.closest(sel);

    const fingers = new Map<number, { x: number; y: number }>();
    let pinch: Pinch | null = null;

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || on(e.target, NOT_FLOOR)) return;
      swallow = false;
      if (e.pointerType === 'touch') fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size > 1) {
        d = null;
        delete el.dataset.dragging;
        moving.current = true;
        pinch = fingers.size === 2 ? pinchOf(fingers) : null;
        return;
      }
      const v = live.current.view();
      d = { id: e.pointerId, x: e.clientX, y: e.clientY, tx: v.tx, ty: v.ty, k: v.k, trail: [] };
    };
    const move = (e: PointerEvent) => {
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && fingers.size === 2) {
        const next = pinchOf(fingers), r = el.getBoundingClientRect();
        live.current.wheelZoom(next.gap / pinch.gap, next.x - r.left, next.y - r.top);
        live.current.panBy(next.x - pinch.x, next.y - pinch.y);
        pinch = next;
        return;
      }
      if (!d || e.pointerId !== d.id) return;
      // Let go outside the stage before it became a drag: nobody told us, and nothing is held now.
      if (!moving.current && e.pointerType !== 'touch' && !e.buttons) { d = null; return; }
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!moving.current) {
        if (Math.hypot(dx, dy) < SLOP) return;
        moving.current = true;
        live.current.grab();
        el.dataset.dragging = 'true';
        try { el.setPointerCapture(d.id); } catch { /* capture is optional */ }
      }
      d.trail.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
      if (d.trail.length > 6) d.trail.shift();
      live.current.drag({ k: d.k, tx: d.tx + dx, ty: d.ty + dy });
    };
    const up = (e: PointerEvent) => {
      if (fingers.delete(e.pointerId) && !d) {
        pinch = null;
        // The finger that stays drags nothing: the picture must not jump to it.
        if (!fingers.size) { moving.current = false; swallow = true; }
        return;
      }
      if (!d || e.pointerId !== d.id) return;
      const a = d.trail[0], z = d.trail[d.trail.length - 1], was = moving.current;
      d = null;
      moving.current = false;
      delete el.dataset.dragging;
      if (!was) return;
      swallow = true;
      const dt = a && z ? z.t - a.t : 0, still = z ? e.timeStamp - z.t > 60 : true;
      if (still || dt < 8) live.current.drop(0, 0); else live.current.drop((z.x - a.x) / dt, (z.y - a.y) / dt);
    };
    // The click that ends a drag opens nothing. A touch drag sends none, so the next one may be the keyboard's (no detail).
    const click = (e: MouseEvent) => { if (swallow) { swallow = false; if (e.detail) { e.stopPropagation(); e.preventDefault(); } } };
    const dbl = (e: MouseEvent) => {
      if (on(e.target, 'button,[data-lot],[data-plate-ui]')) return;
      const r = el.getBoundingClientRect();
      live.current.zoomBy(1.6, e.clientX - r.left, e.clientY - r.top);
    };
    const wheel = (e: WheelEvent) => {
      if (on(e.target, '[role="tooltip"]')) return;
      e.preventDefault();
      // One gesture keeps the meaning of its first event (a trackpad's fast flick must not turn into a zoom).
      if (!kind || e.timeStamp - kindAt > 220) kind = isWheelNotch(e) ? 'notch' : 'pad';
      kindAt = e.timeStamp;
      const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY;
      if (e.ctrlKey) live.current.wheelZoom(Math.exp(-dy * (kind === 'notch' ? 0.002 : 0.01)), x, y);
      else if (e.shiftKey) live.current.panBy(-(e.deltaX || dy), 0);
      else if (kind === 'notch') live.current.wheelZoom(Math.exp(-dy * 0.0018), x, y);
      else live.current.panBy(-e.deltaX, -dy);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', click, true);
    el.addEventListener('dblclick', dbl);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('click', click, true);
      el.removeEventListener('dblclick', dbl);
      el.removeEventListener('wheel', wheel);
    };
  }, [stageRef, moving]);
}
