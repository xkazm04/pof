/**
 * The river surface (world revision 2, plan P8, ledger R19; a recipe with `water`). The river is level, so its surface
 * is a flat sheet at the world function's `waterline`, in two representations:
 *
 * - Per cell: a mesh on a square lattice of `round(cellSize / cellStep)` steps a side on the GLOBAL lattice (vertex
 *   `I` of the world sits at `origin + I * cellSize / n`, the same number in both cells that share it), keeping every
 *   lattice square whose centre lies within `waterHalfWidth + bankReach + step / sqrt 2` of the river's centreline
 *   (`fn.river.across`), so every point within `bankReach` of the water is covered, and every square next to it whose
 *   drawn terrain is not yet SHORE_MARGIN above the waterline: the sheet's outer edge lies under the bank by at least
 *   that margin, where the terrain hides it by depth (R48). In deep open water, blocks of OPEN_BLOCK squares are one fan
 *   each, joined to the finer squares without a T-junction (`latticeSheet`). The cut at a cell border is a lattice
 *   line, so the two meshes that meet there share every border vertex bit for bit. Placed in the cell's detail and
 *   coarse layers at the cell's minimum corner on the waterline, entity `cellEntityId(x, z, WATER_LOCAL)`.
 * - The fallback: one mesh of the whole river on a lattice of `round(extent / fallbackStep)` steps, kept by the same
 *   rule, in the grid's frame `WATER_FALLBACK_DROP` below the waterline, in the root layer, entity
 *   `reservedEntityBase + WATER_FALLBACK_OFFSET`. Where a cell's surface is drawn it lies above the fallback and hides
 *   it; where it is not, the fallback is the river.
 *
 * Every vertex carries the water's depth there in its colour's alpha (rgb white): `(waterline - h) /
 * WATER_DEPTH_RANGE_METRES` clamped to 0..1 as 0..255, where h is the height of the terrain triangles the runtime draws
 * for a cell mesh (grounding.ts `drawnHeight`) and the world height for the fallback. A vertex in the bank has depth 0.
 *
 * Quantisation. PMS1 quantises positions and uvs over each mesh's own bounds, so two meshes with different bounds would
 * quantise one border vertex differently. Every water mesh therefore holds two vertices no triangle uses, at its frame's
 * corners (local 0, 0, 0 and side, 0, side): every cell mesh's bounds are its whole cell and the same local position
 * quantises to the same code in every cell, so border vertices decode bit for bit. `uv0` is the local position over
 * `tileMetres`, which divides the cell size and the grid origin (recipe.ts), so it is the world position's phase on the
 * tile and the waves run on across cells without a seam.
 */
import { WATER_DEPTH_RANGE_METRES } from '@pof-std/contracts';
import type { PreparedMesh, RawImage } from '@pof-std/engine-cook';
import { cellBounds, cellEntityId, ENTITIES_PER_CELL, PMS1_FLAGS, type Grid } from '@pof-std/engine-world';
import type { RockGround } from './grounding.ts';
import { CELL_COARSE_STRIDE, type Recipe } from './recipe.ts';
import type { WorldFn } from './worldFn.ts';

/**
 * A cell's river surface is its last cell-local entity. Locals: 0 the cell's terrain, 1..64 the rocks (revision 2 caps
 * them at 64 per cell, revision 1 at 24), 2047 the water; nothing else uses the range.
 */
export const WATER_LOCAL = ENTITIES_PER_CELL - 1;
/**
 * The fallback's entity is `reservedEntityBase + WATER_FALLBACK_OFFSET`: after the town's props (4160 + 512), before
 * the shard terrain (8192), clear of the buildings (64 n .. 64 n + 63), the abutments (4096, 4097) and the bridge
 * spans (4098 + 62).
 */
export const WATER_FALLBACK_OFFSET = 8191;
/** The fallback lies this far below the waterline, so a drawn cell surface always hides it. */
export const WATER_FALLBACK_DROP = 0.03;
/** The water's base colour, sRGB: a murky green river, what the unlit drawing shows until lit drawing exists. */
export const WATER_COLOUR: readonly [number, number, number] = [56, 84, 82];
/** The slot name of the water mesh's one primitive. */
export const WATER_SLOT = 'water';

