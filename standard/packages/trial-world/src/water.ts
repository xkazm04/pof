/**
 * The river surface (world revision 2, plan P8, ledger R19; a recipe with `water`). The river is level, so its surface
 * is a flat sheet at the world function's `waterline`, in two representations:
 *
 * - Per cell: a mesh on a square lattice of `round(cellSize / cellStep)` steps a side on the GLOBAL lattice (vertex
 *   `I` of the world sits at `origin + I * cellSize / n`, the same number in both cells that share it), keeping every
 *   lattice square whose centre lies within `waterHalfWidth + bankReach + step / sqrt 2` of the river's centreline
 *   (`fn.river.across`): every point within `bankReach` of the water is then covered, and the sheet's outer edge lies
 *   under the bank, where the terrain is above the waterline and hides it by depth. The cut at a cell border is a lattice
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
import type { Recipe } from './recipe.ts';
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
 * The kept squares of the lattice `origin + I * span / n` (global index I) over the frame [i0, i0 + count) on both axes,
 * meshed. Undefined when no square is kept.
 */
function latticeSheet(
  fn: WorldFn, reach: number, step: { span: number; n: number }, frame: { i0: number; j0: number; count: number; originX: number; originZ: number },
  t: [number, number, number], side: number, tile: number, height: (x: number, z: number) => number,
): WaterMesh | undefined {
  const { span, n } = step;
  const h = span / n;
  const limit = fn.river.waterHalfWidth + reach + h * Math.SQRT1_2;
  const X = (I: number): number => frame.originX + (I * span) / n;
  const Z = (J: number): number => frame.originZ + (J * span) / n;
  const C = frame.count;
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
      depth.push(depthByte(fn.waterline, height(x, z)));
    }
    return index[k];
  };
  for (let j = 0; j < C; j++) {
    for (let i = 0; i < C; i++) {
      const cx = frame.originX + ((frame.i0 + i + 0.5) * span) / n;
      const cz = frame.originZ + ((frame.j0 + j + 0.5) * span) / n;
      if (Math.abs(fn.river.across(cx, cz)) >= limit) continue;
      const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1);
      tris.push(a, c, b, b, c, d);
    }
  }
  if (tris.length === 0) return undefined;
  return { t, positions: new Float64Array(pos), uvs: new Float64Array(uv), depth: new Uint8Array(depth), indices: new Uint32Array(tris), side };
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
