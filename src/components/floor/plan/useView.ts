'use client';

/**
 * The plan's view loop. The view `{k, tx, ty}` lives in a ref; the building is drawn once at some zoom (`drawn.k`) and a
 * frame only writes a transform on it (translate + scale) and on the five wing signs, which keep their size. When the
 * zoom rests, or crosses a level, the building is drawn again at the new zoom. A jump to a known zoom (a level button,
 * fit, a framed wing) is drawn at its destination first and then flown to, so it lands sharp. No frame reads layout.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { CW, type Cell, type Plan } from './draft';
import { ANIM_MS, LEVEL, ensureVisible, frameCells, keepInSight, levelFor, scaledFit, zoomAt, type Level, type Size, type View } from './geometry';
import { SIGN, signRect, type SignSpot } from './signs';
import type { Drawn } from './snapshot';

export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

export interface ViewInput {
  world: RefObject<HTMLElement | null>;
  /** The layer whose children are the wing signs, in `signs` order. */
  signLayer: RefObject<HTMLElement | null>;
  plan: Plan;
  signs: readonly SignSpot[];
  /** Where the plan rests; the levels are shares of its zoom. */
  fit: View;
  /** The whole building, where resting does not show it (`phoneViews`): the Overview and Fit go there. */
  whole?: View | null;
  stage: Size;
  onLevel: (level: Level) => void;
  onZoom: (ratio: number) => void;
  /** The view came to rest (after a gesture, a jump or a new fit). */
  onRest: (v: View) => void;
  /** A gesture or a jump started. */
  onMove: () => void;
}

const CHASE_MS = 65, FLING_MS = 300;