export interface WaterMesh {
  /** The placement's translation: the frame's minimum corner, at the surface's height. */
  t: [number, number, number];
  /** Local x, y, z per vertex (y is 0). */
  positions: Float64Array;
  /** Local x and z over the tile size, per vertex. */
  uvs: Float64Array;
  /** The depth, 0..255, per vertex. */
  depth: Uint8Array;
  /** Triangles, wound as the terrain's: (a, c, b) and (b, c, d) of each lattice square. */
  indices: Uint32Array;
  /** The frame's side in metres: the cell size, or the grid's extent for the fallback. */
  side: number;
}

/** The entity of cell (x, z)'s river surface. */
export const waterEntity = (g: Grid, x: number, z: number): number => cellEntityId(g, x, z, WATER_LOCAL);

const depthByte = (waterline: number, h: number): number =>
  Math.round(Math.min(1, Math.max(0, (waterline - h) / WATER_DEPTH_RANGE_METRES)) * 255);

/**
 * The least height of the drawn terrain above the waterline along a cell surface's outline (metres, R48), in both
 * layers the surface is drawn in: the cell's detail terrain and its coarse terrain (the same heightfield at
 * CELL_COARSE_STRIDE). The bank's foot is nearly flat (the profile leaves the waterline with zero slope), so a sheet cut
 * by distance alone ended 2.7 cm under the detail terrain and up to 22 cm ABOVE the coarse terrain's 2 m triangles.
 */
export const SHORE_MARGIN = 0.05;
/** How far past the distance rule the shore rule may extend a cell surface (metres): the bank is well above the margin there. */
const SHORE_REACH = 4;
/** An open block is this many lattice squares a side (2 m at 0.5 m): see `latticeSheet`. */
export const OPEN_BLOCK = 4;

/** One number per lattice index pair (global indices from -16 up to about a million). */
const latticeKey = (I: number, J: number): number => (J + 16) * 1_048_576 + I + 16;

/** How a cell surface is cut beyond the distance rule (the fallback uses neither). */
interface SheetRules {
  /**
   * The shore rule: the lowest drawn terrain along the lattice edge (ax, az)-(bx, bz), every layer the surface is drawn
   * in. Absent: the distance rule alone.
   */
  shore?: (ax: number, az: number, bx: number, bz: number) => number;
  /** Mesh a block of OPEN_BLOCK x OPEN_BLOCK squares as one fan where the depth saturates. */
  open: boolean;
}

/**
 * The kept squares of the lattice `origin + I * span / n` (global index I) over the frame [i0, i0 + count) on both axes,
 * meshed. Undefined when no square is kept.
 *
 * A square is kept when its centre lies within `waterHalfWidth + reach + step / sqrt 2` of the centreline (the distance
 * rule) or, with `rules.shore`, when it lies within SHORE_REACH beyond that and the drawn terrain along one of
 * its four edges comes less than SHORE_MARGIN above the waterline (the shore rule). An outline edge is an edge of a
 * dropped square, so the whole of it is under the bank by the margin in every layer.
 *
 * With `rules.open`, the squares are taken in blocks of OPEN_BLOCK a side (blocks are aligned to the global lattice, so
 * both cells at a border agree on them): a block whose squares are all kept and whose every lattice vertex has the
 * saturated depth 255 is open water and is meshed as a fan from its centre vertex. A side of the fan carries the
 * lattice vertices between its corners unless the block across it is open too, so no vertex of a neighbour lies inside
 * a fan edge (no T-junction, also across a cell border). Every other block is meshed square by square. The coarse fan
 * carries exactly what the squares would: the surface is flat, uv is linear in position and the depth is constant.
 */
