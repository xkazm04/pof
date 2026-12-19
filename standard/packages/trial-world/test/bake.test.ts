import type { RawImage } from '@pof-std/engine-cook';
import { afterAll, describe, expect, it } from 'vitest';
import { SUN_DIRECTION, bakeRegion, type BakeJob, type TerrainMaps } from '../src/bake.ts';
import { createBakePool, type BakePool } from '../src/bakePool.ts';
import { syntheticGroundSets, type GroundSet } from '../src/groundSets.ts';
import { lightTexelsFor } from '../src/recipe.ts';
import { rng } from '../src/rng.ts';
import { createWorldFn, type WorldFn } from '../src/worldFn.ts';
import { FOUR, MINI } from './testRecipes.ts';

const MAPS = ['baseColor', 'normal', 'orm', 'light'] as const;

function image(side: number, texel: (x: number, y: number) => [number, number, number]): RawImage {
  const rgba = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const o = (y * side + x) * 4;
      const [r, g, b] = texel(x, y);
      rgba[o] = r;
      rgba[o + 1] = g;
      rgba[o + 2] = b;
      rgba[o + 3] = 255;
    }
  }
  return { width: side, height: side, rgba };
}

/** A flat-colour set: a flat normal and roughness 0.5. */
function flatSet(name: string, rgb: [number, number, number]): GroundSet {
  return {
    name,
    metresPerTile: 2,
    wrap: 'repeat',
    baseColor: image(4, () => rgb),
    normal: image(4, () => [128, 128, 255]),
    roughness: image(4, () => [128, 0, 0]),
    source: { kit: 'test', files: [], licence: 'test' },
  };
}

/** The synthetic sets with a seeded pattern in every map, so the seam tests exercise filtered sampling. */
function patternedSets(): GroundSet[] {
  return syntheticGroundSets().map((s, k) => {
    const r = rng(1000 + k);
    const noise = (): number => Math.floor(r() * 120) - 60;
    const tilt = (): number => 128 + Math.floor(r() * 90) - 45;
    const side = 32;
    const [cr, cg, cb] = [s.baseColor.rgba[0], s.baseColor.rgba[1], s.baseColor.rgba[2]];
    const clamp = (v: number): number => Math.max(0, Math.min(255, v));
    return {
      ...s,
      metresPerTile: 1.5 + k * 0.37,
      wrap: k % 2 === 0 ? 'repeat' : 'mirror',
      baseColor: image(side, () => { const n = noise(); return [clamp(cr + n), clamp(cg + n), clamp(cb + n)]; }),
      normal: image(side, () => [tilt(), tilt(), 230]),
      roughness: image(side, () => [64 + Math.floor(r() * 128), 0, 0]),
    };
  });
}

function stub(height: number, w: number[]): WorldFn {
  return {
    height: () => height,
    normal: () => [0, 1, 0],
    weights: (_x, _z, out) => {
      const o = out ?? new Float32Array(w.length);
      o.set(w);
      return o;
    },
    roadMask: () => 0,
    townMask: () => 0,
    waterline: 0,
    roads: [],
  };
}

function job(minX: number, minZ: number, size: number, texels: number, gutter: number, occluders: BakeJob['occluders'] = []): BakeJob {
  return { minX, minZ, size, texels, gutter, occluders, lightTexels: lightTexelsFor(texels) };
}

