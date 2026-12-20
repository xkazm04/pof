/**
 * The terrain bake: unique maps for one square region of the ground, from the world function and the
 * tiling ground sets. Base colour (reflectance only), world-space normal, occlusion/roughness and a
 * separate sun-visibility light map; nothing multiplies occlusion or light into the base colour (D4).
 *
 * Seams. Every value is a function of world coordinates only, never of the region's corner:
 *  - texel i of a region sits at the global texel index `gi = round(minX * texels / size) + i - gutter`,
 *    world `x = (gi + 0.5) * size / texels`; the light map does the same with `lightTexels`;
 *  - the weights, the macro normal, sky occlusion and sun visibility live on one lattice of step
 *    `s = max(0.25, size / texels)` whose nodes sit at integer multiples of `s`; the heights they read
 *    come from caches on that lattice (and a sun cache at integer multiples of `max(1, s)`), and every
 *    sample position is computed in world lattice units before the cache's origin is subtracted;
 *  - a ground set is sampled at `x / metresPerTile`.
 * So two regions of the same density that share an edge produce bit-identical texels in the overlap.
 *
 * Filtering. Each set is sampled from a box-filtered level whose texel is the output texel (level
 * chosen by the ratio of metres per texel; bilinear within it). Colours blend in linear light.
 *
 * The painted relief (`job.relief`, world revision 2; relief.ts): where the stony sets (granite, stone,
 * sandstone, strata, by name) weigh, the relief's contributions for the texel's size go into the base colour
 * (a multiplier in linear light), the roughness, the sky occlusion (a multiplier) and the normal (added to the
 * height slopes). They are functions of world position and the texel size only, so seams stay bit-identical.
 *
 * The light map. With `job.lightOccluders` (world revision 2 with water; softSun.ts) r is the share of the softened
 * sun's rays per light texel that the terrain lets through and g the share the terrain and `lightOccluders` let
 * through (boxes turned about the vertical, `TurnedBox`; `skyOccluders` adds turned boxes to the sky term too); each
 * texel's turn of the rays' pattern is a hash of its global index, so seams stay bit-identical there too, and the
 * caches grow by the rays' sideways spread. Without it, revision 1's hard map: sun visibility at each lattice node
 * against the terrain and `occluders`, interpolated, in r only.
 */
import type { RawImage } from '@pof-std/engine-cook';
import type { GroundSet } from './groundSets.ts';
import { createOccluderIndex, rayHitsBox, turnedBounds, turnedHorizon, type TurnedBox } from './occluderIndex.ts';
import { reliefSample, type ReliefParams, type ReliefSample } from './relief.ts';
import { SUN_BIAS, SUN_DIRECTION, SUN_REACH, SUN_SPREAD, softLightMap } from './softSun.ts';
import type { WorldFn } from './worldFn.ts';

export { SUN_DIRECTION } from './softSun.ts';

export interface Occluder {
  min: [number, number, number];
  max: [number, number, number];
}

export interface BakeJob {
  minX: number;
  minZ: number;
  size: number;
  texels: number;
  gutter: number;
  occluders: Occluder[];
  /** The light map's interior side; its gutter is `gutter * lightTexels / texels` (an integer). */
  lightTexels: number;
  /** The painted relief's profile; absent: none (a revision 1 world). */
  relief?: ReliefParams;
  /**
   * Present (world revision 2, a recipe with `water`): the light map is the two-channel softened one (softSun.ts):
   * r from the terrain alone, g from the terrain and these turned boxes (the far set, or none for the root). Absent: the
   * hard one-channel map, sun visibility at each lattice node against the terrain and `occluders`, interpolated.
   */
  lightOccluders?: TurnedBox[];
  /** Turned boxes the sky term reads besides `occluders` (a recipe with `water`: the far set, whose axis-aligned boxes `occluders` then leaves out). */
  skyOccluders?: TurnedBox[];
}

export interface TerrainMaps {
  /** sRGB reflectance, alpha 255. */
  baseColor: RawImage;
  /** World-space unit normal, `rgb = n * 0.5 + 0.5`; flat ground is (128, 255, 128). */
  normal: RawImage;
  /** `r` sky occlusion (255 = open sky), `g` roughness, `b` 0 (metal). */
  orm: RawImage;
  /** `r` sun visibility (255 = lit); with `lightOccluders` `g` the same with those boxes, else 0; `b` 0. */
  light: RawImage;
}

/** The ground sets the painted relief reads as stony ground. */
const STONY_SETS = new Set(['granite', 'stone', 'sandstone', 'strata']);
/** The finest lattice step for weights, normals, occlusion and sun (metres). */
const LATTICE_MIN = 0.25;
/** Sky occlusion: horizon scan of 16 directions to 24 m at these distances (the placement samples share the measure). */
export const SKY_DIRECTIONS = 16;
export const SKY_REACH = 24;
export const SKY_DISTANCES: readonly number[] = [0.25, 0.5, 1, 1.5, 2, 3, 4, 5.5, 7.5, 10, 13, 17, 24];
/**
 * Occluder lookup: lattice nodes are grouped in blocks of about OCCLUDER_BLOCK metres, each with the
 * boxes that can reach any of its nodes; every reach is padded by OCCLUDER_PAD metres, so a box on
 * the edge is never lost to rounding (the exact per-box tests still decide). The blocks' boxes come
 * from a uniform grid of OCCLUDER_CELL metres.
 */
