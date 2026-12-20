/**
 * The softened sun (world revision 2, plan P9, Task 5 rulings 5 and 7): the sun is a small disc, not a point, so a
 * visibility is the share of `SUN_RAYS` rays that reach it, each toward a direction jittered inside a cone of
 * `SUN_CONE_DEGREES` around `SUN_DIRECTION`. The jitter of a light texel's rays (their directions and their start
 * points inside the texel) is a hash of the texel's GLOBAL lattice index, never of the region baking it, so a point
 * gets the same value in every region whose map holds it (a cell's own texels and a neighbour's gutter alike).
 *
 * `softLightMap` writes the two channels of a light map: r is the share of rays the terrain lets through, g the share
 * that the terrain and the given boxes let through (so r >= g by construction).
 */
import type { Occluder } from './bake.ts';
import { createOccluderIndex, rayHitsBox } from './occluderIndex.ts';

/** Unit vector from the ground towards the sun: elevation about 44.6 degrees, from +x +z. */
export const SUN_DIRECTION: readonly [number, number, number] = (() => {
  const v = [0.45, 0.7, 0.55];
  const l = Math.hypot(v[0], v[1], v[2]);
  return Object.freeze([v[0] / l, v[1] / l, v[2] / l] as [number, number, number]);
})();
/** Rays per light texel (and per placement sample point). */
export const SUN_RAYS = 8;
/** The half-angle of the cone the rays are jittered in. */
export const SUN_CONE_DEGREES = 1.5;
/** Horizontal reach of a sun ray's march (metres), and a ray's start above the ground. */
export const SUN_REACH = 256;
export const SUN_BIAS = 0.05;
const TAN_CONE = Math.tan((SUN_CONE_DEGREES * Math.PI) / 180);
/** How far sideways a ray can stray from the sun's own line within SUN_REACH metres, plus a metre. */
export const SUN_SPREAD = SUN_REACH * TAN_CONE * 1.1 + 1;
/** Occluder lookup blocks of about this many metres of light texels. */
const BLOCK_METRES = 8;

/** Two unit vectors across the sun's direction. */
const [E1, E2] = ((): [number[], number[]] => {
  const [x, y, z] = SUN_DIRECTION;
  const l = Math.hypot(z, x);
  const e1 = [z / l, 0, -x / l]; // across, level
  const e2 = [y * e1[2] - z * e1[1], z * e1[0] - x * e1[2], x * e1[1] - y * e1[0]];
  return [e1, e2];
})();

