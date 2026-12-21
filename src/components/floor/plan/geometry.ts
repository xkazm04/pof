/**
 * Plan geometry (port of the prototype's `app/app.js` geometry, level and group sections). Pure: a view is
 * `{ k, tx, ty }` (k = px per cell height, t = px offset of the world origin); nothing here touches the DOM.
 *
 * Named constants for the owner-approved thresholds (Q0 section 2.3, "magic numbers that are design decisions"):
 * the zoom levels with hysteresis, the zoom step, the room tiers and the Hall tiers.
 */
import { CW, type Bounds, type Cell, type Plan, type PlacedRoom, type WingSignSpot } from './draft';

export interface View { k: number; tx: number; ty: number }
export interface Size { width: number; height: number }
export interface Rect { x: number; y: number; w: number; h: number }

export const LEVELS = ['overview', 'plan', 'detail'] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL = {
  word: { overview: 'Overview', plan: 'Plan', detail: 'Detail' } as Readonly<Record<Level, string>>,
  /** The zoom, as a share of the fit, a click on the switch goes to. */
  target: { overview: 0.84, detail: 1.85 },
  /** Hysteresis: a level is entered and left at different zooms, so it never flickers. */
  ovIn: 0.9, ovOut: 0.96, dtIn: 1.55, dtOut: 1.4,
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

export function cellRect(c: Cell, v: View): Rect {
  const g = gap(v.k);
  return { x: v.tx + c.x * CW * v.k + g / 2, y: v.ty + c.y * v.k + g / 2, w: c.w * CW * v.k - g, h: c.h * v.k - g };
}

export function worldBounds(plan: Plan): Bounds {
  const b = plan.bounds();
  return { x0: b.x0 * CW, y0: b.y0, x1: b.x1 * CW, y1: b.y1 };
}

export function signCenter(plan: Plan, w: Pick<WingSignSpot, 'x' | 'y'>): { x: number; y: number } {
  const b = worldBounds(plan), x = (w.x + 0.5) * CW, y = w.y + 0.5;
  return { x: Math.max(b.x0 - 0.75, Math.min(b.x1 + 0.75, x)), y: Math.max(b.y0 - 0.3, Math.min(b.y1 + 0.3, y)) };
}

function fitBounds(plan: Plan, wings: readonly WingSignSpot[]): Bounds {
  let b = worldBounds(plan);
  for (const w of wings) {
    const c = signCenter(plan, w);
    b = { x0: Math.min(b.x0, c.x - 0.62), y0: Math.min(b.y0, c.y - 0.2), x1: Math.max(b.x1, c.x + 0.62), y1: Math.max(b.y1, c.y + 0.2) };
  }
  return b;
}

const K_MAX = 200;

/** The view that fits the building and its wing signs, sliding or shrinking it clear of the plate (the title). */
export function fitView(plan: Plan, wings: readonly WingSignSpot[], stage: Size, plate: Rect | null): View {
  const padL = 30, padR = 30, padB = 22, padT = 16;
  const b = fitBounds(plan, wings);
  const bw = b.x1 - b.x0 + 0.3, bh = b.y1 - b.y0 + 0.3;
  const calc = (pt: number): View => {
    const k = Math.max(1, Math.min((stage.width - padL - padR) / bw, (stage.height - pt - padB) / bh, K_MAX));
    return { k, tx: padL + (stage.width - padL - padR - (b.x1 - b.x0) * k) / 2 - b.x0 * k, ty: pt + (stage.height - pt - padB - (b.y1 - b.y0) * k) / 2 - b.y0 * k };
  };
  let v = calc(padT);
  if (!plate) return v;
  const pr = { x: plate.x - 6, y: plate.y - 6, w: plate.w + 12, h: plate.h + 12 };
  const cells: Cell[] = [...plan.rooms, plan.hall];
  const hits = (view: View) => cells.some((c) => {
    const q = cellRect(c, view);
    return q.x < pr.x + pr.w && q.x + q.w > pr.x && q.y < pr.y + pr.h && q.y + q.h > pr.y;
  });
  if (hits(v)) {
    let minX = Infinity, maxX = -Infinity;
    for (const r of plan.rooms) { const q = cellRect(r, v); minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x + q.w); }
    // the slide keeps the wing signs on screen too, not only the rooms
    for (const w of wings) maxX = Math.max(maxX, v.tx + (signCenter(plan, w).x + 0.62) * v.k + 8);
    const room = stage.width - padR - maxX;
    if (room > 0) {
      const slide = { ...v, tx: v.tx + Math.min(room, pr.x + pr.w - minX + 8) };
      if (!hits(slide)) return slide;
    }
    v = calc(pr.y + pr.h + 4);
  }
  return v;
}

/** The fit scaled around the building's own centre (the Overview is the fitted building, a step further out). */
export function scaledFit(fit: View, plan: Plan, wings: readonly WingSignSpot[], ratio: number): View {
  const b = fitBounds(plan, wings), wc = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  const sc = { x: fit.tx + wc.x * fit.k, y: fit.ty + wc.y * fit.k }, k = fit.k * ratio;
  return { k, tx: sc.x - wc.x * k, ty: sc.y - wc.y * k };
}

export const clampK = (fitK: number, k: number) => Math.max(fitK * 0.7, Math.min(Math.max(fitK * 4, 320), k));

