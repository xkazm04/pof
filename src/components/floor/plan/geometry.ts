/**
 * Plan geometry. Pure: a view is `{ k, tx, ty }` (k = px per cell height, t = px offset of the world origin); nothing
 * here touches the DOM. Named constants hold the owner-approved thresholds: the three zoom levels with hysteresis, the
 * zoom step and the Hall tiers.
 */
import { CW, type Bounds, type Cell, type Plan } from './draft';
import { signRect, type SignSpot } from './signs';

export interface View { k: number; tx: number; ty: number }
export interface Size { width: number; height: number }
export interface Rect { x: number; y: number; w: number; h: number }

export const LEVELS = ['overview', 'plan', 'detail'] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL = {
  word: { overview: 'Overview', plan: 'Plan', detail: 'Detail' } as Readonly<Record<Level, string>>,
  /** The zoom, as a share of the fit, a click on the switch goes to. The Overview is also the furthest zoom out. */
  target: { overview: 0.94, detail: 1.85 },
  /** Hysteresis: a level is entered and left at different zooms, so it never flickers. */
  ovIn: 0.95, ovOut: 0.985, dtIn: 1.55, dtOut: 1.4,
} as const;
export const ZOOM_STEP = 1.35;
export const ANIM_MS = 520;

export function levelFor(ratio: number, cur: Level): Level {
  if (cur === 'overview') { if (ratio <= LEVEL.ovOut) return 'overview'; return ratio >= LEVEL.dtIn ? 'detail' : 'plan'; }
  if (cur === 'detail') { if (ratio >= LEVEL.dtOut) return 'detail'; return ratio <= LEVEL.ovIn ? 'overview' : 'plan'; }
  if (ratio <= LEVEL.ovIn) return 'overview';
  if (ratio >= LEVEL.dtIn) return 'detail';
  return 'plan';
}

/** The gap between rooms on screen; the same formula lives in the CSS (`--g`). */
export const gap = (k: number) => Math.max(5, Math.min(12, k * 0.075));
/** How far the slab reaches past the rooms (floor and wall), in cell heights. `Site` draws it, the fit clears it. */
export const SLAB = 0.145;

export function cellRect(c: Cell, v: View): Rect {
  const g = gap(v.k);
  return { x: v.tx + c.x * CW * v.k + g / 2, y: v.ty + c.y * v.k + g / 2, w: c.w * CW * v.k - g, h: c.h * v.k - g };
}

export function worldBounds(plan: Plan): Bounds {
  const b = plan.bounds();
  return { x0: b.x0 * CW, y0: b.y0, x1: b.x1 * CW, y1: b.y1 };
}

export const overlaps = (a: Rect, b: Rect, pad = 0) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;

const K_MAX = 200;
const PAD = { l: 26, r: 26, t: 18, b: 18 };

/**
 * The view that fits the building and its wing signs: the largest zoom at which everything is on the stage and nothing
 * touches the plate (the title). Signs keep one size on screen, so the building is measured with them at each zoom.
 */
export function fitView(plan: Plan, signs: readonly SignSpot[], stage: Size, plate: Rect | null): View {
  const cells: Cell[] = [...plan.rooms, plan.hall];
  const boxesAt = (k: number): Rect[] => [
    ...cells.map((c) => ({ x: (c.x * CW - SLAB) * k, y: (c.y - SLAB) * k, w: (c.w * CW + 2 * SLAB) * k, h: (c.h + 2 * SLAB) * k })),
    ...signs.map((s) => signRect(s, { k, tx: 0, ty: 0 })),
  ];
  const place = (k: number, force = false): View | null => {
    const boxes = boxesAt(k);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of boxes) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    const minX = PAD.l - x0, maxX = stage.width - PAD.r - x1, minY = PAD.t - y0, maxY = stage.height - PAD.b - y1;
    if (!force && (maxX < minX || maxY < minY)) return null;
    // Rest centred on the building itself (the signs hang off it), nudged only as far as the edges and the plate ask.
    const wb = worldBounds(plan);
    const cx = Math.max(minX, Math.min(maxX, stage.width / 2 - ((wb.x0 + wb.x1) / 2) * k)), cy = (minY + maxY) / 2;
    if (!plate || force) return { k, tx: cx, ty: cy };
    const clear = (tx: number, ty: number) => !boxes.some((b) => overlaps({ ...b, x: b.x + tx, y: b.y + ty }, plate, 12));
    const N = 8;
    let best: { v: View; d: number } | null = null;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const tx = cx + ((maxX - cx) * i) / N, ty = cy + ((maxY - cy) * j) / N, d = (tx - cx) ** 2 + (ty - cy) ** 2;
      if ((!best || d < best.d) && clear(tx, ty)) best = { v: { k, tx, ty }, d };
    }
    return best?.v ?? null;
  };
  let lo = 1, hi = K_MAX, out: View | null = null;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2, v = place(mid);
    if (v) { out = v; lo = mid; } else hi = mid;
  }
  if (out) return out;
  const b = worldBounds(plan);
  return place(Math.max(1, Math.min(stage.width / (b.x1 - b.x0 + 1), stage.height / (b.y1 - b.y0 + 1))), true) as View;
}

