/**
 * The softened sun (world revision 2, plan P9, Task 5 rulings 5 and 7, ledger R27): the sun is a small disc, not a
 * point, so a visibility is the share of `SUN_RAYS` rays that reach it. The rays follow one FIXED pattern over a cone of
 * `SUN_CONE_DEGREES` around `SUN_DIRECTION` (`SUN_PATTERN`: the centres of a 4 x 4 stratification of the square mapped
 * onto the disc, area for area), turned for each light texel by an angle hashed from the texel's GLOBAL lattice index,
 * never from the region baking it; every ray starts at the texel's centre. So a point gets the same value in every region
 * whose map holds it (a cell's own texels and a neighbour's gutter alike), and across a straight shadow edge the share
 * steps by sixteenths: an even ramp, the turn only moving a step by about one texel.
 *
 * `softLightMap` writes the two channels of a light map: r is the share of rays the terrain lets through, g the share
 * that the terrain and the given turned boxes let through (so r >= g by construction).
 */
import { createOccluderIndex, rayHitsTurnedBox, turnedBounds, type TurnedBox } from './occluderIndex.ts';

/** Unit vector from the ground towards the sun: elevation about 44.6 degrees, from +x +z. */
export const SUN_DIRECTION: readonly [number, number, number] = (() => {
  const v = [0.45, 0.7, 0.55];
  const l = Math.hypot(v[0], v[1], v[2]);
  return Object.freeze([v[0] / l, v[1] / l, v[2] / l] as [number, number, number]);
})();
/** Rays per light texel (and per placement sample point). */
export const SUN_RAYS = 16;
/** The half-angle of the cone the rays fill. */
export const SUN_CONE_DEGREES = 2.5;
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
 * The rays' pattern on the unit disc: the centres of a 4 x 4 grid over the unit square, mapped onto the disc by the
 * concentric (area-preserving) map, so each ray stands for an equal share of the sun's disc.
 */
export const SUN_PATTERN: readonly (readonly [number, number])[] = (() => {
  const out: [number, number][] = [];
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const a = (2 * (i + 0.5)) / 4 - 1, b = (2 * (j + 0.5)) / 4 - 1;
      const [r, phi] = Math.abs(a) > Math.abs(b) ? [a, (Math.PI / 4) * (b / a)] : [b, Math.PI / 2 - (Math.PI / 4) * (a / b)];
      out.push([r * Math.cos(phi), r * Math.sin(phi)]);
    }
  }
  return out;
})();

/** Ray k of the pattern turned by `turn` radians: its unit direction into out[0..2]. */
export function sunRay(k: number, turn: number, out: Float64Array): void {
  const [px, py] = SUN_PATTERN[k];
  const c = Math.cos(turn), sn = Math.sin(turn);
  const a = TAN_CONE * (px * c - py * sn), b = TAN_CONE * (px * sn + py * c);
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
  /** The turned boxes of the g channel. */
  boxes: readonly TurnedBox[];
}

/** The light map's r (terrain only) and g (terrain and boxes), as RGBA (b 0, a 255). */
export function softLightMap(o: SoftLightInput): Uint8Array {
  const NX = o.colX.length, NZ = o.rowZ.length;
  const out = new Uint8Array(NX * NZ * 4);
  const { s, F, nearAt, farAt, maxH } = o;
  const index = createOccluderIndex(o.boxes.map(turnedBounds), 16);
  const found = new Int32Array(Math.max(1, o.boxes.length));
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
          const turn = 2 * Math.PI * hash4(gx, gz, 0, 1);
          const x = o.colX[i], z = o.rowZ[j];
          const y0 = nearAt(x / s, z / s) + SUN_BIAS;
          for (let k = 0; k < SUN_RAYS; k++) {
            sunRay(k, turn, d);
            const h = Math.hypot(d[0], d[2]);
            const ux = d[0] / h, uz = d[2] / h, tanE = d[1] / h;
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
            for (let q = 0; q < n && !hit; q++) hit = rayHitsTurnedBox(x, y0, z, d[0], d[1], d[2], tMax, o.boxes[found[q]]);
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