const OCCLUDER_BLOCK = 8;
const OCCLUDER_PAD = 1;
const OCCLUDER_CELL = 16;
/** A set whose weight is at most this is not sampled. */
const WEIGHT_MIN = 1 / 512;
/** Height blending: luminance as a height, scaled, and the depth of the transition. */
const BLEND_HEIGHT = 0.5;
const BLEND_DEPTH = 0.15;
/**
 * Anti-tiling: the second sampling of every set is this much larger and turned half a turn plus or
 * minus SECOND_TILT radians (alternating per set): enough to break a mirrored set's axes and the
 * period, little enough that banded sets (strata) keep their grain instead of cross-hatching.
 */
const SECOND_SCALE = 1.43;
const SECOND_TILT = 0.35;
/** Metres of the world noise that mixes the two samplings. */
const MIX_METRES = 5;

/* ------------------------------------------------------------- colour tables */

const SRGB_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
const ENC = 65535;
const LINEAR_TO_SRGB = new Uint8Array(ENC + 1);
for (let i = 0; i <= ENC; i++) {
  const l = i / ENC;
  const c = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  LINEAR_TO_SRGB[i] = Math.round(c * 255);
}
const encodeSrgb = (l: number): number => LINEAR_TO_SRGB[l <= 0 ? 0 : l >= 1 ? ENC : (l * ENC + 0.5) | 0];
const toByte = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));

/* ------------------------------------------------------- prefiltered levels */

/** Floats per level texel: linear r, g, b; slope x, slope y (+y towards row 0); roughness; height; pad. */
const STRIDE = 8;

interface Prepared {
  side: number;
  maxLevel: number;
  levels: Map<number, Float32Array>;
}
const prepared = new WeakMap<GroundSet, Prepared>();

function prepare(set: GroundSet): Prepared {
  let p = prepared.get(set);
  if (p) return p;
  const side = set.baseColor.width;
  for (const img of [set.baseColor, set.normal, set.roughness]) {
    if (img.width !== side || img.height !== side || img.rgba.length !== side * side * 4) {
      throw new RangeError(`ground set ${set.name}: every image must be ${side} x ${side} RGBA`);
    }
  }
  if (!(set.metresPerTile > 0)) throw new RangeError(`ground set ${set.name}: metresPerTile ${set.metresPerTile} is not positive`);
  p = { side, maxLevel: Math.floor(Math.log2(side)), levels: new Map() };
  prepared.set(set, p);
  return p;
}

/** Level `level` of a set: each texel the box average of the source texels that map onto it. */
function levelOf(set: GroundSet, p: Prepared, level: number): Float32Array {
  const hit = p.levels.get(level);
  if (hit) return hit;
  const S = p.side;
  const W = Math.max(1, S >> level);
  const acc = new Float64Array(W * W * STRIDE);
  const count = new Float64Array(W * W);
  const c = set.baseColor.rgba;
  const n = set.normal.rgba;
  const r = set.roughness.rgba;
  // Luminance statistics for the height: +-2 standard deviations span [0, 1].
  let mean = 0;
  let sq = 0;
  for (let i = 0; i < S * S; i++) {
    const l = 0.2126 * SRGB_TO_LINEAR[c[i * 4]] + 0.7152 * SRGB_TO_LINEAR[c[i * 4 + 1]] + 0.0722 * SRGB_TO_LINEAR[c[i * 4 + 2]];
    mean += l;
    sq += l * l;
  }
  mean /= S * S;
  const std = Math.sqrt(Math.max(0, sq / (S * S) - mean * mean));
  const hInv = 1 / (4 * std + 1e-4);
  for (let y = 0; y < S; y++) {
    const ly = Math.floor((y * W) / S);
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const o = (ly * W + Math.floor((x * W) / S)) * STRIDE;
      const lr = SRGB_TO_LINEAR[c[i * 4]];
      const lg = SRGB_TO_LINEAR[c[i * 4 + 1]];
      const lb = SRGB_TO_LINEAR[c[i * 4 + 2]];
      const nx = (n[i * 4] / 255) * 2 - 1;
      const ny = (n[i * 4 + 1] / 255) * 2 - 1;
      const nz = Math.sqrt(Math.max(0.01, 1 - nx * nx - ny * ny));
      const h = 0.5 + (0.2126 * lr + 0.7152 * lg + 0.0722 * lb - mean) * hInv;
      acc[o] += lr;
      acc[o + 1] += lg;
      acc[o + 2] += lb;
      acc[o + 3] += nx / nz;
      acc[o + 4] += ny / nz;
      acc[o + 5] += r[i * 4] / 255;
      acc[o + 6] += h < 0 ? 0 : h > 1 ? 1 : h;
      count[o / STRIDE] += 1;
    }
  }
  const out = new Float32Array(W * W * STRIDE);
  for (let t = 0; t < W * W; t++) {
    const k = count[t] > 0 ? 1 / count[t] : 0;
    for (let ch = 0; ch < 7; ch++) out[t * STRIDE + ch] = acc[t * STRIDE + ch] * k;
  }
  p.levels.set(level, out);
  return out;
}

/* ----------------------------------------------------------------- noise */

/** A hash of two integers to [0, 1). */
function hash01(ix: number, iz: number): number {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Value noise in [0, 1], quintic interpolation. */
function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const tx = x - ix;
  const tz = z - iz;
  const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
  const sz = tz * tz * tz * (tz * (tz * 6 - 15) + 10);
  const a = hash01(ix, iz) + (hash01(ix + 1, iz) - hash01(ix, iz)) * sx;
  const b = hash01(ix, iz + 1) + (hash01(ix + 1, iz + 1) - hash01(ix, iz + 1)) * sx;
  return a + (b - a) * sz;
}