/** A room's tile holds its name, its figure and its bar from this cell height, and is a finger wide. */
export const READABLE_K = 92;
/** Under this stage width a building that does not read at its fit opens at `READABLE_K` instead. */
const PHONE_W = 720;

/**
 * The two views a phone needs, or null where the whole building reads (every wider stage): `home`, the Hall in the
 * middle with rooms large enough to read, under the title; and `whole`, the building from edge to edge without wing
 * signs (they keep their size and would cover it), which is the Overview and what Fit shows.
 */
export function phoneViews(plan: Plan, fit: View, stage: Size, plate: Rect | null): { home: View; whole: View } | null {
  if (stage.width > PHONE_W || fit.k >= READABLE_K) return null;
  const b = worldBounds(plan), h = plan.hall, k = READABLE_K, top = (plate ? plate.y + plate.h : 0) + 14;
  const y0 = (b.y0 - SLAB) * k, tall = (b.y1 - b.y0 + 2 * SLAB) * k, room = stage.height - top - 14;
  // The building stands under the title, in the middle of what is left; one too tall for that keeps the Hall in view.
  const ty = tall <= room ? top + (room - tall) / 2 - y0 : Math.max(stage.height - 14 - tall - y0, Math.min(top - y0, top + room / 2 - (h.y + h.h / 2) * k));
  return { home: { k, tx: stage.width / 2 - (h.x + h.w / 2) * CW * k, ty }, whole: fitView(plan, [], stage, plate) };
}

/** The fit scaled around the middle of the stage (the Overview is the fitted building, a step further out). */
export function scaledFit(fit: View, stage: Size, ratio: number): View {
  return zoomTo(fit, fit.k * ratio, stage.width / 2, stage.height / 2);
}

/** `minK`: how far out the plan goes where the whole building is further away than the Overview (a phone). */
export const clampK = (fitK: number, k: number, minK = Infinity) => Math.max(Math.min(fitK * LEVEL.target.overview, minK), Math.min(Math.max(fitK * 4, 320), k));

const zoomTo = (v: View, k: number, sx: number, sy: number): View => {
  const wx = (sx - v.tx) / v.k, wy = (sy - v.ty) / v.k;
  return { k, tx: sx - wx * k, ty: sy - wy * k };
};
/** Zooms by `f` around a point of the stage, inside the zoom limits. */
export const zoomAt = (v: View, fitK: number, f: number, sx: number, sy: number, minK?: number): View => zoomTo(v, clampK(fitK, v.k * f, minK), sx, sy);

/** Keeps a good part of the building on the stage: a drag or a fling never loses it. */
export function keepInSight(v: View, plan: Plan, stage: Size): View {
  const b = worldBounds(plan), mx = Math.min(stage.width * 0.4, (b.x1 - b.x0) * v.k * 0.5), my = Math.min(stage.height * 0.4, (b.y1 - b.y0) * v.k * 0.5);
  return {
    k: v.k,
    tx: Math.max(mx - b.x1 * v.k, Math.min(stage.width - mx - b.x0 * v.k, v.tx)),
    ty: Math.max(my - b.y1 * v.k, Math.min(stage.height - my - b.y0 * v.k, v.ty)),
  };
}

/** Frames a set of cells (a wing), never zooming out past the fit. */
export function frameCells(cells: readonly Cell[], stage: Size, fitK: number, capRatio: number): View {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cells) { x0 = Math.min(x0, c.x * CW); y0 = Math.min(y0, c.y); x1 = Math.max(x1, (c.x + c.w) * CW); y1 = Math.max(y1, c.y + c.h); }
  let k = clampK(fitK, Math.min((stage.width - 160) / (x1 - x0 + 0.6), (stage.height - 120) / (y1 - y0 + 0.6), fitK * capRatio));
  k = Math.max(k, fitK);
  return { k, tx: stage.width / 2 - ((x0 + x1) / 2) * k, ty: stage.height / 2 - ((y0 + y1) / 2) * k };
}

/** The view after nudging a cell fully on screen, or null when it already is. */
export function ensureVisible(c: Cell, v: View, stage: Size): View | null {
  const q = cellRect(c, v), m = 30;
  if (q.x >= m && q.y >= m && q.x + q.w <= stage.width - m && q.y + q.h <= stage.height - m) return null;
  let dx = 0, dy = 0;
  if (q.x < m) dx = m - q.x; else if (q.x + q.w > stage.width - m) dx = stage.width - m - q.x - q.w;
  if (q.y < m) dy = m - q.y; else if (q.y + q.h > stage.height - m) dy = stage.height - m - q.y - q.h;
  return { k: v.k, tx: v.tx + dx, ty: v.ty + dy };
}

/** How much the Hall shows, by its height on screen. */
export function hallTier(h: number): 0 | 1 | 2 | 3 { return h < 150 ? 0 : h > 380 ? 3 : h > 250 ? 2 : 1; }
