/**
 * The two-channel softened light map (phase 3, Task 5 ruling 5; plan P9): a job with `lightOccluders` bakes r = sun
 * visibility from the terrain alone and g = from the terrain and those boxes, each the share of SUN_RAYS rays jittered
 * inside a SUN_CONE_DEGREES cone from points jittered inside the light texel, the jitter a hash of the texel's world
 * lattice coordinates. So r >= g, a point gets the same value from every region that bakes it, the shadow edge is soft,
 * and with no light occluders (the root) g equals r. A job without `lightOccluders` bakes as before (bake.test.ts pins it).
 */
import { describe, expect, it } from 'vitest';
import { bakeRegion, type BakeJob, type Occluder } from '../src/bake.ts';
import { syntheticGroundSets } from '../src/groundSets.ts';
import { lightGutterFor, lightTexelsFor } from '../src/recipe.ts';
import { SUN_CONE_DEGREES, SUN_DIRECTION, SUN_RAYS } from '../src/softSun.ts';
import { createWorldFn, type WorldFn } from '../src/worldFn.ts';
import { KM } from './testRecipes.ts';

const sets = syntheticGroundSets();
const fn = createWorldFn(KM);
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Occluder => ({ min: [x0, y0, z0], max: [x1, y1, z1] });

function job(minX: number, minZ: number, texels: number, occluders: Occluder[], lightOccluders: Occluder[] | undefined, size = 32): BakeJob {
  const j: BakeJob = { minX, minZ, size, texels, gutter: 8, occluders, lightTexels: lightTexelsFor(texels) };
  if (lightOccluders !== undefined) j.lightOccluders = lightOccluders;
  return j;
}
const ch = (img: { width: number; rgba: Uint8Array }, x: number, y: number, c: number): number => img.rgba[(y * img.width + x) * 4 + c];

/** A flat world at height 0. */
const flat: WorldFn = {
  ...fn,
  height: () => 0,
  normal: () => [0, 1, 0],
};

describe('the two-channel softened light map', () => {
  it('uses 8 rays in a 1.5 degree cone around the sun', () => {
    expect(SUN_RAYS).toBe(8);
    expect(SUN_CONE_DEGREES).toBe(1.5);
    expect(Math.hypot(...SUN_DIRECTION)).toBeCloseTo(1, 12);
  });

  it('keeps boxes out of r and puts them in g, with r >= g at every texel', () => {
    // A 6 m tall building in the middle of flat ground: its shadow falls away from the sun.
    const b = box(10, 0, 10, 16, 6, 16);
    const m = bakeRegion(flat, sets, job(0, 0, 256, [b], [b]));
    const L = m.light;
    let shadowed = 0;
    for (let y = 0; y < L.height; y++) {
      for (let x = 0; x < L.width; x++) {
        expect(ch(L, x, y, 0)).toBe(255);
        expect(ch(L, x, y, 0)).toBeGreaterThanOrEqual(ch(L, x, y, 1));
        if (ch(L, x, y, 1) < 128) shadowed++;
      }
    }
    expect(shadowed).toBeGreaterThan(50);
  });

  it('softens the shadow edge: g passes through values between dark and lit across it', () => {
    const b = box(10, 0, 10, 16, 12, 16);
    const m = bakeRegion(flat, sets, job(0, 0, 512, [b], [b]));
    const L = m.light;
    const between = new Set<number>();
    for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) { const v = ch(L, x, y, 1); if (v > 0 && v < 255) between.add(v); }
    // Eight rays give the shares 1/8 .. 7/8.
    expect(between.size).toBeGreaterThanOrEqual(5);
    // The hard bake (no lightOccluders) knows only lit and shadowed at each lattice node, so its values between come
    // from interpolating two nodes; the soft one has its own shares at a fine light map too.
    const hard = bakeRegion(flat, sets, job(0, 0, 512, [b], undefined)).light;
    let lit = 0;
    for (let i = 0; i < hard.rgba.length; i += 4) if (hard.rgba[i] === 255) lit++;
    expect(lit).toBeGreaterThan(0);
  });

  it('gives g equal to r when the job has no light occluders (the root): boxes still darken the sky term only', () => {
    const b = box(10, 0, 10, 16, 6, 16);
    const m = bakeRegion(fn, sets, job(-160, 128, 256, [b], []));
    for (let i = 0; i < m.light.rgba.length; i += 4) expect(m.light.rgba[i + 1]).toBe(m.light.rgba[i]);
  });

  it('casts terrain shadow into both channels on the real world', () => {
    // A 128 m region of the 1 km world's hills where the hard bake has terrain shadow: so has r (and so g).
    let dark = 0;
    const m = bakeRegion(fn, sets, job(-128, 384, 128, [], [], 128));
    for (let i = 0; i < m.light.rgba.length; i += 4) {
      expect(m.light.rgba[i]).toBeGreaterThanOrEqual(m.light.rgba[i + 1]);
      if (m.light.rgba[i] < 255) dark++;
    }
    expect(dark).toBeGreaterThan(0);
  });

  it('is a function of world position: neighbours agree on the shared border and in each other\'s gutter, bit for bit', () => {
    // Boxes near the shared edge x = 32 (one across it) and terrain from the real world.
    const boxes = [box(26, 70, 130, 30, 90, 134), box(31, 70, 140, 35, 95, 143), box(20, 70, 150, 28, 88, 151)].map((b) => {
      const y = fn.height((b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2);
      return box(b.min[0], y, b.min[2], b.max[0], y + (b.max[1] - b.min[1]), b.max[2]);
    });
    const texels = 256;
    const a = bakeRegion(fn, sets, job(0, 128, texels, boxes, boxes)).light;
    const b = bakeRegion(fn, sets, job(32, 128, texels, boxes, boxes)).light;
    const lt = lightTexelsFor(texels);
    const lg = lightGutterFor(texels, 8);
    // Light texel column c of b is column c + lt of a (both cover the gutters).
    let compared = 0;
    for (let y = 0; y < a.height; y++) {
      for (let c = 0; c < 2 * lg; c++) {
        for (const k of [0, 1]) expect(ch(b, c, y, k), `row ${y} col ${c} ch ${k}`).toBe(ch(a, c + lt, y, k));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(0);
    // And some of them are in the boxes' soft shadow.
    let soft = 0;
    for (let y = 0; y < b.height; y++) for (let c = 0; c < b.width; c++) { const v = ch(b, c, y, 1); if (v > 0 && v < 255) soft++; }
    expect(soft).toBeGreaterThan(0);
  }, 60_000);

  it('is deterministic', () => {
    const b = box(10, 0, 10, 16, 6, 16);
    const one = bakeRegion(flat, sets, job(0, 0, 128, [b], [b])).light.rgba;
    const two = bakeRegion(flat, sets, job(0, 0, 128, [b], [b])).light.rgba;
    expect(Buffer.from(one).equals(Buffer.from(two))).toBe(true);
  });
});