/* -------------------------------------------------------------- geometry */

/** Flat copies of boxes' coordinates (the same numbers), for the lattice loop. */
interface BoxArrays {
  x0: Float64Array; y0: Float64Array; z0: Float64Array;
  x1: Float64Array; y1: Float64Array; z1: Float64Array;
}
function boxArrays(boxes: readonly Occluder[]): BoxArrays {
  const n = boxes.length;
  const a: BoxArrays = {
    x0: new Float64Array(n), y0: new Float64Array(n), z0: new Float64Array(n),
    x1: new Float64Array(n), y1: new Float64Array(n), z1: new Float64Array(n),
  };
  for (let b = 0; b < n; b++) {
    a.x0[b] = boxes[b].min[0]; a.y0[b] = boxes[b].min[1]; a.z0[b] = boxes[b].min[2];
    a.x1[b] = boxes[b].max[0]; a.y1[b] = boxes[b].max[1]; a.z1[b] = boxes[b].max[2];
  }
  return a;
}

/** A copy of `a` with room for at least `min` entries. */
function grow(a: Int32Array<ArrayBuffer>, min: number): Int32Array<ArrayBuffer> {
  const b = new Int32Array(Math.max(min, a.length * 2));
  b.set(a);
  return b;
}

/** The global texel index of a region corner, refusing a corner off the lattice. */
function cornerIndex(v: number, texels: number, size: number, what: string): number {
  const f = (v * texels) / size;
  const r = Math.round(f);
  if (!Number.isFinite(f) || Math.abs(f - r) > 1e-6) {
    throw new RangeError(`${what} ${v} is not on the lattice of ${texels} texels per ${size} m (${f} texels from the origin)`);
  }
  return r;
}

const isCount = (v: number, min: number): boolean => Number.isInteger(v) && v >= min;

/* ------------------------------------------------------------------- bake */