function latticeSheet(
  fn: WorldFn, reach: number, step: { span: number; n: number }, frame: { i0: number; j0: number; count: number; originX: number; originZ: number },
  t: [number, number, number], side: number, tile: number, height: (x: number, z: number) => number, rules: SheetRules = { open: false },
): WaterMesh | undefined {
  const { span, n } = step;
  const h = span / n;
  const limit = fn.river.waterHalfWidth + reach + h * Math.SQRT1_2;
  const X = (I: number): number => frame.originX + (I * span) / n;
  const Z = (J: number): number => frame.originZ + (J * span) / n;
  const C = frame.count;
  const heights = new Map<number, number>();
  const nodeHeight = (I: number, J: number): number => {
    const key = latticeKey(I, J);
    let v = heights.get(key);
    if (v === undefined) {
      v = height(X(I), Z(J));
      heights.set(key, v);
    }
    return v;
  };
  const keptCache = new Map<number, boolean>();
  const kept = (I: number, J: number): boolean => {
    const key = latticeKey(I, J);
    let k = keptCache.get(key);
    if (k !== undefined) return k;
    const a = Math.abs(fn.river.across(frame.originX + ((I + 0.5) * span) / n, frame.originZ + ((J + 0.5) * span) / n));
    k = a < limit;
    if (!k && rules.shore !== undefined && a < limit + SHORE_REACH) {
      const [x0, x1, z0, z1] = [X(I), X(I + 1), Z(J), Z(J + 1)];
      const low = Math.min(rules.shore(x0, z0, x1, z0), rules.shore(x1, z0, x1, z1), rules.shore(x0, z1, x1, z1), rules.shore(x0, z0, x0, z1));
      k = low < fn.waterline + SHORE_MARGIN;
    }
    keptCache.set(key, k);
    return k;
  };
  const B = OPEN_BLOCK;
  const blocks = rules.open && n % B === 0 && C % B === 0 && frame.i0 % B === 0 && frame.j0 % B === 0;
  const openCache = new Map<number, boolean>();
  const open = (bi: number, bj: number): boolean => {
    const key = latticeKey(bi, bj);
    let o = openCache.get(key);
    if (o !== undefined) return o;
    o = true;
    for (let b = 0; b <= B && o; b++) {
      for (let a = 0; a <= B && o; a++) {
        if (a < B && b < B && !kept(bi * B + a, bj * B + b)) o = false;
        else if (depthByte(fn.waterline, nodeHeight(bi * B + a, bj * B + b)) !== 255) o = false;
      }
    }
    openCache.set(key, o);
    return o;
  };
  const index = new Int32Array((C + 1) * (C + 1)).fill(-1);
  const pos: number[] = [];
  const uv: number[] = [];
  const depth: number[] = [];
  const tris: number[] = [];
  const vertex = (i: number, j: number): number => {
    const k = j * (C + 1) + i;
    if (index[k] < 0) {
      const x = X(frame.i0 + i);
      const z = Z(frame.j0 + j);
      const lx = x - t[0];
      const lz = z - t[2];
      index[k] = pos.length / 3;
      pos.push(lx, 0, lz);
      uv.push(lx / tile, lz / tile);
      depth.push(depthByte(fn.waterline, nodeHeight(frame.i0 + i, frame.j0 + j)));
    }
    return index[k];
  };
  const square = (i: number, j: number): void => {
    if (!kept(frame.i0 + i, frame.j0 + j)) return;
    const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1);
    tris.push(a, c, b, b, c, d);
  };
  /** The fan of the open block whose frame-local minimum corner is (i, j), over its outline in order around the block. */
  const fan = (i: number, j: number): void => {
    const bi = (frame.i0 + i) / B, bj = (frame.j0 + j) / B;
    const ring: [number, number][] = [];
    const sideOf = (from: [number, number], dir: [number, number], whole: boolean): void => {
      for (let s = 0; s < B; s += whole ? 1 : B) ring.push([from[0] + dir[0] * s, from[1] + dir[1] * s]);
    };
    sideOf([i, j], [1, 0], !open(bi, bj - 1));
    sideOf([i + B, j], [0, 1], !open(bi + 1, bj));
    sideOf([i + B, j + B], [-1, 0], !open(bi, bj + 1));
    sideOf([i, j + B], [0, -1], !open(bi - 1, bj));
    const ci = i + B / 2, cj = j + B / 2;
    const centre = vertex(ci, cj);
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k], q = ring[(k + 1) % ring.length];
      // Wound as the squares are: the order (centre, p, q) whose xz cross product is positive faces up.
      const up = (p[1] - cj) * (q[0] - ci) - (p[0] - ci) * (q[1] - cj) > 0;
      const vp = vertex(p[0], p[1]), vq = vertex(q[0], q[1]);
      tris.push(centre, up ? vp : vq, up ? vq : vp);
    }
  };
  if (blocks) {
    for (let j = 0; j < C; j += B) {
      for (let i = 0; i < C; i += B) {
        if (open((frame.i0 + i) / B, (frame.j0 + j) / B)) {
          fan(i, j);
          continue;
        }
        for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) square(i + a, j + b);
      }
    }
  } else {
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) square(i, j);
  }
  if (tris.length === 0) return undefined;
  return { t, positions: new Float64Array(pos), uvs: new Float64Array(uv), depth: new Uint8Array(depth), indices: new Uint32Array(tris), side };
}

