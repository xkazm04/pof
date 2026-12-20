/**
 * Grounding a rock (world revision 2, plan P6, Task 4 ruling 4): a rock is tilted to the ground under it and
 * sunk into it, then its own lowest vertices are checked against the terrain the runtime draws.
 *
 * - The support plane: a least-squares plane through the smooth world height (`fn.height`) on a 5 x 5 grid over
 *   the rock's footprint, scaled and turned by its yaw.
 * - The tilt: the rock's up axis turns onto the plane's normal, at most `tiltMaxDegrees` from vertical (a
 *   steeper normal is blended toward up until it is at the cap). The rotation is the yaw about +Y first, then
 *   the tilt: a full quaternion.
 * - The burial: the base's centre is set `share * height` (height scaled) below the drawn ground at the rock's
 *   centre.
 * - The bottom check: the mesh vertices in the lowest sixth of the asset's height, transformed, against the
 *   height of the terrain TRIANGLES the runtime draws (`groundHeightAt` of engine-world on the canonical
 *   triangles of the quantised cell heightfields, `drawnHeight` here). If any is more than `GAP_MAX` above it,
 *   the rock is lowered until the highest is `GAP_TARGET` above. A rock that would then be buried past
 *   `BURIAL_MAX` of its height (the drawn ground at its centre minus the base's centre, over the scaled
 *   height) is refused.
 *
 * `rockBox` is the rock's collision and bake occluder box: the world axis-aligned bounds of the eight corners
 * of the mesh's local bounds, fully rotated, scaled and moved, with the bottom raised to the lowest drawn
 * ground under the box (a buried part casts nothing), so it holds every vertex that is above the ground.
 */
import { groundHeightAt, type Heightfield } from '@pof-std/engine-world';
import { yawQuat } from './geometry2d.ts';
import { assetSize, type KitAsset } from './kits/kitTypes.ts';
import type { Recipe } from './recipe.ts';
import type { WorldFn } from './worldFn.ts';

/** The most a bottom vertex may stand above the drawn ground (metres), and where a lowered rock's highest one ends. */
export const GAP_MAX = 0.05;
export const GAP_TARGET = 0.04;
/** The deepest a rock may be buried, as a share of its scaled height. */
export const BURIAL_MAX = 0.4;
/** The share of the asset's height, from its bottom, whose vertices the bottom check reads. */
export const BOTTOM_SHARE = 1 / 6;

type Quat = [number, number, number, number];
type Vec3 = [number, number, number];

/** The terrain a rock stands on: the smooth world height and the drawn triangles. */
export interface RockGround {
  /** The world function's smooth height (the support plane reads it). */
  height(x: number, z: number): number;
  /** The height of the terrain triangles the runtime draws at (x, z). */
  drawnHeight(x: number, z: number): number;
  /** The lowest drawn height over the rectangle [x0, x1] x [z0, z1] (the lowest lattice node of the triangles covering it). */
  drawnMin(x0: number, z0: number, x1: number, z1: number): number;
}

/**
 * The ground of a recipe's world. The drawn height is engine-world's `groundHeightAt` on a 2 x 2 patch of the
 * global height lattice, quantised exactly as `cellHeightfield` quantises it (the same lattice coordinates, the
 * grid's height range), so it is the height of the triangles a cell's heightfield gives the runtime.
 */
export function rockGround(fn: WorldFn, recipe: Recipe): RockGround {
  const g = recipe.grid;
  const sp = recipe.heightSpacing;
  const per = g.cellSize / sp;
  const nx = g.cellsX * per;
  const nz = g.cellsZ * per;
  const scale = 65535 / (g.heightMax - g.heightMin);
  const cache = new Map<number, number>();
  const node = (ix: number, iz: number): number => {
    const key = iz * (nx + 1) + ix;
    let q = cache.get(key);
    if (q === undefined) {
      const v = Math.round((fn.height(g.originX + ix * sp, g.originZ + iz * sp) - g.heightMin) * scale);
      q = v < 0 ? 0 : v > 65535 ? 65535 : v;
      cache.set(key, q);
    }
    return q;
  };
  const patch: Heightfield = { samples: 2, spacing: sp, heightMin: g.heightMin, heightMax: g.heightMax, heights: new Uint16Array(4) };
  const clampI = (v: number, n: number): number => (v < 0 ? 0 : v > n ? n : v);
  return {
    height: (x, z) => fn.height(x, z),
    drawnHeight(x, z) {
      const ix = clampI(Math.floor((x - g.originX) / sp), nx - 1);
      const iz = clampI(Math.floor((z - g.originZ) / sp), nz - 1);
      const h = patch.heights;
      h[0] = node(ix, iz);
      h[1] = node(ix + 1, iz);
      h[2] = node(ix, iz + 1);
      h[3] = node(ix + 1, iz + 1);
      return groundHeightAt(patch, x - (g.originX + ix * sp), z - (g.originZ + iz * sp));
    },
    drawnMin(x0, z0, x1, z1) {
      const i0 = clampI(Math.floor((x0 - g.originX) / sp), nx), i1 = clampI(Math.ceil((x1 - g.originX) / sp), nx);
      const j0 = clampI(Math.floor((z0 - g.originZ) / sp), nz), j1 = clampI(Math.ceil((z1 - g.originZ) / sp), nz);
      let q = 65535;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) q = Math.min(q, node(i, j));
      return g.heightMin + ((g.heightMax - g.heightMin) * q) / 65535;
    },
  };
}

