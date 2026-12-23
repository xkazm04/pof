import { createHash } from 'node:crypto';
import type { RawImage } from '@pof-std/engine-cook';
import { afterAll, describe, expect, it } from 'vitest';
import { SUN_DIRECTION, bakeRegion, type BakeJob, type TerrainMaps } from '../src/bake.ts';
import { createBakePool, type BakePool } from '../src/bakePool.ts';
import { syntheticGroundSets, type GroundSet } from '../src/groundSets.ts';
import { lightTexelsFor } from '../src/recipe.ts';
import { rng } from '../src/rng.ts';
import { createWorldFn, type WorldFn } from '../src/worldFn.ts';
import { FOUR, KM, MINI } from './testRecipes.ts';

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
    river: { waterHalfWidth: 1, bankHalfWidth: 2, across: () => 1e9, along: () => 0, centre: () => [1e9, 1e9], direction: () => [1, 0] },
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

/* ------------------------------------------- occluder characterisation and scaling */

type Box = BakeJob['occluders'][number];
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box => ({ min: [x0, y0, z0], max: [x1, y1, z1] });
const sha = (m: TerrainMaps): string[] => MAPS.map((k) => createHash('sha256').update(m[k].rgba).digest('hex'));

/** `n` seeded boxes over [x0, x1] x [z0, z1], standing on the ground (sides up to `maxSide` metres). */
function scatter(fn: WorldFn, seed: number, n: number, x0: number, x1: number, z0: number, z1: number, maxSide: number): Box[] {
  const r = rng(seed);
  const out: Box[] = [];
  for (let i = 0; i < n; i++) {
    const cx = x0 + r() * (x1 - x0);
    const cz = z0 + r() * (z1 - z0);
    const hx = 0.1 + r() * maxSide * 0.5;
    const hz = 0.1 + r() * maxSide * 0.5;
    const g = fn.height(cx, cz);
    out.push(box(cx - hx, g - 0.5, cz - hz, cx + hx, g + 0.5 + r() * 8, cz + hz));
  }
  return out;
}

/** A ring of thin boxes whose near edge sits `d` metres outside each side of the square [lo, hi]. */
function ring(fn: WorldFn, lo: number, hi: number, d: number): Box[] {
  const out: Box[] = [];
  const mid = (lo + hi) / 2;
  const g = (x: number, z: number): number => fn.height(x, z);
  out.push(box(hi + d, g(hi + d, mid) - 1, mid - 2, hi + d + 1, g(hi + d, mid) + 30, mid + 2));
  out.push(box(lo - d - 1, g(lo - d, mid) - 1, mid - 2, lo - d, g(lo - d, mid) + 30, mid + 2));
  out.push(box(mid - 2, g(mid, hi + d) - 1, hi + d, mid + 2, g(mid, hi + d) + 30, hi + d + 1));
  out.push(box(mid - 2, g(mid, lo - d) - 1, lo - d - 1, mid + 2, g(mid, lo - d) + 30, lo - d));
  return out;
}

describe('bakeRegion occluders: the maps are pinned (characterisation)', () => {
  const four = createWorldFn(FOUR);
  const sets = syntheticGroundSets();

  it('(a) a detail region (32 m, s = 0.25): boxes inside, one across the edge, one over a node, one buried', () => {
    const fn = four;
    const g = (x: number, z: number): number => fn.height(x, z);
    const boxes = [
      ...scatter(fn, 41, 12, 2, 30, -30, -2, 3),
      box(30, g(32, -16) - 1, -18, 34, g(32, -16) + 4, -14), // straddles the region's x edge
      box(15.9, g(16, -16) - 1, -16.1, 16.1, g(16, -16) + 2, -15.9), // a lattice node (16, -16) under it
      box(8, g(8, -8) - 3, -9, 10, g(8, -8) - 1, -7), // buried
    ];
    const m = bakeRegion(fn, sets, job(0, -32, 32, 128, 8, boxes));
    expect(sha(m)).toEqual(PINNED.a);
    // The boxes are seen: sky occlusion and the light map differ from the same region without them.
    const bare = sha(bakeRegion(fn, sets, job(0, -32, 32, 128, 8)));
    expect([bare[2] !== PINNED.a[2], bare[3] !== PINNED.a[3]]).toEqual([true, true]);
  });

  it('(b) a coarse region (128 m, s = 0.5): ~200 boxes in and around it, rings at the sky reach', () => {
    const fn = four;
    const boxes = [...scatter(fn, 42, 200, -100, 100, -100, 100, 4)];
    // The lattice spans the region plus its gutter (8 texels of 0.5 m) and one node.
    for (const d of [23.9, 24.1, 27.9, 28.1, 28.6, 29.1]) boxes.push(...ring(fn, -64, 64, d));
    const m = bakeRegion(fn, sets, job(-64, -64, 128, 256, 8, boxes));
    expect(sha(m)).toEqual(PINNED.b);
  }, 60_000);

  it('(c) a region with s = 2 (256 m at 128 texels): ~500 boxes of mixed sizes, some 40 m', () => {
    const fn = createWorldFn(KM);
    const boxes = [...scatter(fn, 43, 480, -180, 180, -180, 180, 6), ...scatter(fn, 44, 20, -160, 160, -160, 160, 40)];
    const m = bakeRegion(fn, sets, job(-128, -128, 256, 128, 8, boxes));
    expect(sha(m)).toEqual(PINNED.c);
  }, 60_000);
});