/**
 * The lowest drawn terrain along a segment that lies inside one square of the height lattice (a water lattice edge on
 * the height lattice, or shorter): the detail triangles are linear along it, so its ends; the coarse layer's triangles
 * (the cell heightfield at CELL_COARSE_STRIDE, canonical diagonal) are linear on each side of their diagonal, so its
 * ends and the point where it crosses that diagonal.
 */
function shoreLow(recipe: Recipe, ground: RockGround): (ax: number, az: number, bx: number, bz: number) => number {
  const g = recipe.grid;
  const s = CELL_COARSE_STRIDE * recipe.heightSpacing;
  const node = (i: number, j: number): number => ground.drawnHeight(g.originX + i * s, g.originZ + j * s);
  const coarse = (x: number, z: number, i: number, j: number): number => {
    const fx = (x - g.originX) / s - i, fz = (z - g.originZ) / s - j;
    const a = node(i, j), b = node(i + 1, j), c = node(i, j + 1), d = node(i + 1, j + 1);
    return fx + fz <= 1 ? a + fx * (b - a) + fz * (c - a) : d + (1 - fx) * (c - d) + (1 - fz) * (b - d);
  };
  return (ax, az, bx, bz) => {
    const i = Math.floor(((ax + bx) / 2 - g.originX) / s), j = Math.floor(((az + bz) / 2 - g.originZ) / s);
    let low = Math.min(ground.drawnHeight(ax, az), ground.drawnHeight(bx, bz), coarse(ax, az, i, j), coarse(bx, bz, i, j));
    const fa = (ax - g.originX) / s - i + (az - g.originZ) / s - j - 1, fb = (bx - g.originX) / s - i + (bz - g.originZ) / s - j - 1;
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) {
      const u = fa / (fa - fb);
      low = Math.min(low, coarse(ax + (bx - ax) * u, az + (bz - az) * u, i, j));
    }
    return low;
  };
}

/** Cell (x, z)'s river surface, or undefined when the river does not reach the cell. */
export function waterCellMesh(recipe: Recipe, fn: WorldFn, ground: RockGround, x: number, z: number): WaterMesh | undefined {
  const w = recipe.water;
  if (w === undefined) throw new Error(`waterCellMesh: recipe ${recipe.id} has no water block`);
  const g = recipe.grid;
  const b = cellBounds(g, x, z);
  const n = Math.max(1, Math.round(g.cellSize / w.cellStep));
  return latticeSheet(
    fn, w.bankReach, { span: g.cellSize, n }, { i0: x * n, j0: z * n, count: n, originX: g.originX, originZ: g.originZ },
    [b.minX, fn.waterline, b.minZ], g.cellSize, w.tileMetres, (px, pz) => ground.drawnHeight(px, pz),
    { shore: shoreLow(recipe, ground), open: true },
  );
}

/** The whole river as one coarse mesh for the root layer, or undefined when the river misses the grid. */
export function waterFallbackMesh(recipe: Recipe, fn: WorldFn): WaterMesh | undefined {
  const w = recipe.water;
  if (w === undefined) throw new Error(`waterFallbackMesh: recipe ${recipe.id} has no water block`);
  const g = recipe.grid;
  const L = g.cellsX * g.cellSize;
  const n = Math.max(1, Math.round(L / w.fallbackStep));
  return latticeSheet(
    fn, w.bankReach, { span: L, n }, { i0: 0, j0: 0, count: n, originX: g.originX, originZ: g.originZ },
    [g.originX, fn.waterline - WATER_FALLBACK_DROP, g.originZ], L, w.tileMetres, (px, pz) => fn.height(px, pz),
  );
}

