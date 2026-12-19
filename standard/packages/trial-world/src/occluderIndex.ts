/**
 * A uniform grid over occluder boxes' horizontal footprints, for the terrain bake: "which boxes overlap
 * this rectangle" in time that follows the boxes near the rectangle, not the total.
 *
 * A query returns exactly the boxes whose closed footprint [min, max] in x and z overlaps the closed
 * rectangle (the same test as a brute-force filter): the grid only narrows the candidates, and every
 * candidate is checked exactly. Boxes outside the grid's extent are clamped into its edge cells, so a
 * query anywhere still finds them.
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
