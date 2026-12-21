'use client';

/**
 * The plan's view loop (prototype `app.js` `setView` / `place` / `zoomAt` / `goLevel`): the view `{k, tx, ty}` lives
 * in a ref and in three CSS variables on the stage; a frame writes those variables and the site transform, then asks
 * `snapshotFor` whether any room, group or the Hall crossed a key. Only then does React render (Q0 risk 4).
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Plan, Cell } from './draft';
import { ANIM_MS, LEVEL, ensureVisible, frameCells, scaledFit, zoomAt, type GroupShape, type Level, type Size, type View } from './geometry';
import { snapshotFor, type Snapshot } from './snapshot';
import type { WingSignSpot } from './draft';

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

export interface ViewInput {
  plan: Plan;
  groups: readonly GroupShape[];
  wings: readonly WingSignSpot[];
  fit: View;
  stage: Size;
  fontsKey: string;
  onLevel: (level: Level) => void;
  onZoom: (ratio: number) => void;
}

export function useView(stageRef: RefObject<HTMLElement | null>, siteRef: RefObject<SVGGElement | null>, input: ViewInput) {
  const { plan, groups, wings, fit, stage, fontsKey, onLevel, onZoom } = input;
  const base = useMemo(() => snapshotFor(fit, fit.k, plan, groups, null, fontsKey), [fit, plan, groups, fontsKey]);
  const [live, setLive] = useState<{ epoch: View; fonts: string; snap: Snapshot } | null>(null);
  const snap = live && live.epoch === fit && live.fonts === fontsKey ? live.snap : base;
  const view = useRef<View>(fit);
  const userZoomed = useRef(false);
  const anim = useRef<number | null>(null);
  const snapRef = useRef<Snapshot>(snap);
  const cbs = useRef({ onLevel, onZoom, fit, plan, groups, fontsKey });
  useLayoutEffect(() => { snapRef.current = snap; cbs.current = { onLevel, onZoom, fit, plan, groups, fontsKey }; });

  const apply = useCallback((v: View) => {
    const el = stageRef.current;
    if (el) { el.style.setProperty('--k', String(v.k)); el.style.setProperty('--tx', String(v.tx)); el.style.setProperty('--ty', String(v.ty)); }
    siteRef.current?.setAttribute('transform', `translate(${v.tx.toFixed(2)} ${v.ty.toFixed(2)}) scale(${v.k.toFixed(4)})`);
  }, [stageRef, siteRef]);

  const tick = useCallback((settled: boolean) => {
    const c = cbs.current;
    const next = snapshotFor(view.current, c.fit.k, c.plan, c.groups, snapRef.current, c.fontsKey);
    if (next !== snapRef.current) {
      if (next.level !== snapRef.current.level) c.onLevel(next.level);
      snapRef.current = next;
      setLive({ epoch: c.fit, fonts: c.fontsKey, snap: next });
    }
    if (settled) c.onZoom(view.current.k / c.fit.k);
  }, []);

  const setView = useCallback((v: View, animate = false, done?: () => void) => {
    if (anim.current !== null) { cancelAnimationFrame(anim.current); anim.current = null; }
    if (!animate || reduced()) { view.current = v; apply(v); tick(true); done?.(); return; }
    const from = view.current, t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ANIM_MS), e = 1 - Math.pow(1 - p, 4);
      view.current = { k: from.k + (v.k - from.k) * e, tx: from.tx + (v.tx - from.tx) * e, ty: from.ty + (v.ty - from.ty) * e };
      apply(view.current);
      tick(p >= 1);
      if (p < 1) anim.current = requestAnimationFrame(step);
      else { anim.current = null; done?.(); }
    };
    anim.current = requestAnimationFrame(step);
  }, [apply, tick]);

  // A new fit (first draft, a resize, a new plan): follow it unless the owner zoomed on purpose.
  useLayoutEffect(() => {
    if (!userZoomed.current) view.current = fit;
    apply(view.current);
    if (userZoomed.current) requestAnimationFrame(() => tick(true));
    else cbs.current.onZoom(1);
  }, [fit, apply, tick]);
  useLayoutEffect(() => () => { if (anim.current !== null) cancelAnimationFrame(anim.current); }, []);

  const api = useMemo(() => ({
    view: () => view.current,
    isZoomed: () => userZoomed.current,
    fit: (animate = true, done?: () => void) => { userZoomed.current = false; setView(cbs.current.fit, animate, done); },
    pan: (v: View) => { userZoomed.current = true; setView(v); },
    zoomBy: (f: number, sx?: number, sy?: number, animate = true) => {
      userZoomed.current = true;
      setView(zoomAt(view.current, cbs.current.fit.k, f, sx ?? stage.width / 2, sy ?? stage.height / 2), animate);
    },
    goLevel: (lvl: Level) => {
      const c = cbs.current, v = view.current;
      if (lvl === 'plan') { userZoomed.current = false; setView(c.fit, true); return; }
      userZoomed.current = true;
      if (lvl === 'overview') { setView(scaledFit(c.fit, c.plan, wings, LEVEL.target.overview), true); return; }
      const k = c.fit.k * LEVEL.target.detail;
      const cur = snapRef.current.level;
      if (cur !== 'detail' && (cur === 'overview' || Math.abs(v.k / c.fit.k - 1) < 0.05)) {
        // from the whole building: centre on the Hall, the rooms around it fill the view
        const h = c.plan.hall, wx = (h.x + h.w / 2) * 1.22, wy = h.y + h.h / 2;
        setView({ k, tx: stage.width / 2 - wx * k, ty: stage.height / 2 - wy * k }, true);
        return;
      }
      setView(zoomAt(v, c.fit.k, k / v.k, stage.width / 2, stage.height / 2), true);
    },
    frame: (cells: readonly Cell[], capRatio: number) => { userZoomed.current = true; setView(frameCells(cells, stage, cbs.current.fit.k, capRatio), true); },
    reveal: (c: Cell, animate = true) => { const v = ensureVisible(c, view.current, stage); if (v) setView(v, animate); return !!v; },
  }), [setView, stage, wings]);

  return { snap, api };
}
export type ViewApi = ReturnType<typeof useView>['api'];
