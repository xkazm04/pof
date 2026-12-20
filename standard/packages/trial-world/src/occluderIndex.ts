/**
 * A uniform grid over occluder boxes' horizontal footprints, for the terrain bake: "which boxes overlap
 * this rectangle" in time that follows the boxes near the rectangle, not the total.
 *
 * A query returns exactly the boxes whose closed footprint [min, max] in x and z overlaps the closed
 * rectangle (the same test as a brute-force filter): the grid only narrows the candidates, and every
 * candidate is checked exactly. Boxes outside the grid's extent are clamped into its edge cells, so a
 * query anywhere still finds them. `rayHitsBox` is the exact ray test the bake and the placement samples share.
 */
import type { Occluder } from './bake.ts';

export interface OccluderIndex {
  /**
   * Writes the indices (into the indexed array) of every box whose footprint overlaps
   * [x0, x1] x [z0, z1] into `out`, each once and in no particular order; returns how many.
   * `out` must hold at least as many entries as there are boxes.
   */
  query(x0: number, x1: number, z0: number, z1: number, out: Int32Array): number;
}

/** At most this many cells along an axis; the cell grows instead. */
const MAX_CELLS = 512;

export function createOccluderIndex(boxes: readonly Occluder[], cellSize: number): OccluderIndex {
  if (!(cellSize > 0) || !Number.isFinite(cellSize)) throw new RangeError(`cellSize ${cellSize} is not a positive number`);
  const n = boxes.length;
  const bx0 = new Float64Array(n), bz0 = new Float64Array(n), bx1 = new Float64Array(n), bz1 = new Float64Array(n);
  let ex0 = Infinity, ez0 = Infinity, ex1 = -Infinity, ez1 = -Infinity;
  for (let b = 0; b < n; b++) {
    bx0[b] = boxes[b].min[0];
    bz0[b] = boxes[b].min[2];
    bx1[b] = boxes[b].max[0];
    bz1[b] = boxes[b].max[2];
    if (bx0[b] < ex0) ex0 = bx0[b];
    if (bz0[b] < ez0) ez0 = bz0[b];
    if (bx1[b] > ex1) ex1 = bx1[b];
    if (bz1[b] > ez1) ez1 = bz1[b];
  }
  if (n === 0) return { query: () => 0 };

  const cell = Math.max(cellSize, (ex1 - ex0) / MAX_CELLS, (ez1 - ez0) / MAX_CELLS);
  const cw = Math.max(1, Math.min(MAX_CELLS, Math.floor((ex1 - ex0) / cell) + 1));
  const ch = Math.max(1, Math.min(MAX_CELLS, Math.floor((ez1 - ez0) / cell) + 1));
  const cx = (v: number): number => { const c = Math.floor((v - ex0) / cell); return c < 0 ? 0 : c >= cw ? cw - 1 : c; };
  const cz = (v: number): number => { const c = Math.floor((v - ez0) / cell); return c < 0 ? 0 : c >= ch ? ch - 1 : c; };

  // Cells as a compressed list: start[c] .. start[c + 1] in `items`.
  const start = new Int32Array(cw * ch + 1);
  for (let b = 0; b < n; b++) {
    for (let j = cz(bz0[b]), j1 = cz(bz1[b]); j <= j1; j++) for (let i = cx(bx0[b]), i1 = cx(bx1[b]); i <= i1; i++) start[j * cw + i + 1]++;
  }
  for (let c = 0; c < cw * ch; c++) start[c + 1] += start[c];
  const items = new Int32Array(start[cw * ch]);
  const fill = start.slice(0, cw * ch);
  for (let b = 0; b < n; b++) {
    for (let j = cz(bz0[b]), j1 = cz(bz1[b]); j <= j1; j++) for (let i = cx(bx0[b]), i1 = cx(bx1[b]); i <= i1; i++) items[fill[j * cw + i]++] = b;
  }

  // A box spanning several cells is reported once: stamp it with the query's number.
  const seen = new Uint32Array(n);
  let stamp = 0;
  return {
    query(x0, x1, z0, z1, out) {
      if (!(x0 <= x1) || !(z0 <= z1)) return 0;
      if (++stamp === 0xffffffff) {
        seen.fill(0);
        stamp = 1;
      }
      let count = 0;
      for (let j = cz(z0), j1 = cz(z1); j <= j1; j++) {
        for (let i = cx(x0), i1 = cx(x1); i <= i1; i++) {
          for (let p = start[j * cw + i], e = start[j * cw + i + 1]; p < e; p++) {
            const b = items[p];
            if (seen[b] === stamp) continue;
            seen[b] = stamp;
            if (bx1[b] >= x0 && bx0[b] <= x1 && bz1[b] >= z0 && bz0[b] <= z1) out[count++] = b;
          }
        }
      }
      return count;
    },
  };
}