/** Metres of slack in the kit-convention checks (positions are float32). */
const SHAPE_EPS = 1e-3;

/** A rock asset that breaks the kit convention: lowest vertex at y = 0, footprint centred on the origin and equal to the mesh's x/z bounds. */
export class RockShapeError extends Error {
  override name = 'RockShapeError';
}

/** What `groundRock` reads of an asset, measured once; throws RockShapeError on an asset off the kit convention. */
interface RockShape {
  height: number;
  /** Local vertices in the lowest sixth of the height, x y z flat. */
  bottom: Float64Array;
  /** Local bounds of every vertex. */
  min: Vec3;
  max: Vec3;
}
const shapes = new WeakMap<KitAsset, RockShape>();

function shapeOf(a: KitAsset): RockShape {
  let s = shapes.get(a);
  if (s) return s;
  const height = assetSize(a)[1];
  const bottom: number[] = [];
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of a.mesh.primitives) {
    const v = p.positions;
    for (let i = 0; i < v.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        if (v[i + c] < min[c]) min[c] = v[i + c];
        if (v[i + c] > max[c]) max[c] = v[i + c];
      }
      if (v[i + 1] <= height * BOTTOM_SHARE) bottom.push(v[i], v[i + 1], v[i + 2]);
    }
  }
  // The kit convention the bottom slice (from y = 0) and the support plane (over +-footprint.max) rely on.
  const f = a.footprint;
  if (Math.abs(min[1]) > SHAPE_EPS) throw new RockShapeError(`rock ${a.id}: its lowest vertex is at y = ${min[1]}, not 0 (a kit asset's origin is on the ground)`);
  if (Math.abs(f.min[0] + f.max[0]) > SHAPE_EPS || Math.abs(f.min[1] + f.max[1]) > SHAPE_EPS) {
    throw new RockShapeError(`rock ${a.id}: its footprint ${f.min.join(', ')} .. ${f.max.join(', ')} is not centred on the origin`);
  }
  if (Math.abs(min[0] - f.min[0]) > SHAPE_EPS || Math.abs(max[0] - f.max[0]) > SHAPE_EPS || Math.abs(min[2] - f.min[1]) > SHAPE_EPS || Math.abs(max[2] - f.max[1]) > SHAPE_EPS) {
    throw new RockShapeError(`rock ${a.id}: its footprint is not its mesh's x/z bounds (${min[0]}, ${min[2]} .. ${max[0]}, ${max[2]})`);
  }
  s = { height, bottom: new Float64Array(bottom), min, max };
  shapes.set(a, s);
  return s;
}

/** q a * b (apply b, then a). */
export function quatMul(a: readonly number[], b: readonly number[]): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/** The vector (x, y, z) turned by the unit quaternion q. */
export function quatRotate(q: readonly number[], x: number, y: number, z: number): Vec3 {
  const [qx, qy, qz, qw] = q;
  // t = 2 (q.xyz x v); v' = v + w t + q.xyz x t
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + (qy * tz - qz * ty), y + qw * ty + (qz * tx - qx * tz), z + qw * tz + (qx * ty - qy * tx)];
}

/** A local vertex of a placed rock in the world. */
export function placePoint(t: readonly number[], r: readonly number[], s: number, x: number, y: number, z: number): Vec3 {
  const p = quatRotate(r, x * s, y * s, z * s);
  return [p[0] + t[0], p[1] + t[1], p[2] + t[2]];
}