/** A hash of four integers to [0, 1). */
export function hash4(a: number, b: number, c: number, d: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x1b873593) ^ Math.imul(d | 0, 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * Ray k's direction for jitter values u, v in [0, 1): inside the cone, stratified by k around it. Writes the unit
 * direction into out[0..2].
 */
export function sunRay(k: number, u: number, v: number, out: Float64Array): void {
  const phi = (2 * Math.PI * (k + u)) / SUN_RAYS;
  const rho = TAN_CONE * Math.sqrt(v);
  const a = rho * Math.cos(phi), b = rho * Math.sin(phi);
  const x = SUN_DIRECTION[0] + a * E1[0] + b * E2[0];
  const y = SUN_DIRECTION[1] + a * E1[1] + b * E2[1];
  const z = SUN_DIRECTION[2] + a * E1[2] + b * E2[2];
  const l = Math.hypot(x, y, z);
  out[0] = x / l;
  out[1] = y / l;
  out[2] = z / l;
}

export interface SoftLightInput {
  /** Light texel centres in world metres, per column and per row. */
  colX: Float64Array;
  rowZ: Float64Array;
  /** The global lattice index of column 0 and row 0 (the hash's key), and the texel's side in metres. */
  gx0: number;
  gz0: number;
  texel: number;
  /** The bake's lattice step and the sun cache's step. */
  s: number;
  F: number;
  /** Bilinear terrain height at world lattice coordinates, in units of s (near, within `nearReach`) and of F (far). */
  nearAt(fx: number, fz: number): number;
  farAt(fx: number, fz: number): number;
  /** The march reads `nearAt` up to this horizontal distance, `farAt` beyond. */
  nearReach: number;
  /** No terrain the march reads is higher. */
  maxH: number;
  /** The boxes of the g channel. */
  boxes: readonly Occluder[];
}

/** The light map's r (terrain only) and g (terrain and boxes), as RGBA (b 0, a 255). */
export function softLightMap(o: SoftLightInput): Uint8Array {
  const NX = o.colX.length, NZ = o.rowZ.length;
  const out = new Uint8Array(NX * NZ * 4);
  const { s, F, nearAt, farAt, maxH } = o;
  const index = createOccluderIndex(o.boxes, 16);
  const found = new Int32Array(Math.max(1, o.boxes.length));
  const bx0 = o.boxes.map((b) => b.min[0]), by0 = o.boxes.map((b) => b.min[1]), bz0 = o.boxes.map((b) => b.min[2]);
  const bx1 = o.boxes.map((b) => b.max[0]), by1 = o.boxes.map((b) => b.max[1]), bz1 = o.boxes.map((b) => b.max[2]);
  const sh = Math.hypot(SUN_DIRECTION[0], SUN_DIRECTION[2]);
  const reachX = (SUN_REACH * SUN_DIRECTION[0]) / sh, reachZ = (SUN_REACH * SUN_DIRECTION[2]) / sh;
  const B = Math.max(1, Math.round(BLOCK_METRES / o.texel));
  const d = new Float64Array(3);
  for (let bj = 0; bj < NZ; bj += B) {
    for (let bi = 0; bi < NX; bi += B) {
      // The boxes any ray from this block of texels can reach: the block swept toward the sun, widened by the spread.
      const x0 = o.colX[bi] - o.texel, x1 = o.colX[Math.min(NX, bi + B) - 1] + o.texel;
      const z0 = o.rowZ[bj] - o.texel, z1 = o.rowZ[Math.min(NZ, bj + B) - 1] + o.texel;
      const n = index.query(
        x0 + Math.min(0, reachX) - SUN_SPREAD, x1 + Math.max(0, reachX) + SUN_SPREAD,
        z0 + Math.min(0, reachZ) - SUN_SPREAD, z1 + Math.max(0, reachZ) + SUN_SPREAD, found,
      );
      for (let j = bj; j < Math.min(NZ, bj + B); j++) {
        for (let i = bi; i < Math.min(NX, bi + B); i++) {
          const gx = o.gx0 + i, gz = o.gz0 + j;
          let litR = 0, litG = 0;
          for (let k = 0; k < SUN_RAYS; k++) {
            sunRay(k, hash4(gx, gz, k, 1), hash4(gx, gz, k, 2), d);
            const x = o.colX[i] + (hash4(gx, gz, k, 3) - 0.5) * o.texel;
            const z = o.rowZ[j] + (hash4(gx, gz, k, 4) - 0.5) * o.texel;
            const h = Math.hypot(d[0], d[2]);
            const ux = d[0] / h, uz = d[2] / h, tanE = d[1] / h;
            const y0 = nearAt(x / s, z / s) + SUN_BIAS;
            let lit = true;
            for (let t = s; t <= SUN_REACH; t += Math.max(s, 0.03 * t)) {
              const y = y0 + t * tanE;
              if (y > maxH) break;
              const px = x + t * ux, pz = z + t * uz;
              const ground = t <= o.nearReach ? nearAt(px / s, pz / s) : farAt(px / F, pz / F);
              if (ground > y) {
                lit = false;
                break;
              }
            }
            if (!lit) continue;
            litR++;
            const tMax = SUN_REACH / h;
            let hit = false;
            for (let q = 0; q < n && !hit; q++) {
              const b = found[q];
              hit = rayHitsBox(x, y0, z, d[0], d[1], d[2], tMax, bx0[b], by0[b], bz0[b], bx1[b], by1[b], bz1[b]);
            }
            if (!hit) litG++;
          }
          const p = (j * NX + i) * 4;
          out[p] = Math.round((255 * litR) / SUN_RAYS);
          out[p + 1] = Math.round((255 * litG) / SUN_RAYS);
          out[p + 3] = 255;
        }
      }
    }
  }
  return out;
}