/**
 * Whether the ray o + t d meets the box [x0, x1] x [y0, y1] x [z0, z1] for some t in [0, tMax]. Scalar
 * arguments and the three slabs unrolled, x then y then z, so the lattice loop allocates nothing.
 */
export function rayHitsBox(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tMax: number,
  x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
): boolean {
  let t0 = 0;
  let t1 = tMax;
  let ta: number, tb: number, u: number;
  if (Math.abs(dx) < 1e-12) {
    if (ox < x0 || ox > x1) return false;
  } else {
    ta = (x0 - ox) / dx;
    tb = (x1 - ox) / dx;
    if (ta > tb) { u = ta; ta = tb; tb = u; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  if (Math.abs(dy) < 1e-12) {
    if (oy < y0 || oy > y1) return false;
  } else {
    ta = (y0 - oy) / dy;
    tb = (y1 - oy) / dy;
    if (ta > tb) { u = ta; ta = tb; tb = u; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  if (Math.abs(dz) < 1e-12) {
    if (oz < z0 || oz > z1) return false;
  } else {
    ta = (z0 - oz) / dz;
    tb = (z1 - oz) / dz;
    if (ta > tb) { u = ta; ta = tb; tb = u; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  return true;
}

/**
 * A box turned about the vertical axis (world revision 2's far occluders, ledger R27): a rectangle of half extents
 * `hx`, `hz` centred at (`cx`, `cz`), turned by `yaw` (geometry2d's convention: local +x lies along (cos yaw, -sin yaw)),
 * from `bottom` to `top`. `entity` names the site it stands for, so a placement can leave its own out.
 */
export interface TurnedBox {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  yaw: number;
  bottom: number;
  top: number;
  entity?: number;
}

/** The axis-aligned bounds of a turned box (what a spatial index over it holds). */
export function turnedBounds(b: TurnedBox): Occluder {
  const c = Math.abs(Math.cos(b.yaw)), s = Math.abs(Math.sin(b.yaw));
  const ex = b.hx * c + b.hz * s, ez = b.hx * s + b.hz * c;
  return { min: [b.cx - ex, b.bottom, b.cz - ez], max: [b.cx + ex, b.top, b.cz + ez] };
}

/** Whether the ray o + t d meets the turned box for some t in [0, tMax]: the ray turned into the box's frame, then the slabs. */
export function rayHitsTurnedBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tMax: number, b: TurnedBox): boolean {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  const px = ox - b.cx, pz = oz - b.cz;
  // World to local is the turn by -yaw: (x c - z s, x s + z c).
  return rayHitsBox(px * c - pz * s, oy, px * s + pz * c, dx * c - dz * s, dy, dx * s + dz * c, tMax, -b.hx, b.bottom, -b.hz, b.hx, b.top, b.hz);
}

/**
 * The sky term of one box (the bake's orm.r measure, shared with the placement samples): the tangent of the horizon the
 * box makes, seen from height `h0` at (x, z) along the level unit direction (c, sn), within `reach` metres; 0 when it is
 * not in that direction or lies wholly below, Infinity when the point is under it. Rectangle [x0, x1] x [z0, z1].
 */
export function boxHorizon(x: number, z: number, h0: number, c: number, sn: number, reach: number, x0: number, z0: number, x1: number, z1: number, bottom: number, top: number): number {
  let t0 = -Infinity, t1 = Infinity, ta: number, tb: number;
  if (Math.abs(c) < 1e-12) {
    if (x < x0 || x > x1) return 0;
  } else {
    ta = (x0 - x) / c;
    tb = (x1 - x) / c;
    t0 = Math.max(t0, Math.min(ta, tb));
    t1 = Math.min(t1, Math.max(ta, tb));
  }
  if (Math.abs(sn) < 1e-12) {
    if (z < z0 || z > z1) return 0;
  } else {
    ta = (z0 - z) / sn;
    tb = (z1 - z) / sn;
    t0 = Math.max(t0, Math.min(ta, tb));
    t1 = Math.min(t1, Math.max(ta, tb));
  }
  if (t0 > t1 || t1 <= 0 || t0 > reach) return 0;
  if (t0 > 0) return Math.max(0, (top - h0) / t0); // the near top edge
  if (bottom <= h0) return top > h0 ? Infinity : 0; // under it (or buried)
  return (bottom - h0) / t1; // overhead: from the far bottom edge up
}

/** `boxHorizon` of a turned box: the point and the direction turned into its frame. */
export function turnedHorizon(x: number, z: number, h0: number, c: number, sn: number, reach: number, b: TurnedBox): number {
  const yc = Math.cos(b.yaw), ys = Math.sin(b.yaw);
  const px = x - b.cx, pz = z - b.cz;
  return boxHorizon(px * yc - pz * ys, px * ys + pz * yc, h0, c * yc - sn * ys, c * ys + sn * yc, reach, -b.hx, -b.hz, b.hx, b.hz, b.bottom, b.top);
}