export function useView(input: ViewInput) {
  const { fit } = input;
  const [held, setHeld] = useState<(Drawn & { fit: View; zoomed: boolean }) | null>(null);
  // A new fit (a refresh, a resize) under a zoom the owner chose keeps the drawing; only its level may be another one.
  const drawn = useMemo<Drawn>(() => {
    if (held?.fit === fit) return held;
    return held?.zoomed ? { k: held.k, level: levelFor(held.k / fit.k, held.level) } : { k: fit.k, level: 'plan' };
  }, [held, fit]);
  const view = useRef<View>(fit), goal = useRef<View | null>(null), dest = useRef<View | null>(null), onScreen = useRef<Drawn>(drawn), raf = useRef<number | null>(null);
  const zoomed = useRef(false), wanted = useRef<Drawn>(drawn);
  /** The level the switch was last told. */
  const said = useRef<Level | null>(null);
  const live = useRef(input);
  useLayoutEffect(() => { live.current = input; });

  const apply = useCallback(() => {
    const { world, signLayer, signs, stage } = live.current, v = view.current;
    if (world.current) world.current.style.transform = `translate3d(${v.tx.toFixed(2)}px, ${v.ty.toFixed(2)}px, 0) scale(${(v.k / onScreen.current.k).toFixed(5)})`;
    const els = signLayer.current?.children;
    if (els) signs.forEach((s, i) => {
      const el = els[i] as HTMLElement | undefined, q = signRect(s, v);
      if (!el) return;
      el.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0)`;
      // a sign that would be cut by the edge steps aside; the footer names every wing
      const cut = q.x < 4 || q.y < 4 || q.x + q.w > stage.width - 4 || q.y + SIGN.h > stage.height - 4;
      if (el.hidden !== cut) el.hidden = cut;
    });
  }, []);
  useLayoutEffect(() => { onScreen.current = drawn; wanted.current = drawn; apply(); }, [drawn, input.signs, input.stage, apply]);

  const draw = useCallback((k: number) => {
    const c = live.current, level = levelFor(k / c.fit.k, wanted.current.level);
    if (level !== said.current) { said.current = level; c.onLevel(level); }
    if (level === wanted.current.level && k === wanted.current.k) return;
    wanted.current = { k, level };
    setHeld({ fit: c.fit, k, level, zoomed: zoomed.current });
  }, []);
  const stop = useCallback(() => { if (raf.current !== null) cancelAnimationFrame(raf.current); raf.current = null; goal.current = null; dest.current = null; }, []);
  const begin = useCallback(() => { const w = live.current.world.current; if (w) w.style.willChange = 'transform'; live.current.onMove(); }, []);
  const rest = useCallback(() => {
    const v = view.current, c = live.current;
    view.current = { k: v.k, tx: Math.round(v.tx), ty: Math.round(v.ty) };
    if (c.world.current) c.world.current.style.willChange = '';
    draw(v.k);
    apply();
    c.onZoom(v.k / c.fit.k);
    c.onRest(view.current);
  }, [apply, draw]);

  /** Flies to a view: drawn at the destination first, then one eased transform. */
  const fly = useCallback((to: View, animate = true) => {
    stop();
    begin();
    draw(to.k);
    if (!animate || reducedMotion()) { view.current = to; rest(); return; }
    dest.current = to;
    const from = view.current, t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / ANIM_MS)), e = 1 - (1 - p) ** 4;
      view.current = { k: from.k + (to.k - from.k) * e, tx: from.tx + (to.tx - from.tx) * e, ty: from.ty + (to.ty - from.ty) * e };
      if (p < 1) { apply(); raf.current = requestAnimationFrame(step); } else { raf.current = null; dest.current = null; view.current = to; rest(); }
    };
    raf.current = requestAnimationFrame(step);
  }, [apply, begin, draw, rest, stop]);

  /** Follows a moving goal (the wheel): a short chase that settles, drawing again only when it crosses a level. */
  const chase = useCallback((to: View) => {
    if (goal.current) { goal.current = to; return; }
    stop();
    begin();
    goal.current = to;
    let last = performance.now();
    const step = (t: number) => {
      const g = goal.current;
      if (!g) return;
      const e = reducedMotion() ? 1 : 1 - Math.exp(-Math.max(1, t - last) / CHASE_MS), v = view.current;
      last = t;
      const next = { k: v.k + (g.k - v.k) * e, tx: v.tx + (g.tx - v.tx) * e, ty: v.ty + (g.ty - v.ty) * e };
      if (Math.abs(g.k / next.k - 1) < 0.0008 && Math.hypot(g.tx - next.tx, g.ty - next.ty) < 0.4) { view.current = g; stop(); rest(); return; }
      view.current = next;
      const c = live.current;
      if (levelFor(next.k / c.fit.k, wanted.current.level) !== wanted.current.level) draw(next.k);
      apply();
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, [apply, begin, draw, rest, stop]);

  const fling = useCallback((vx: number, vy: number) => {
    stop();
    if (reducedMotion() || Math.hypot(vx, vy) < 0.15) { rest(); return; }
    let last = performance.now(), x = vx, y = vy;
    const step = (t: number) => {
      const dt = Math.min(40, Math.max(1, t - last)), v = view.current, c = live.current;
      last = t;
      const next = keepInSight({ k: v.k, tx: v.tx + x * dt, ty: v.ty + y * dt }, c.plan, c.stage);
      view.current = next;
      const d = Math.exp(-dt / FLING_MS);
      x = next.tx === v.tx ? 0 : x * d; y = next.ty === v.ty ? 0 : y * d;
      if (Math.hypot(x, y) < 0.03) { raf.current = null; rest(); return; }
      apply();
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, [apply, rest, stop]);

  // A new fit (first draft, a resize, another plan): follow it, unless the owner chose a zoom.
  useLayoutEffect(() => {
    if (!zoomed.current) { stop(); view.current = fit; }
    apply();
    const id = requestAnimationFrame(() => rest());
    return () => cancelAnimationFrame(id);
  }, [fit, apply, rest, stop]);
  useLayoutEffect(() => stop, [stop]);

  const api = useMemo(() => {
    const at = () => goal.current ?? dest.current ?? view.current, S = () => live.current;
    return {
      view: () => view.current,
      isZoomed: () => zoomed.current,
      /** Back to where the plan rests. */
      home: (animate = true) => { zoomed.current = false; fly(S().fit, animate); },
      /** The whole building. */
      fit: (animate = true) => { const w = S().whole; zoomed.current = !!w; fly(w ?? S().fit, animate); },
      /** Moves the picture with the pointer; `drop` ends the drag, with the speed it was let go at. */
      drag: (v: View) => { if (raf.current !== null || goal.current) stop(); zoomed.current = true; view.current = keepInSight(v, S().plan, S().stage); apply(); },
      grab: () => { stop(); begin(); },
      drop: fling,
      panBy: (dx: number, dy: number) => { const v = at(); zoomed.current = true; chase(keepInSight({ k: v.k, tx: v.tx + dx, ty: v.ty + dy }, S().plan, S().stage)); },
      wheelZoom: (f: number, sx: number, sy: number) => { zoomed.current = true; chase(keepInSight(zoomAt(at(), S().fit.k, f, sx, sy, S().whole?.k), S().plan, S().stage)); },
      zoomBy: (f: number, sx?: number, sy?: number) => { zoomed.current = true; fly(keepInSight(zoomAt(at(), S().fit.k, f, sx ?? S().stage.width / 2, sy ?? S().stage.height / 2, S().whole?.k), S().plan, S().stage)); },
      goLevel: (lvl: Level) => {
        const { fit: f, whole, stage, plan } = S(), v = at();
        if (lvl === 'plan') { zoomed.current = false; fly(f); return; }
        zoomed.current = true;
        if (lvl === 'overview') { fly(whole ?? scaledFit(f, stage, LEVEL.target.overview)); return; }
        const k = f.k * LEVEL.target.detail;
        if (wanted.current.level !== 'detail' && Math.abs(v.k / f.k - 1) < 0.12) {
          // from the whole building: centre on the Hall, the rooms around it fill the view
          const h = plan.hall;
          fly({ k, tx: stage.width / 2 - (h.x + h.w / 2) * CW * k, ty: stage.height / 2 - (h.y + h.h / 2) * k });
        } else fly(zoomAt(v, f.k, k / v.k, stage.width / 2, stage.height / 2));
      },
      frame: (cells: readonly Cell[], capRatio: number) => { zoomed.current = true; fly(frameCells(cells, S().stage, S().fit.k, capRatio)); },
      reveal: (c: Cell, animate = true) => { const v = ensureVisible(c, at(), S().stage); if (v) { zoomed.current = true; fly(v, animate); } return !!v; },
    };
  }, [apply, begin, chase, fling, fly, stop]);

  return { drawn, api };
}
export type ViewApi = ReturnType<typeof useView>['api'];