export interface RockSpot {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  /** The share of the scaled height to sink by (drawn from the recipe's `burial`). */
  burial: number;
}

export interface GroundedRock {
  t: Vec3;
  r: Quat;
  /** Degrees the up axis leans from vertical after the cap. */
  tilt: number;
  /** The drawn ground at the centre minus the base's centre, over the scaled height. */
  burial: number;
  /** The highest bottom vertex above the drawn ground (metres; negative when all are below). */
  gap: number;
  /** True when the bottom check would bury it past `BURIAL_MAX`: the rock is not placed. */
  refused: boolean;
}

/** Places one rock on the ground: see the header. */
export function groundRock(asset: KitAsset, at: RockSpot, ground: RockGround, tiltMaxDegrees: number): GroundedRock {
  const shape = shapeOf(asset);
  const { x, z, yaw, scale: s } = at;
  const H = shape.height * s;

  /* -- the support plane, in the rock's turned frame: h = a + b u + c v over a symmetric grid */
  const [hx, hz] = [Math.max(0.05, asset.footprint.max[0]) * s, Math.max(0.05, asset.footprint.max[1]) * s];
  const ux = Math.cos(yaw), uz = -Math.sin(yaw); // local +x in the world
  const vx = Math.sin(yaw), vz = Math.cos(yaw); // local +z in the world
  let su = 0, sv = 0, suu = 0, svv = 0;
  for (let j = -2; j <= 2; j++) {
    for (let i = -2; i <= 2; i++) {
      const u = (i / 2) * hx, v = (j / 2) * hz;
      const h = ground.height(x + u * ux + v * vx, z + u * uz + v * vz);
      su += h * u;
      sv += h * v;
      suu += u * u;
      svv += v * v;
    }
  }
  const b = su / suu, c = sv / svv;
  const gx = b * ux + c * vx, gz = b * uz + c * vz;

  /* -- the tilt, capped */
  let n: Vec3 = [-gx, 1, -gz];
  const len = Math.hypot(n[0], n[1], n[2]);
  n = [n[0] / len, n[1] / len, n[2] / len];
  const cap = (tiltMaxDegrees * Math.PI) / 180;
  let theta = Math.acos(Math.min(1, n[1]));
  if (theta > cap) {
    const hl = Math.hypot(n[0], n[2]);
    n = [(n[0] / hl) * Math.sin(cap), Math.cos(cap), (n[2] / hl) * Math.sin(cap)];
    theta = cap;
  }
  let r: Quat = yawQuat(yaw);
  const al = Math.hypot(n[2], n[0]);
  if (theta > 1e-9 && al > 1e-12) {
    const k = Math.sin(theta / 2) / al;
    r = quatMul([n[2] * k, 0, -n[0] * k, Math.cos(theta / 2)], r);
  }

  /* -- the burial, then the bottom check */
  const ground0 = ground.drawnHeight(x, z);
  const t: Vec3 = [x, ground0 - at.burial * H, z];
  const highest = (): number => {
    let m = -Infinity;
    const v = shape.bottom;
    for (let i = 0; i < v.length; i += 3) {
      const p = placePoint(t, r, s, v[i], v[i + 1], v[i + 2]);
      const gap = p[1] - ground.drawnHeight(p[0], p[2]);
      if (gap > m) m = gap;
    }
    return m;
  };
  let gap = highest();
  if (gap > GAP_MAX) {
    t[1] -= gap - GAP_TARGET;
    gap = highest();
  }
  const burial = (ground0 - t[1]) / H;
  return { t, r, tilt: (theta * 180) / Math.PI, burial, gap, refused: burial > BURIAL_MAX };
}

/** The rock's box (see the header): [min, max]. */
export function rockBox(asset: KitAsset, t: readonly number[], r: readonly number[], s: number, ground: RockGround): { min: Vec3; max: Vec3 } {
  const { min: lo, max: hi } = shapeOf(asset);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < 8; k++) {
    const p = placePoint(t, r, s, k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]);
    for (let c = 0; c < 3; c++) {
      if (p[c] < min[c]) min[c] = p[c];
      if (p[c] > max[c]) max[c] = p[c];
    }
  }
  min[1] = Math.min(max[1], Math.max(min[1], ground.drawnMin(min[0], min[2], max[0], max[2])));
  return { min, max };
}