/**
 * The mesh as `encodePms1` takes it: one slot, one LOD (the coarse layers draw the same mesh), normals up, tangents
 * along +x (the normal map's +x is +u, its +y toward row 0 is -v, so -z), `uv0`, colour (255, 255, 255, depth), and the
 * two frame-corner vertices no triangle uses (see the header).
 */
export function preparedWater(name: string, m: WaterMesh, tile: number): PreparedMesh {
  const n = m.positions.length / 3 + 2;
  const positions = new Float32Array(n * 3);
  positions.set(m.positions);
  positions.set([0, 0, 0, m.side, 0, m.side], n * 3 - 6);
  const uvs = new Float32Array(n * 2);
  uvs.set(m.uvs);
  uvs.set([0, 0, m.side / tile, m.side / tile], n * 2 - 4);
  const normals = new Float32Array(n * 3);
  const tangents = new Float32Array(n * 4);
  const colors = new Uint8Array(n * 4).fill(255);
  for (let v = 0; v < n; v++) {
    normals[v * 3 + 1] = 1;
    tangents[v * 4] = 1;
    tangents[v * 4 + 3] = 1;
    colors[v * 4 + 3] = v < m.depth.length ? m.depth[v] : 0;
  }
  return {
    name,
    slots: [WATER_SLOT],
    flags: PMS1_FLAGS.normal | PMS1_FLAGS.tangent | PMS1_FLAGS.uv0 | PMS1_FLAGS.color0,
    vertexCount: n,
    positions, normals, tangents, uvs, colors,
    lods: [{ errorMetres: 0, indices: m.indices, ranges: [{ first: 0, count: m.indices.length }] }],
    min: [0, 0, 0],
    max: [m.side, 0, m.side],
  };
}

/** The waves: integer wave vectors over the tile (so the sum is periodic on it), amplitude, phase. */
const WAVES: readonly [number, number, number, number][] = [
  [3, 1, 0.3, 0.4], [-2, 4, 0.22, 1.9], [5, -3, 0.14, 3.1], [1, 7, 0.09, 5.2], [-7, -2, 0.07, 0.8], [9, 4, 0.05, 2.6], [-4, -9, 0.04, 4.4],
];
/**
 * Scales the waves' slopes into the normal: a gentle ripple. The map alone tilts about 5.8 degrees RMS and 12.7 at
 * most; the renderer's two samples combined about 8 RMS and 21 at most (Astra, round 10, ledger R48). At 0.06 the
 * combined tilt was 35 degrees RMS and half the river reflected the ground at a low view.
 */
const WAVE_STRENGTH = 0.012;

/**
 * A tangent-space normal map of small waves, `side` x `side`, seamless at its edges: the normal of a sum of sine
 * waves with whole periods across the tile, sampled at texel centres. +x toward column +1, +y toward row 0.
 */
export function waveNormalImage(side: number): RawImage {
  const rgba = new Uint8Array(side * side * 4);
  const enc = (v: number): number => Math.round((v * 0.5 + 0.5) * 255);
  for (let y = 0; y < side; y++) {
    const v = (y + 0.5) / side;
    for (let x = 0; x < side; x++) {
      const u = (x + 0.5) / side;
      let du = 0, dv = 0;
      for (const [a, b, amp, phase] of WAVES) {
        const c = amp * 2 * Math.PI * Math.cos(2 * Math.PI * (a * u + b * v) + phase);
        du += c * a;
        dv += c * b;
      }
      // The surface rises with H(u, v); image +y is -v, so the normal is (-dH/du, +dH/dv, 1) scaled.
      const nx = -du * WAVE_STRENGTH, ny = dv * WAVE_STRENGTH;
      const l = Math.hypot(nx, ny, 1);
      const o = (y * side + x) * 4;
      rgba[o] = enc(nx / l);
      rgba[o + 1] = enc(ny / l);
      rgba[o + 2] = enc(1 / l);
      rgba[o + 3] = 255;
    }
  }
  return { width: side, height: side, rgba };
}

/** The water material's two images: an 8 x 8 flat base colour and the 256 x 256 wave normal map. */
export function waterImages(): { baseColor: RawImage; normal: RawImage } {
  const base = new Uint8Array(8 * 8 * 4);
  for (let i = 0; i < 64; i++) base.set([...WATER_COLOUR, 255], i * 4);
  return { baseColor: { width: 8, height: 8, rgba: base }, normal: waveNormalImage(256) };
}
