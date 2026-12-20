/**
 * The two-channel softened light map (phase 3, Task 5 ruling 5 and ledger R27; plan P9): a job with `lightOccluders`
 * (boxes turned about the vertical axis, `TurnedBox`) bakes r = sun visibility from the terrain alone and g = from the
 * terrain and those boxes, each the share of SUN_RAYS rays in a fixed stratified pattern over a SUN_CONE_DEGREES cone,
 * turned per light texel by an angle hashed from the texel's world lattice coordinates. So r >= g, a point gets the same
 * value from every region that bakes it, a turned building's shadow follows its turned footprint, the shadow edge is
 * an even monotonic ramp, and with no light occluders (the root) g equals r. A job without `lightOccluders` bakes as
 * before (bake.test.ts pins it).
 */
import { describe, expect, it } from 'vitest';
import { BAKED_SUN_DIRECTION } from '@pof-std/engine-world';
import { bakeRegion, type BakeJob, type Occluder } from '../src/bake.ts';
import { syntheticGroundSets } from '../src/groundSets.ts';
import type { TurnedBox } from '../src/occluderIndex.ts';
import { lightGutterFor, lightTexelsFor } from '../src/recipe.ts';
import { SUN_CONE_DEGREES, SUN_DIRECTION, SUN_RAYS } from '../src/softSun.ts';
import { createWorldFn, type WorldFn } from '../src/worldFn.ts';
import { KM } from './testRecipes.ts';

const sets = syntheticGroundSets();
const fn = createWorldFn(KM);
/** An unturned box as a TurnedBox. */
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): TurnedBox =>
  ({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, yaw: 0, bottom: y0, top: y1 });
const aabb = (b: TurnedBox): Occluder => ({ min: [b.cx - b.hx, b.bottom, b.cz - b.hz], max: [b.cx + b.hx, b.top, b.cz + b.hz] });