export function bakeRegion(fn: WorldFn, sets: GroundSet[], o: BakeJob): TerrainMaps {
  const { minX, minZ, size, texels, gutter, lightTexels } = o;
  if (!(size > 0) || !Number.isFinite(size)) throw new RangeError(`size ${size} is not a positive number`);
  if (!isCount(texels, 1) || !isCount(lightTexels, 1) || !isCount(gutter, 0)) {
    throw new RangeError(`texels ${texels}, lightTexels ${lightTexels} and gutter ${gutter} must be integers (texels >= 1)`);
  }
  const lightGutter = (gutter * lightTexels) / texels;
  if (!Number.isInteger(lightGutter)) {
    throw new RangeError(`the light map's gutter ${gutter} * ${lightTexels} / ${texels} = ${lightGutter} is not an integer`);
  }
  const K = sets.length;
  if (K < 1 || K > 32) throw new RangeError(`${K} ground sets: 1 to 32 are supported`);

  const N = texels + 2 * gutter;
  const NL = lightTexels + 2 * lightGutter;
  const s = Math.max(LATTICE_MIN, size / texels);
  // The softened map's rays start anywhere in a light texel and stray sideways: the caches grow to hold them.
  const soft = o.lightOccluders !== undefined;
  const lightTexel = size / lightTexels;
  const spreadPad = soft ? SUN_SPREAD + lightTexel : 0;

  /* -- texel and light-texel positions, in world metres and in lattice units. */
  const axis = (min: number, count: number, side: number, g: number, what: string): Float64Array => {
    const g0 = cornerIndex(min, side, size, what) - g;
    const w = new Float64Array(count);
    for (let i = 0; i < count; i++) w[i] = ((g0 + i + 0.5) * size) / side;
    return w;
  };
  const colX = axis(minX, N, texels, gutter, 'minX');
  const rowZ = axis(minZ, N, texels, gutter, 'minZ');
  const lColX = axis(minX, NL, lightTexels, lightGutter, 'minX (light map)');
  const lRowZ = axis(minZ, NL, lightTexels, lightGutter, 'minZ (light map)');

  let kx0 = Infinity, kx1 = -Infinity, kz0 = Infinity, kz1 = -Infinity;
  for (const v of [colX[0], lColX[0]]) kx0 = Math.min(kx0, Math.floor(v / s));
  for (const v of [colX[N - 1], lColX[NL - 1]]) kx1 = Math.max(kx1, Math.floor(v / s) + 1);
  for (const v of [rowZ[0], lRowZ[0]]) kz0 = Math.min(kz0, Math.floor(v / s));
  for (const v of [rowZ[N - 1], lRowZ[NL - 1]]) kz1 = Math.max(kz1, Math.floor(v / s) + 1);
  const nx = kx1 - kx0 + 1;
  const nz = kz1 - kz0 + 1;
  const nodes = nx * nz;

  /* -- the near height cache: the lattice plus the sky reach. */
  const M = Math.ceil((SKY_REACH + spreadPad) / s) + 2;
  const hx0 = kx0 - M;
  const hz0 = kz0 - M;
  const hw = nx + 2 * M;
  const hh = nz + 2 * M;
  const near = new Float64Array(hw * hh);
  let maxH = -Infinity;
  for (let j = 0; j < hh; j++) {
    const z = (hz0 + j) * s;
    for (let i = 0; i < hw; i++) {
      const h = fn.height((hx0 + i) * s, z);
      near[j * hw + i] = h;
      if (h > maxH) maxH = h;
    }
  }
  /** Bilinear height at world lattice coordinates (fx, fz), in units of s. */
  const nearAt = (fx: number, fz: number): number => {
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const p = (iz - hz0) * hw + (ix - hx0);
    const a = near[p] + (near[p + 1] - near[p]) * tx;
    const b = near[p + hw] + (near[p + hw + 1] - near[p + hw]) * tx;
    return a + (b - a) * tz;
  };

  /* -- the sun cache: step F, the lattice's box swept towards the sun by SUN_REACH. */
  const [sdx, sdy, sdz] = SUN_DIRECTION;
  const sh = Math.hypot(sdx, sdz);
  const sux = sdx / sh;
  const suz = sdz / sh;
  const tanE = sdy / sh;
  const F = Math.max(1, s);
  const wx0 = kx0 * s, wx1 = kx1 * s, wz0 = kz0 * s, wz1 = kz1 * s;
  const fx0 = Math.floor((Math.min(wx0, wx0 + SUN_REACH * sux) - spreadPad) / F) - 1;
  const fx1 = Math.ceil((Math.max(wx1, wx1 + SUN_REACH * sux) + spreadPad) / F) + 1;
  const fz0 = Math.floor((Math.min(wz0, wz0 + SUN_REACH * suz) - spreadPad) / F) - 1;
  const fz1 = Math.ceil((Math.max(wz1, wz1 + SUN_REACH * suz) + spreadPad) / F) + 1;
  const fw = fx1 - fx0 + 1;
  const far = new Float64Array(fw * (fz1 - fz0 + 1));
  for (let j = 0; j <= fz1 - fz0; j++) {
    const z = (fz0 + j) * F;
    for (let i = 0; i < fw; i++) {
      const h = fn.height((fx0 + i) * F, z);
      far[j * fw + i] = h;
      if (h > maxH) maxH = h;
    }
  }
  const farAt = (fx: number, fz: number): number => {
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const p = (iz - fz0) * fw + (ix - fx0);
    const a = far[p] + (far[p + 1] - far[p]) * tx;
    const b = far[p + fw] + (far[p + fw + 1] - far[p + fw]) * tx;
    return a + (b - a) * tz;
  };

  /* -- occluders that can reach the lattice. */
  const overlaps = (b: Occluder, x0: number, x1: number, z0: number, z1: number): boolean =>
    b.max[0] >= x0 && b.min[0] <= x1 && b.max[2] >= z0 && b.min[2] <= z1;
  const skyBoxes = o.occluders.filter((b) => overlaps(b, wx0 - SKY_REACH, wx1 + SKY_REACH, wz0 - SKY_REACH, wz1 + SKY_REACH));
  const turnedSky = (o.skyOccluders ?? []).filter((b) => overlaps(turnedBounds(b), wx0 - SKY_REACH, wx1 + SKY_REACH, wz0 - SKY_REACH, wz1 + SKY_REACH));
  const turnedIndex = createOccluderIndex(turnedSky.map(turnedBounds), OCCLUDER_CELL);
  const nodeTurned = new Int32Array(Math.max(1, turnedSky.length));
  const sunBoxes = o.occluders.filter((b) => overlaps(b, fx0 * F, fx1 * F, fz0 * F, fz1 * F));

  /* -- the lattice: weights, macro slopes, sky visibility; sun visibility where the light map reads it. */
  const wl = new Float32Array(nodes * K);
  const nodeMask = new Uint32Array(nodes);
  const slopeX = new Float64Array(nodes);
  const slopeZ = new Float64Array(nodes);
  const sky = new Float64Array(nodes);
  const mixL = new Float64Array(nodes);
  const sun = new Float64Array(nodes);
  const needX = new Uint8Array(nx);
  const needZ = new Uint8Array(nz);
  // The softened map marches per light texel (below), not per node.
  for (let i = 0; i < (soft ? 0 : NL); i++) {
    const kx = Math.floor(lColX[i] / s) - kx0;
    needX[kx] = needX[kx + 1] = 1;
    const kz = Math.floor(lRowZ[i] / s) - kz0;
    needZ[kz] = needZ[kz + 1] = 1;
  }
  const dirC = new Float64Array(SKY_DIRECTIONS);
  const dirS = new Float64Array(SKY_DIRECTIONS);
  for (let d = 0; d < SKY_DIRECTIONS; d++) {
    dirC[d] = Math.cos((2 * Math.PI * d) / SKY_DIRECTIONS);
    dirS[d] = Math.sin((2 * Math.PI * d) / SKY_DIRECTIONS);
  }
  const distances = SKY_DISTANCES.filter((d) => d >= s * 0.999);

  /*
   * -- per block of nodes, the boxes that can reach one of its nodes. Sky: a box overlapping the square
   * of SKY_REACH around a node. Sun: a box overlapping the bounding box of the horizontal segment from
   * a node towards the sun for SUN_REACH metres, and the band across the sun's direction that the
   * segment sweeps (a point on the ray projects onto the perpendicular where its origin does).
   */
  const sky3 = boxArrays(skyBoxes);
  const sun3 = boxArrays(sunBoxes);
  const pnx = -suz;
  const pnz = sux;
  const sunP0 = new Float64Array(sunBoxes.length);
  const sunP1 = new Float64Array(sunBoxes.length);
  for (let b = 0; b < sunBoxes.length; b++) {
    const a = sun3.x0[b] * pnx, c = sun3.x1[b] * pnx, e = sun3.z0[b] * pnz, f = sun3.z1[b] * pnz;
    sunP0[b] = Math.min(a, c) + Math.min(e, f);
    sunP1[b] = Math.max(a, c) + Math.max(e, f);
  }
  const B = Math.max(1, Math.round(OCCLUDER_BLOCK / s));
  const bnx = Math.ceil(nx / B);
  const bnz = Math.ceil(nz / B);
  const skyIndex = createOccluderIndex(skyBoxes, OCCLUDER_CELL);
  const sunIndex = createOccluderIndex(sunBoxes, OCCLUDER_CELL);
  const skyStart = new Int32Array(bnx * bnz + 1);
  const sunStart = new Int32Array(bnx * bnz + 1);
  let skyList = new Int32Array(Math.max(16, skyBoxes.length));
  let sunList = new Int32Array(Math.max(16, sunBoxes.length));
  const found = new Int32Array(Math.max(skyBoxes.length, sunBoxes.length));
  const sunDX = SUN_REACH * sux;
  const sunDZ = SUN_REACH * suz;
  for (let bj = 0; bj < bnz; bj++) {
    const j0 = bj * B;
    const j1 = Math.min(nz, j0 + B) - 1;
    const bz0 = (kz0 + j0) * s;
    const bz1 = (kz0 + j1) * s;
    let zNeeded = false;
    for (let j = j0; j <= j1; j++) if (needZ[j]) zNeeded = true;
    for (let bi = 0; bi < bnx; bi++) {
      const blk = bj * bnx + bi;
      const i0 = bi * B;
      const i1 = Math.min(nx, i0 + B) - 1;
      const bx0 = (kx0 + i0) * s;
      const bx1 = (kx0 + i1) * s;
      const R = SKY_REACH + OCCLUDER_PAD;
      let n = skyIndex.query(bx0 - R, bx1 + R, bz0 - R, bz1 + R, found);
      let at = skyStart[blk];
      if (at + n > skyList.length) skyList = grow(skyList, at + n);
      skyList.set(found.subarray(0, n), at);
      skyStart[blk + 1] = at + n;

      let xNeeded = false;
      for (let i = i0; i <= i1; i++) if (needX[i]) xNeeded = true;
      at = sunStart[blk];
      if (zNeeded && xNeeded) {
        n = sunIndex.query(
          bx0 + Math.min(0, sunDX) - OCCLUDER_PAD, bx1 + Math.max(0, sunDX) + OCCLUDER_PAD,
          bz0 + Math.min(0, sunDZ) - OCCLUDER_PAD, bz1 + Math.max(0, sunDZ) + OCCLUDER_PAD, found,
        );
        const a = bx0 * pnx, c = bx1 * pnx, e = bz0 * pnz, f = bz1 * pnz;
        const p0 = Math.min(a, c) + Math.min(e, f) - OCCLUDER_PAD;
        const p1 = Math.max(a, c) + Math.max(e, f) + OCCLUDER_PAD;
        if (at + n > sunList.length) sunList = grow(sunList, at + n);
        for (let q = 0; q < n; q++) {
          const b = found[q];
          if (sunP1[b] >= p0 && sunP0[b] <= p1) sunList[at++] = b;
        }
      }
      sunStart[blk + 1] = at;
    }
  }
  const nodeSky = new Int32Array(skyBoxes.length);
  const sunTMax = SUN_REACH / sh;

  const tmp = new Float32Array(K);
  const inv2s = 1 / (2 * s);
  for (let j = 0; j < nz; j++) {
    const kz = kz0 + j;
    const z = kz * s;
    const blkRow = Math.floor(j / B) * bnx;
    for (let i = 0; i < nx; i++) {
      const kx = kx0 + i;
      const x = kx * s;
      const node = j * nx + i;
      const blk = blkRow + Math.floor(i / B);
      const w = fn.weights(x, z, tmp);
      let mask = 0;
      for (let k = 0; k < K; k++) {
        wl[node * K + k] = w[k];
        if (w[k] > WEIGHT_MIN) mask |= 1 << k;
      }
      nodeMask[node] = mask;
      mixL[node] = 0.65 * valueNoise(x / MIX_METRES, z / MIX_METRES) + 0.35 * valueNoise(x / (0.43 * MIX_METRES) + 17.3, z / (0.43 * MIX_METRES) - 9.1);
      const p = (kz - hz0) * hw + (kx - hx0);
      const h0 = near[p];
      slopeX[node] = (near[p + 1] - near[p - 1]) * inv2s;
      slopeZ[node] = (near[p + hw] - near[p - hw]) * inv2s;

      // The block's sky boxes that overlap this node's square of reach (a box outside it is entered
      // beyond SKY_REACH in every direction, so the exact test below would skip it).
      let nSky = 0;
      {
        const R = SKY_REACH + OCCLUDER_PAD;
        const qx0 = x - R, qx1 = x + R, qz0 = z - R, qz1 = z + R;
        for (let p = skyStart[blk], e = skyStart[blk + 1]; p < e; p++) {
          const b = skyList[p];
          if (sky3.x1[b] >= qx0 && sky3.x0[b] <= qx1 && sky3.z1[b] >= qz0 && sky3.z0[b] <= qz1) nodeSky[nSky++] = b;
        }
      }

      // The turned sky boxes within reach of this node (exact per direction below).
      const nTurned = turnedSky.length === 0 ? 0
        : turnedIndex.query(x - SKY_REACH - OCCLUDER_PAD, x + SKY_REACH + OCCLUDER_PAD, z - SKY_REACH - OCCLUDER_PAD, z + SKY_REACH + OCCLUDER_PAD, nodeTurned);

      // Sky: per direction, the steepest horizon among the terrain samples and the boxes.
      let vis = 0;
      for (let d = 0; d < SKY_DIRECTIONS; d++) {
        const c = dirC[d];
        const sn = dirS[d];
        let maxTan = 0;
        for (const dist of distances) {
          const t = (nearAt(kx + (dist * c) / s, kz + (dist * sn) / s) - h0) / dist;
          if (t > maxTan) maxTan = t;
        }
        for (let q = 0; q < nSky; q++) {
          const b = nodeSky[q];
          let t0 = -Infinity;
          let t1 = Infinity;
          let ta: number, tb: number, u: number;
          // The two slabs, x then z, unrolled; a miss on either skips the box.
          if (Math.abs(c) < 1e-12) {
            if (x < sky3.x0[b] || x > sky3.x1[b]) continue;
          } else {
            ta = (sky3.x0[b] - x) / c;
            tb = (sky3.x1[b] - x) / c;
            if (ta > tb) { u = ta; ta = tb; tb = u; }
            if (ta > t0) t0 = ta;
            if (tb < t1) t1 = tb;
          }
          if (Math.abs(sn) < 1e-12) {
            if (z < sky3.z0[b] || z > sky3.z1[b]) continue;
          } else {
            ta = (sky3.z0[b] - z) / sn;
            tb = (sky3.z1[b] - z) / sn;
            if (ta > tb) { u = ta; ta = tb; tb = u; }
            if (ta > t0) t0 = ta;
            if (tb < t1) t1 = tb;
          }
          if (t0 > t1 || t1 <= 0 || t0 > SKY_REACH) continue;
          let t: number;
          if (t0 > 0) t = (sky3.y1[b] - h0) / t0; // the near top edge
          else if (sky3.y0[b] <= h0) t = sky3.y1[b] > h0 ? Infinity : 0; // under it (or buried)
          else t = (sky3.y0[b] - h0) / t1; // overhead: from the far bottom edge up
          if (t > maxTan) maxTan = t;
        }
        for (let q = 0; q < nTurned; q++) {
          const t = turnedHorizon(x, z, h0, c, sn, SKY_REACH, turnedSky[nodeTurned[q]]);
          if (t > maxTan) maxTan = t;
        }
        vis += maxTan === Infinity ? 0 : 1 - maxTan / Math.sqrt(1 + maxTan * maxTan);
      }
      sky[node] = vis / SKY_DIRECTIONS;

      // Sun: a march towards the sun over the heightfield, then the boxes.
      if (needX[i] && needZ[j]) {
        const y0 = h0 + SUN_BIAS;
        let lit = 1;
        // The block's sun boxes; one off this node's band across the sun's direction cannot be hit.
        const pn = x * pnx + z * pnz;
        for (let p = sunStart[blk], e = sunStart[blk + 1]; p < e; p++) {
          const b = sunList[p];
          if (sunP1[b] < pn - OCCLUDER_PAD || sunP0[b] > pn + OCCLUDER_PAD) continue;
          // Only within the reach, which the sun cache's box (and so the filter) covers for every node.
          if (rayHitsBox(x, y0, z, sdx, sdy, sdz, sunTMax, sun3.x0[b], sun3.y0[b], sun3.z0[b], sun3.x1[b], sun3.y1[b], sun3.z1[b])) {
            lit = 0;
            break;
          }
        }
        for (let t = s; lit && t <= SUN_REACH; t += Math.max(s, 0.03 * t)) {
          const y = y0 + t * tanE;
          if (y > maxH) break;
          const h = t <= SKY_REACH ? nearAt(kx + (t * sux) / s, kz + (t * suz) / s) : farAt((x + t * sux) / F, (z + t * suz) / F);
          if (h > y) lit = 0;
        }
        sun[node] = lit;
      }
    }
  }
  const cellMask = new Uint32Array((nx - 1) * (nz - 1));
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      cellMask[j * (nx - 1) + i] = nodeMask[a] | nodeMask[a + 1] | nodeMask[a + nx] | nodeMask[a + nx + 1];
    }
  }

  /* -- per set: the level, the wrap, and the second (anti-tiling) sampling's rotation. */
  const outMetres = size / texels;
  const levels: Float32Array[] = [];
  const widths = new Int32Array(K);
  const mirrors = new Uint8Array(K);
  const invTile = new Float64Array(K);
  const rotC = new Float64Array(K);
  const rotS = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    const set = sets[k];
    const p = prepare(set);
    const level = Math.max(0, Math.min(p.maxLevel, Math.round(Math.log2(outMetres / (set.metresPerTile / p.side)))));
    levels.push(levelOf(set, p, level));
    widths[k] = Math.max(1, p.side >> level);
    mirrors[k] = set.wrap === 'mirror' ? 1 : 0;
    invTile[k] = 1 / set.metresPerTile;
    const angle = Math.PI + (k % 2 === 0 ? SECOND_TILT : -SECOND_TILT);
    rotC[k] = Math.cos(angle);
    rotS[k] = Math.sin(angle);
  }

  /* -- the texels. */
  const colK = new Int32Array(N), rowK = new Int32Array(N);
  const colT = new Float64Array(N), rowT = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const fx = colX[i] / s;
    colK[i] = Math.floor(fx);
    colT[i] = fx - colK[i];
    colK[i] -= kx0;
    const fz = rowZ[i] / s;
    rowK[i] = Math.floor(fz);
    rowT[i] = fz - rowK[i];
    rowK[i] -= kz0;
  }
  const base = new Uint8Array(N * N * 4);
  const normal = new Uint8Array(N * N * 4);
  const orm = new Uint8Array(N * N * 4);
  const sr = new Float64Array(K), sg = new Float64Array(K), sbl = new Float64Array(K);
  const ssx = new Float64Array(K), ssy = new Float64Array(K), sro = new Float64Array(K), ssc = new Float64Array(K);
  const fetched = new Float64Array(14);
  const relief = o.relief;
  const stonySets = sets.map((s, k) => (STONY_SETS.has(s.name) ? k : -1)).filter((k) => k >= 0);
  const rs: ReliefSample = { r: 0, g: 0, b: 0, rough: 0, occ: 0, sx: 0, sz: 0 };
  for (let j = 0; j < N; j++) {
    const zk = rowK[j];
    const zt = rowT[j];
    for (let i = 0; i < N; i++) {
      const xk = colK[i];
      const xt = colT[i];
      const n00 = zk * nx + xk;
      const a00 = (1 - xt) * (1 - zt), a10 = xt * (1 - zt), a01 = (1 - xt) * zt, a11 = xt * zt;
      let mask = cellMask[zk * (nx - 1) + xk];
      const mix = mixL[n00] * a00 + mixL[n00 + 1] * a10 + mixL[n00 + nx] * a01 + mixL[n00 + nx + 1] * a11;
      // Sample every set with weight; remember the best height-blend score.
      let n = 0;
      let best = -Infinity;
      let heaviest = -1;
      let heaviestW = -1;
      while (mask !== 0) {
        const k = 31 - Math.clz32(mask);
        mask &= ~(1 << k);
        const w = wl[n00 * K + k] * a00 + wl[(n00 + 1) * K + k] * a10 + wl[(n00 + nx) * K + k] * a01 + wl[(n00 + nx + 1) * K + k] * a11;
        if (w > heaviestW) {
          heaviestW = w;
          heaviest = k;
        }
        if (w <= WEIGHT_MIN) continue;
        sample(k, i, j, w, mix, n);
        if (ssc[n] > best) best = ssc[n];
        n++;
      }
      if (n === 0) {
        // Every weight is tiny (cannot happen with weights that sum to 1): take the heaviest.
        sample(heaviest < 0 ? 0 : heaviest, i, j, 1, mix, 0);
        best = ssc[0];
        n = 1;
      }
      let total = 0;
      let lr = 0, lg = 0, lb = 0, dx = 0, dy = 0, ro = 0;
      for (let q = 0; q < n; q++) {
        const b = ssc[q] - best + BLEND_DEPTH;
        if (b <= 0) continue;
        total += b;
        lr += b * sr[q];
        lg += b * sg[q];
        lb += b * sbl[q];
        dx += b * ssx[q];
        dy += b * ssy[q];
        ro += b * sro[q];
      }
      const inv = 1 / total;
      let stony = 0;
      if (relief !== undefined) {
        for (const k of stonySets) stony += wl[n00 * K + k] * a00 + wl[(n00 + 1) * K + k] * a10 + wl[(n00 + nx) * K + k] * a01 + wl[(n00 + nx + 1) * K + k] * a11;
        reliefSample(relief, colX[i], rowZ[j], stony, outMetres, rs);
      } else {
        rs.r = rs.g = rs.b = rs.rough = rs.occ = rs.sx = rs.sz = 0;
      }
      const out = (j * N + i) * 4;
      base[out] = encodeSrgb(lr * inv * (1 + rs.r));
      base[out + 1] = encodeSrgb(lg * inv * (1 + rs.g));
      base[out + 2] = encodeSrgb(lb * inv * (1 + rs.b));
      base[out + 3] = 255;
      // World normal: the heightfield's gradient plus the detail's (+y in the tile is -z in the world).
      const hxs = slopeX[n00] * a00 + slopeX[n00 + 1] * a10 + slopeX[n00 + nx] * a01 + slopeX[n00 + nx + 1] * a11;
      const hzs = slopeZ[n00] * a00 + slopeZ[n00 + 1] * a10 + slopeZ[n00 + nx] * a01 + slopeZ[n00 + nx + 1] * a11;
      const NX = dx * inv - hxs - rs.sx;
      const NZ = -dy * inv - hzs - rs.sz;
      const len = 1 / Math.sqrt(NX * NX + 1 + NZ * NZ);
      normal[out] = toByte(NX * len * 0.5 + 0.5);
      normal[out + 1] = toByte(len * 0.5 + 0.5);
      normal[out + 2] = toByte(NZ * len * 0.5 + 0.5);
      normal[out + 3] = 255;
      orm[out] = toByte((sky[n00] * a00 + sky[n00 + 1] * a10 + sky[n00 + nx] * a01 + sky[n00 + nx + 1] * a11) * (1 + rs.occ));
      orm[out + 1] = toByte(ro * inv + rs.rough);
      orm[out + 2] = 0;
      orm[out + 3] = 255;
    }
  }

  /** Bilinear sample of set k at tile coordinates (u, v) into fetched[off .. off + 6]. */
  function fetch(k: number, u: number, v: number, off: number): void {
    const L = levels[k];
    const W = widths[k];
    const fu = u * W - 0.5;
    const fv = v * W - 0.5;
    const iu = Math.floor(fu);
    const iv = Math.floor(fv);
    const fx = fu - iu;
    const fy = fv - iv;
    let ca: number, cb: number, ra: number, rb: number;
    let xa = 1, xb = 1, ya = 1, yb = 1;
    if (mirrors[k]) {
      // Every other copy mirrored: the texel folds back, and the slope across the fold changes sign.
      const W2 = 2 * W;
      let m = iu % W2;
      if (m < 0) m += W2;
      if (m < W) ca = m; else { ca = W2 - 1 - m; xa = -1; }
      m = (iu + 1) % W2;
      if (m < 0) m += W2;
      if (m < W) cb = m; else { cb = W2 - 1 - m; xb = -1; }
      m = iv % W2;
      if (m < 0) m += W2;
      if (m < W) ra = m; else { ra = W2 - 1 - m; ya = -1; }
      m = (iv + 1) % W2;
      if (m < 0) m += W2;
      if (m < W) rb = m; else { rb = W2 - 1 - m; yb = -1; }
    } else {
      ca = iu % W;
      if (ca < 0) ca += W;
      cb = ca + 1 === W ? 0 : ca + 1;
      ra = iv % W;
      if (ra < 0) ra += W;
      rb = ra + 1 === W ? 0 : ra + 1;
    }
    const p00 = (ra * W + ca) * STRIDE, p10 = (ra * W + cb) * STRIDE, p01 = (rb * W + ca) * STRIDE, p11 = (rb * W + cb) * STRIDE;
    const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
    fetched[off] = L[p00] * w00 + L[p10] * w10 + L[p01] * w01 + L[p11] * w11;
    fetched[off + 1] = L[p00 + 1] * w00 + L[p10 + 1] * w10 + L[p01 + 1] * w01 + L[p11 + 1] * w11;
    fetched[off + 2] = L[p00 + 2] * w00 + L[p10 + 2] * w10 + L[p01 + 2] * w01 + L[p11 + 2] * w11;
    fetched[off + 3] = (L[p00 + 3] * w00 + L[p01 + 3] * w01) * xa + (L[p10 + 3] * w10 + L[p11 + 3] * w11) * xb;
    fetched[off + 4] = (L[p00 + 4] * w00 + L[p10 + 4] * w10) * ya + (L[p01 + 4] * w01 + L[p11 + 4] * w11) * yb;
    fetched[off + 5] = L[p00 + 5] * w00 + L[p10 + 5] * w10 + L[p01 + 5] * w01 + L[p11 + 5] * w11;
    fetched[off + 6] = L[p00 + 6] * w00 + L[p10 + 6] * w10 + L[p01 + 6] * w01 + L[p11 + 6] * w11;
  }

  /**
   * Samples set k at texel (i, j) into slot q: once axis-aligned, once rotated, larger and offset, and
   * mixes the two by the world noise `mix`, tipped towards the higher (by luminance) of the two, so
   * neither the tile's period nor a mirrored set's symmetry reads as a pattern.
   */
  function sample(k: number, i: number, j: number, w: number, mix: number, q: number): void {
    const x = colX[i];
    const z = rowZ[j];
    const it = invTile[k];
    fetch(k, x * it, z * it, 0);
    const c = rotC[k];
    const sn = rotS[k];
    const ib = it / SECOND_SCALE;
    fetch(k, (c * x + sn * z) * ib + 0.37, (c * z - sn * x) * ib + 0.71, 7);
    // The second sampling's slopes, from its rotated tile frame into the world-aligned one.
    const bx = fetched[10];
    const by = fetched[11];
    fetched[10] = bx * c + by * sn;
    fetched[11] = by * c - bx * sn;
    let t = (mix - 0.5) * 3 + (fetched[13] - fetched[6]) * 1.5 + 0.5;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    sr[q] = fetched[0] + (fetched[7] - fetched[0]) * t;
    sg[q] = fetched[1] + (fetched[8] - fetched[1]) * t;
    sbl[q] = fetched[2] + (fetched[9] - fetched[2]) * t;
    ssx[q] = fetched[3] + (fetched[10] - fetched[3]) * t;
    ssy[q] = fetched[4] + (fetched[11] - fetched[4]) * t;
    sro[q] = fetched[5] + (fetched[12] - fetched[5]) * t;
    ssc[q] = w + BLEND_HEIGHT * (fetched[6] + (fetched[13] - fetched[6]) * t);
  }

  /* -- the light map. */
  const light = soft
    ? softLightMap({
      colX: lColX, rowZ: lRowZ, texel: lightTexel,
      gx0: cornerIndex(minX, lightTexels, size, 'minX (light map)') - lightGutter,
      gz0: cornerIndex(minZ, lightTexels, size, 'minZ (light map)') - lightGutter,
      s, F, nearAt, farAt, nearReach: SKY_REACH, maxH,
      boxes: o.lightOccluders!.filter((b) => overlaps(turnedBounds(b), fx0 * F, fx1 * F, fz0 * F, fz1 * F)),
    })
    : new Uint8Array(NL * NL * 4);
  for (let j = 0; j < (soft ? 0 : NL); j++) {
    const fz = lRowZ[j] / s;
    const zk = Math.floor(fz);
    const zt = fz - zk;
    for (let i = 0; i < NL; i++) {
      const fx = lColX[i] / s;
      const xk = Math.floor(fx);
      const xt = fx - xk;
      const n00 = (zk - kz0) * nx + (xk - kx0);
      const v = (sun[n00] * (1 - xt) + sun[n00 + 1] * xt) * (1 - zt) + (sun[n00 + nx] * (1 - xt) + sun[n00 + nx + 1] * xt) * zt;
      const out = (j * NL + i) * 4;
      light[out] = toByte(v);
      light[out + 3] = 255;
    }
  }

  return {
    baseColor: { width: N, height: N, rgba: base },
    normal: { width: N, height: N, rgba: normal },
    orm: { width: N, height: N, rgba: orm },
    light: { width: NL, height: NL, rgba: light },
  };
}