export function zoomAt(v: View, fitK: number, f: number, sx: number, sy: number): View {
  const k = clampK(fitK, v.k * f), wx = (sx - v.tx) / v.k, wy = (sy - v.ty) / v.k;
  return { k, tx: sx - wx * k, ty: sy - wy * k };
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

/* ---------------------------------------------------------------- room tiers and shapes (Plan zoom) */

export type Shape = 'sq' | 'wide' | 'big' | 'detail';
export function tierOf(w: number, h: number): 0 | 1 | 2 | 3 {
  if (w < 96 || h < 74) return 0;
  if (w >= 300 && h >= 220) return 3;
  if (w >= 190 && h >= 142) return 2;
  return 1;
}
export function shapeOf(r: Cell, tier: number, w: number): Exclude<Shape, 'detail'> {
  if (r.w === 1 && r.h === 1) return tier >= 2 ? 'big' : 'sq';
  if (r.h === 1) return 'wide';
  return w < 180 ? 'sq' : 'big';
}
export function hallTier(h: number): 0 | 1 | 2 | 3 { return h < 150 ? 0 : h > 380 ? 3 : h > 250 ? 2 : 1; }

/* ---------------------------------------------------------------- groups: the Overview level */

export interface GroupShape { group: string; rooms: PlacedRoom[]; b: Bounds; rect: Cell; path: string }

function biggestRect(cells: ReadonlySet<string>, b: Bounds): Cell {
  let best: (Cell & { score: number }) | null = null;
  for (let y0 = b.y0; y0 < b.y1; y0++) for (let x0 = b.x0; x0 < b.x1; x0++) {
    if (!cells.has(`${x0},${y0}`)) continue;
    let maxW = 0;
    while (cells.has(`${x0 + maxW},${y0}`)) maxW++;
    for (let h = 1; y0 + h - 1 < b.y1; h++) {
      let w = 0;
      while (w < maxW && cells.has(`${x0 + w},${y0 + h - 1}`)) w++;
      maxW = w;
      if (!w) break;
      // a wide rectangle takes the picture beside the words; a tall one stacks them, so tall is penalised sooner
      const sw = w * CW, pen = sw >= h ? Math.max(1, sw / h / 4.5) : Math.max(1, h / sw);
      const score = (sw * h) / pen + 0.01 * h;
      if (!best || score > best.score) best = { x: x0, y: y0, w, h, score };
    }
  }
  return best ?? { x: b.x0, y: b.y0, w: 1, h: 1 };
}

/** The footprint of a set of cells as rounded, slightly inset loops (world units, x already in CW). */
function outline(cells: ReadonlySet<string>): string {
  const edges = new Map<string, [number, number][]>();
  const add = (ax: number, ay: number, bx: number, by: number) => {
    const k = `${ax},${ay}`;
    edges.set(k, [...(edges.get(k) ?? []), [bx, by]]);
  };
  for (const k of cells) {
    const [x, y] = k.split(',').map(Number);
    if (!cells.has(`${x},${y - 1}`)) add(x, y, x + 1, y);
    if (!cells.has(`${x + 1},${y}`)) add(x + 1, y, x + 1, y + 1);
    if (!cells.has(`${x},${y + 1}`)) add(x + 1, y + 1, x, y + 1);
    if (!cells.has(`${x - 1},${y}`)) add(x, y + 1, x, y);
  }
  let d = '';
  const D = 0.055, R = 0.16;
  for (const start of [...edges.keys()]) {
    while (edges.get(start)?.length) {
      const loop: [number, number][] = [];
      let cur = start.split(',').map(Number) as [number, number];
      let guard = 0;
      do {
        const list = edges.get(`${cur[0]},${cur[1]}`);
        if (!list?.length) break;
        const nx = list.shift() as [number, number];
        loop.push(cur);
        cur = nx;
      } while (`${cur[0]},${cur[1]}` !== start && ++guard < 999);
      const n = loop.length;
      const pts = loop.filter((p, i) => {
        const a = loop[(i - 1 + n) % n], b = loop[(i + 1) % n];
        return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
      });
      if (pts.length < 3) continue;
      const m = pts.length;
      const ins = pts.map((p, i) => {
        const a = pts[(i - 1 + m) % m], b = pts[(i + 1) % m];
        const d1 = [Math.sign(p[0] - a[0]), Math.sign(p[1] - a[1])], d2 = [Math.sign(b[0] - p[0]), Math.sign(b[1] - p[1])];
        return [p[0] * CW + D * (-d1[1] - d2[1]), p[1] + D * (d1[0] + d2[0])] as [number, number];
      });
      ins.forEach((p, i) => {
        const a = ins[(i - 1 + m) % m], b = ins[(i + 1) % m];
        const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), r = Math.min(R, la / 2, lb / 2);
        const A = [p[0] + ((a[0] - p[0]) * r) / la, p[1] + ((a[1] - p[1]) * r) / la], B = [p[0] + ((b[0] - p[0]) * r) / lb, p[1] + ((b[1] - p[1]) * r) / lb];
        d += `${i ? 'L' : 'M'}${A[0].toFixed(3)} ${A[1].toFixed(3)}Q${p[0].toFixed(3)} ${p[1].toFixed(3)} ${B[0].toFixed(3)} ${B[1].toFixed(3)}`;
      });
      d += 'Z';
    }
  }
  return d;
}

export function groupShapes(plan: Plan, order: readonly string[]): GroupShape[] {
  const out: GroupShape[] = [];
  for (const g of order) {
    const rooms = plan.rooms.filter((r) => r.group === g);
    if (!rooms.length) continue;
    const cells = new Set<string>();
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const r of rooms) {
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) cells.add(`${x},${y}`);
      b.x0 = Math.min(b.x0, r.x); b.y0 = Math.min(b.y0, r.y); b.x1 = Math.max(b.x1, r.x + r.w); b.y1 = Math.max(b.y1, r.y + r.h);
    }
    out.push({ group: g, rooms, b, rect: biggestRect(cells, b), path: outline(cells) });
  }
  return out;
}