describe('bakeRegion occluders: the cost follows the boxes near a node, not the total', () => {
  it('3,000 boxes over a 512 m region (s = 4) bake in a small multiple of the time of 5 boxes', () => {
    const fn = createWorldFn(KM);
    const sets = syntheticGroundSets();
    const many = scatter(fn, 45, 3000, -300, 300, -300, 300, 4);
    const few = many.slice(0, 5);
    const time = (boxes: Box[]): number => {
      const t = performance.now();
      bakeRegion(fn, sets, job(-256, -256, 512, 128, 8, boxes));
      return performance.now() - t;
    };
    time(few); // warm-up: the JIT and the sets' prefiltered levels
    let tFew = Infinity;
    let tMany = Infinity;
    for (let i = 0; i < 3; i++) {
      tFew = Math.min(tFew, time(few));
      tMany = Math.min(tMany, time(many));
    }
    expect(tMany / tFew).toBeLessThan(SCALING_LIMIT);
  }, 300_000);
});

/** The many-to-few time ratio the scaling test allows (the index measures well under a third of it). */
const SCALING_LIMIT = 8;

const PINNED: Record<'a' | 'b' | 'c', string[]> = {
  a: [
    '93af8e0531c32b3eeb201cca53e8e1246c24084e22cc65ff1f92e898b4402c1c',
    '9b7f3e985394411b7ba34a9d9fe39f4da9c5b301bfa7540cae4e8504d10a94f5',
    '66ace1b1193ec19c577cc39ba083fc3d98d2068b0e241a3af662ec74c097e488',
    '7e4cc99082708591dad0b44f07da4f1d7d9e65cae4b0ab4b37155ca9350ece19',
  ],
  b: [
    'f0135f21357c13f921ee66f41af49952bd9e6ce8fcc4ff3642ad5f8a2bb4714e',
    '8f75ed113c2e0cc1df967c24368759b06e6b816f47cd8eeeb7a1663023f07b07',
    'c09365c1147f0e5bc66ba05acaad1585b48db019d435d5bf9a158fcf02d5ae0f',
    'd56cc491f659541138e73ef88110f10e9d2247a06ba7629e94295e62cc9cfdff',
  ],
  c: [
    'f3b63a2b40ab93aa93ebdab1cd0dc5f117f91e6baab10c9a336ef788019b3b72',
    '6282957b79669fec94573975c2237cd5063fc8c25ba696f70e8f30c1462c6360',
    '78e35c3858dde8567fb66a30f190b6d8ae22a60fd884138bff53c97e3506e2d0',
    'd8de2446afe688608f4123c3315c55f4b2c66066c75cef98d14a1390d2c23015',
  ],
};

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
    await expect(pool.bake(job(0.01, 0, 32, 64, 8))).rejects.toThrow(/^the bake of the 32 m region at 0\.01, 0 failed: RangeError/);
    await pool.close();
    await expect(pool.bake(job(0, 0, 32, 64, 8))).rejects.toThrow(/closed/);
    pool = undefined;
  }, 60_000);
});