const texel = (img: RawImage, x: number, y: number): number[] => Array.from(img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

/** Columns [c0, c0 + n) of a, all rows, as one array. */
function columns(img: RawImage, c0: number, n: number): number[] {
  const out: number[] = [];
  for (let y = 0; y < img.height; y++) for (let x = c0; x < c0 + n; x++) out.push(...texel(img, x, y));
  return out;
}
function rows(img: RawImage, r0: number, n: number): number[] {
  return Array.from(img.rgba.subarray(r0 * img.width * 4, (r0 + n) * img.width * 4));
}

const RED: [number, number, number] = [200, 30, 30];
const BLUE: [number, number, number] = [30, 40, 210];
const two = [flatSet('red', RED), flatSet('blue', BLUE)];

describe('bakeRegion', () => {
  it('makes maps texels + 2 * gutter a side and a light map lightTexels + 2 * its gutter a side', () => {
    const m = bakeRegion(stub(5, [1, 0]), two, job(0, 0, 32, 64, 8));
    for (const k of ['baseColor', 'normal', 'orm'] as const) {
      expect([m[k].width, m[k].height, m[k].rgba.length]).toEqual([80, 80, 80 * 80 * 4]);
    }
    expect([m.light.width, m.light.height]).toEqual([16 + 4, 16 + 4]);
  });

  it('gives pure red where the weights are [1, 0], and flat ground a flat normal, open sky and full sun', () => {
    const m = bakeRegion(stub(5, [1, 0]), two, job(-32, 64, 32, 32, 4));
    for (let y = 0; y < m.baseColor.height; y++) {
      for (let x = 0; x < m.baseColor.width; x++) {
        expect(texel(m.baseColor, x, y)).toEqual([...RED, 255]);
        const n = texel(m.normal, x, y);
        expect(Math.abs(n[0] - 128)).toBeLessThanOrEqual(1);
        expect(n[1]).toBeGreaterThanOrEqual(254);
        expect(Math.abs(n[2] - 128)).toBeLessThanOrEqual(1);
        expect(texel(m.orm, x, y)).toEqual([255, 128, 0, 255]);
      }
    }
    for (let i = 0; i < m.light.rgba.length; i += 4) expect(Array.from(m.light.rgba.subarray(i, i + 4))).toEqual([255, 0, 0, 255]);
  });

  it('blends towards blue where the weights are [0, 1]', () => {
    const m = bakeRegion(stub(5, [0, 1]), two, job(0, 0, 32, 16, 0));
    expect(texel(m.baseColor, 3, 3)).toEqual([...BLUE, 255]);
  });

  it('casts a box occluder into the light map along SUN_DIRECTION and leaves the base colour alone', () => {
    const fn = stub(0, [0.5, 0.5]);
    const j = job(0, 0, 32, 64, 8);
    const free = bakeRegion(fn, two, j);
    const L = j.lightTexels;
    const lg = 2;
    const li = 9;
    const lj = 7;
    const px = (li - lg + 0.5) * (32 / L);
    const pz = (lj - lg + 0.5) * (32 / L);
    const d = 6;
    const c = [px + SUN_DIRECTION[0] * d, SUN_DIRECTION[1] * d, pz + SUN_DIRECTION[2] * d];
    const box = { min: [c[0] - 1, c[1] - 1, c[2] - 1] as [number, number, number], max: [c[0] + 1, c[1] + 1, c[2] + 1] as [number, number, number] };
    const shaded = bakeRegion(fn, two, { ...j, occluders: [box] });
    expect(texel(free.light, li, lj)[0]).toBe(255);
    expect(texel(shaded.light, li, lj)[0]).toBe(0);
    expect(Buffer.from(shaded.baseColor.rgba).equals(Buffer.from(free.baseColor.rgba))).toBe(true);
  });

  it('is deterministic: the same job twice gives identical bytes', () => {
    const fn = createWorldFn(FOUR);
    const sets = patternedSets();
    const a = bakeRegion(fn, sets, job(0, -32, 32, 64, 8));
    const b = bakeRegion(createWorldFn(FOUR), sets, job(0, -32, 32, 64, 8));
    for (const k of MAPS) expect(Buffer.from(a[k].rgba).equals(Buffer.from(b[k].rgba))).toBe(true);
  });

  it('refuses a region whose corner is off the texel lattice, or a light map whose gutter is not an integer', () => {
    expect(() => bakeRegion(stub(0, [1, 0]), two, job(0.01, 0, 32, 64, 8))).toThrow(RangeError);
    expect(() => bakeRegion(stub(0, [1, 0]), two, { ...job(0, 0, 32, 64, 3), lightTexels: 16 })).toThrow(RangeError);
  });

  describe('seams: neighbours agree bit for bit in all four maps', () => {
    const fn = createWorldFn(FOUR);
    const sets = patternedSets();
    for (const texels of [64, 1280]) {
      it(`at ${texels} texels over 32 m`, () => {
        const g = 8;
        const lt = lightTexelsFor(texels);
        const lg = (g * lt) / texels;
        const base = bakeRegion(fn, sets, job(0, -32, 32, texels, g));
        const right = bakeRegion(fn, sets, job(32, -32, 32, texels, g));
        const below = bakeRegion(fn, sets, job(0, 0, 32, texels, g));
        for (const k of MAPS) {
          const n = k === 'light' ? lt : texels;
          const gk = k === 'light' ? lg : g;
          // The left image's right gutter is the right image's first interior columns, and the
          // right image's left gutter is the left image's last interior columns.
          expect(columns(base[k], n + gk, gk)).toEqual(columns(right[k], gk, gk));
          expect(columns(right[k], 0, gk)).toEqual(columns(base[k], n, gk));
          expect(rows(base[k], n + gk, gk)).toEqual(rows(below[k], gk, gk));
          expect(rows(below[k], 0, gk)).toEqual(rows(base[k], n, gk));
        }
      }, 60_000);
    }
  });
});

describe('createBakePool', () => {
  let pool: BakePool | undefined;
  afterAll(async () => {
    await pool?.close();
  });

  it('bakes on worker threads and returns the same bytes as the direct call', async () => {
    pool = await createBakePool(MINI, { synthetic: true }, 2);
    const jobs = [job(0, 0, 32, 64, 8), job(32, 0, 32, 64, 8), job(0, 32, 32, 16, 8)];
    const pooled: TerrainMaps[] = await Promise.all(jobs.map((j) => pool!.bake(j)));
    const fn = createWorldFn(MINI);
    const sets = syntheticGroundSets();
    for (const [i, j] of jobs.entries()) {
      const direct = bakeRegion(fn, sets, j);
      for (const k of MAPS) {
        expect([pooled[i][k].width, pooled[i][k].height]).toEqual([direct[k].width, direct[k].height]);
        expect(Buffer.from(pooled[i][k].rgba).equals(Buffer.from(direct[k].rgba))).toBe(true);
      }
    }
  }, 60_000);

  it('rejects a job the worker cannot bake, and every job after close', async () => {
    pool ??= await createBakePool(MINI, { synthetic: true }, 1);
    await expect(pool.bake(job(0.01, 0, 32, 64, 8))).rejects.toThrow(/RangeError|lattice/);
    await pool.close();
    await expect(pool.bake(job(0, 0, 32, 64, 8))).rejects.toThrow(/closed/);
    pool = undefined;
  }, 60_000);
});