function job(minX: number, minZ: number, texels: number, occluders: TurnedBox[], lightOccluders: TurnedBox[] | undefined, size = 32): BakeJob {
  const j: BakeJob = { minX, minZ, size, texels, gutter: 8, occluders: lightOccluders === undefined ? occluders.map(aabb) : [], lightTexels: lightTexelsFor(texels) };
  if (lightOccluders !== undefined) {
    j.lightOccluders = lightOccluders;
    j.skyOccluders = occluders;
  }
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
  it('uses 16 rays in a 2.5 degree cone around the sun', () => {
    expect(SUN_RAYS).toBe(16);
    expect(SUN_CONE_DEGREES).toBe(2.5);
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

  it('follows a turned building: beside it, inside its axis-aligned bounds but outside its turned footprint and shadow, the ground is lit', () => {
    // A 6 x 6 m building, 6 m tall, turned 30 degrees, centred at (16, 16); its axis-aligned bounds reach 4.1 m out.
    const b: TurnedBox = { cx: 16, cz: 16, hx: 3, hz: 3, yaw: Math.PI / 6, bottom: 0, top: 6 };
    const L = bakeRegion(flat, sets, job(0, 0, 1280, [b], [b])).light;
    const lt = lightTexelsFor(1280), lg = lightGutterFor(1280, 8), per = lt / 32;
    const g = (x: number, z: number): number => ch(L, Math.floor(x * per) + lg, Math.floor(z * per) + lg, 1);
    // The corner of the bounds toward the sun (+x, +z): outside the turned square, and the shadow falls the other way.
    expect(g(16 + 3.8, 16 + 3.8)).toBe(255);
    // Inside the footprint and well inside its shadow it is dark.
    expect(g(16, 16)).toBe(0);
    expect(g(16 - 3.86 * 0.6, 16 - 4.7 * 0.6)).toBe(0);
    // The old axis-aligned box would have darkened that corner: it lies inside the bounds.
    const hard = bakeRegion(flat, sets, { ...job(0, 0, 1280, [], undefined), occluders: [aabb({ ...b, hx: 4.1, hz: 4.1, yaw: 0 })] }).light;
    expect(ch(hard, Math.floor(19.8 * per) + lg, Math.floor(19.8 * per) + lg, 0)).toBeLessThan(255);
  });

  it('ramps evenly and monotonically across a straight wall\'s shadow edge, in steps of a sixteenth', () => {
    // A long wall along z, 10 m tall: its shadow edge is a line along z, the ramp runs across x.
    const wall = box(24, 0, -100, 25, 10, 100);
    const L = bakeRegion(flat, sets, job(0, 0, 1280, [wall], [wall])).light;
    const levels = new Set<number>();
    const mean = new Float64Array(L.width);
    for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) mean[x] += ch(L, x, y, 1) / L.height;
    const step = 255 / SUN_RAYS;
    let sq = 0, n = 0;
    for (let y = 0; y < L.height; y++) {
      for (let x = 0; x < 230; x++) {
        const v = ch(L, x, y, 1);
        levels.add(v);
        // Every value is one of the sixteen shares.
        expect(Math.abs(v / step - Math.round(v / step)), `${x},${y}`).toBeLessThan(0.05);
        // Close to its column's mean (the turn per texel moves a step by about a texel): an even ramp, not grain.
        expect(Math.abs(v - mean[x]), `${x},${y}`).toBeLessThanOrEqual(2 * step);
        if (mean[x] > 2 && mean[x] < 253) { sq += ((v - mean[x]) / step) ** 2; n++; }
        // Toward the wall (+x) never brighter by more than one step.
        if (x > 0) expect(v, `${x},${y}`).toBeLessThanOrEqual(ch(L, x - 1, y, 1) + step + 0.5);
      }
    }
    for (let x = 1; x < 230; x++) expect(mean[x]).toBeLessThanOrEqual(mean[x - 1] + 1e-9);
    expect(Math.sqrt(sq / n)).toBeLessThan(0.6);
    expect(levels.size).toBeGreaterThanOrEqual(12);
  });

  it('gives g equal to r when the job has no light occluders (the root): boxes still darken the sky term only', () => {
    const b = box(10, 0, 10, 16, 6, 16);
    const m = bakeRegion(fn, sets, job(-160, 128, 256, [b], []));
    for (let i = 0; i < m.light.rgba.length; i += 4) expect(m.light.rgba[i + 1]).toBe(m.light.rgba[i]);
  });

  it('darkens the sky term with a turned box', () => {
    const b: TurnedBox = { cx: 16, cz: 16, hx: 3, hz: 3, yaw: Math.PI / 6, bottom: 0, top: 6 };
    const open = bakeRegion(flat, sets, job(0, 0, 256, [], [b])).orm;
    const shut = bakeRegion(flat, sets, job(0, 0, 256, [b], [b])).orm;
    let less = 0;
    for (let i = 0; i < open.rgba.length; i += 4) {
      expect(shut.rgba[i]).toBeLessThanOrEqual(open.rgba[i]);
      if (shut.rgba[i] < open.rgba[i]) less++;
    }
    expect(less).toBeGreaterThan(100);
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
    // Turned boxes near the shared edge x = 32 (one across it) and terrain from the real world.
    const boxes: TurnedBox[] = [[28, 132, 2, 2, 0.3, 20], [33, 141.5, 2, 1.5, 1.1, 25], [24, 150.5, 4, 0.5, -0.4, 18]].map(([cx, cz, hx, hz, yaw, h]) => {
      const y = fn.height(cx, cz);
      return { cx, cz, hx, hz, yaw, bottom: y, top: y + h };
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

describe('the sun the bake uses and the sun lit drawing uses', () => {
  it('SUN_DIRECTION is normalize(0.45, 0.70, 0.55) and equals engine-world\'s BAKED_SUN_DIRECTION, each component to float32', () => {
    const l = Math.hypot(0.45, 0.7, 0.55);
    const want = [0.45 / l, 0.7 / l, 0.55 / l];
    expect(SUN_DIRECTION.length).toBe(3);
    expect(BAKED_SUN_DIRECTION.length).toBe(3);
    for (let c = 0; c < 3; c++) {
      expect(Math.fround(SUN_DIRECTION[c]), `component ${c}`).toBe(Math.fround(want[c]));
      expect(Math.fround(SUN_DIRECTION[c]), `component ${c}`).toBe(Math.fround(BAKED_SUN_DIRECTION[c]));
    }
  });
});
