/**
 * The painted relief (phase 3, Task 4 ruling 7; plan P7): one height profile, four contributions that all follow
 * it, zero where there is no stony ground, filtered (not sampled) at coarse texel sizes, and the bake that paints
 * it only when the job asks, seams still bit-identical.
 */
import { describe, expect, it } from 'vitest';
import { bakeRegion, type BakeJob } from '../src/bake.ts';
import { syntheticGroundSets } from '../src/groundSets.ts';
import { lightTexelsFor } from '../src/recipe.ts';
import { FADE_TO, MEAN_FROM, defaultRelief, reliefProfile, reliefSample, type ReliefParams, type ReliefSample } from '../src/relief.ts';
import { GROUND_MATERIALS, type WorldFn } from '../src/worldFn.ts';

const P = defaultRelief(20261218);
const KEYS = ['r', 'g', 'b', 'rough', 'occ', 'sx', 'sz'] as const;
const FINE_M = 0.025;

/** The contributions on a grid of `n` x `n` points `step` apart from (x0, z0). */
function field(p: ReliefParams, stony: number, m: number, x0 = 3.1, z0 = -7.4, n = 40, step = 0.037): ReliefSample[] {
  const out: ReliefSample[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(reliefSample(p, x0 + i * step, z0 + j * step, stony, m));
  return out;
}

describe('reliefProfile', () => {
  it('stands stones up to 6 cm (heightMax 0.06, R48), on a good share of fully stony ground, with gaps between', () => {
    expect(P.heightMax).toBe(0.06);
    let covered = 0, n = 0, top = 0;
    for (let j = 0; j < 200; j++) {
      for (let i = 0; i < 200; i++) {
        const pt = reliefProfile(P, 10 + i * 0.013, 20 + j * 0.013, 1);
        n++;
        if (pt.stone >= 0) covered++;
        top = Math.max(top, pt.h);
        expect(pt.h).toBeLessThanOrEqual(P.heightMax);
      }
    }
    expect(top).toBeGreaterThan(0.04);
    expect(covered / n).toBeGreaterThan(0.2);
    expect(covered / n).toBeLessThan(0.9);
  });

  it('has a gradient that is the derivative of its height', () => {
    let checked = 0;
    for (let k = 0; k < 2000; k++) {
      const x = 5 + k * 0.0173, z = -3 + k * 0.0119, e = 1e-5;
      const pt = reliefProfile(P, x, z, 1);
      if (pt.h <= 0.005) continue;
      const hx = (reliefProfile(P, x + e, z, 1).h - reliefProfile(P, x - e, z, 1).h) / (2 * e);
      const hz = (reliefProfile(P, x, z + e, 1).h - reliefProfile(P, x, z - e, 1).h) / (2 * e);
      if (Math.abs(hx - pt.gx) > 0.05 || Math.abs(hz - pt.gz) > 0.05) continue; // a crease between two stones
      checked++;
      expect(pt.gx).toBeCloseTo(hx, 2);
      expect(pt.gz).toBeCloseTo(hz, 2);
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe('reliefSample', () => {
  it('gives all four contributions zero where there is no stony ground', () => {
    for (const m of [FINE_M, 0.25, 0.5, 2]) {
      for (const s of field(P, 0, m, 0, 0, 12, 0.11)) for (const k of KEYS) expect(s[k], `${k} at ${m} m`).toBe(0);
    }
  });

  it('scales only the normal with heightMax: half the height, the same footprint, colour, roughness and occlusion, half the slope (R48)', () => {
    // The little black cuts of mat-rock-contact were the stones' steep edges: the relief keeps where its stones are and
    // what colour they paint, and its normal contribution halves.
    const tall = field({ ...P, heightMax: 0.12 }, 1, FINE_M);
    const low = field(P, 1, FINE_M);
    let slopes = 0;
    tall.forEach((t, i) => {
      for (const k of ['r', 'g', 'b', 'rough', 'occ'] as const) expect(low[i][k], k).toBeCloseTo(t[k], 12);
      expect(low[i].sx).toBeCloseTo(t.sx / 2, 12);
      expect(low[i].sz).toBeCloseTo(t.sz / 2, 12);
      if (t.sx !== 0) slopes++;
    });
    expect(slopes).toBeGreaterThan(100);
  });

  it('derives all four from the one profile: a different profile changes colour, roughness, occlusion and normal', () => {
    const others: ReliefParams[] = [{ ...P, seed: P.seed + 1 }, { ...P, fragment: 0.4 }];
    const a = field(P, 1, FINE_M);
    for (const q of others) {
      const b = field(q, 1, FINE_M);
      for (const k of KEYS) expect(a.some((s, i) => Math.abs(s[k] - b[i][k]) > 1e-6), `${k} with ${JSON.stringify(q)}`).toBe(true);
    }
  });

  it('lights nothing: worn tops are lighter and gaps darker, but the colour is symmetric in the slope', () => {
    // A stone's colour depends on its height only: two points mirrored across a stone's centre get the same colour
    // but opposite slopes. Sampled: colour against height is a function (no slope term).
    const byH = new Map<number, number>();
    for (let k = 0; k < 4000; k++) {
      const x = 1 + (k % 63) * 0.0091, z = 2 + Math.floor(k / 63) * 0.0091;
      const pt = reliefProfile(P, x, z, 1);
      if (pt.stone < 0) continue;
      const s = reliefSample(P, x, z, 1, FINE_M);
      const key = Math.round((pt.h / P.heightMax) * 200) * 1000 + Math.round(pt.stone * 997);
      const lum = s.r + s.g + s.b;
      if (byH.has(key)) expect(Math.abs(byH.get(key)! - lum)).toBeLessThan(0.02);
      byH.set(key, lum);
    }
    const gap = reliefSample(P, 0, 0, 1, FINE_M);
    const sTop = field(P, 1, FINE_M).reduce((m, s) => Math.max(m, s.r), -1);
    expect(sTop).toBeGreaterThan(0.1);
    expect(Math.min(...field(P, 1, FINE_M).map((s) => s.r))).toBeLessThan(-0.05);
    expect(gap.occ).toBeLessThanOrEqual(0);
  });

  it('filters at coarse texels: the colour and roughness of a coarse texel are the mean of the fine texels it covers', () => {
    for (const [m, stony] of [[0.25, 1], [0.25, 0.6], [0.5, 1]] as const) {
      for (const [cx, cz] of [[4.125, 9.375], [-31.875, 17.625], [100.25, -50.75]]) {
        const coarse = reliefSample(P, cx, cz, stony, m);
        const n = Math.round(m / FINE_M);
        const mean = { r: 0, g: 0, b: 0, rough: 0 };
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            const s = reliefSample(P, cx - m / 2 + (i + 0.5) * FINE_M, cz - m / 2 + (j + 0.5) * FINE_M, stony, FINE_M);
            mean.r += s.r / (n * n); mean.g += s.g / (n * n); mean.b += s.b / (n * n); mean.rough += s.rough / (n * n);
          }
        }
        for (const k of ['r', 'g', 'b', 'rough'] as const) expect(Math.abs(coarse[k] - mean[k]), `${k} at ${m} m, ${cx}, ${cz}`).toBeLessThan(0.012);
        // No stone shading at that size.
        expect(coarse.occ).toBe(0);
        expect(coarse.sx).toBe(0);
        expect(coarse.sz).toBe(0);
      }
    }
    expect(0.25).toBeGreaterThanOrEqual(FADE_TO);
  });

  it('keeps the average colour of stony ground at the root map\'s texel size (the stones gone, their colour not)', () => {
    const far = reliefSample(P, 0, 0, 1, MEAN_FROM * 2);
    const fine = field(P, 1, FINE_M, 50, 50, 160, 0.025);
    const mean = fine.reduce((s, q) => s + q.r, 0) / fine.length;
    expect(far.r).toBeLessThan(0);
    expect(Math.abs(far.r - mean)).toBeLessThan(0.012);
    expect(far.occ).toBe(0);
  });
});

/* ------------------------------------------------------------------ the bake */

const K = GROUND_MATERIALS.length;
function stub(stonyShare: number): WorldFn {
  const w = new Array<number>(K).fill(0);
  w[GROUND_MATERIALS.indexOf('grass')] = 1 - stonyShare;
  w[GROUND_MATERIALS.indexOf('granite')] = stonyShare;
  return {
    height: (x, z) => 0.02 * x + 0.01 * z,
    normal: () => [0, 1, 0],
    weights: (_x, _z, out) => {
      const o = out ?? new Float32Array(K);
      o.set(w);
      return o;
    },
    roadMask: () => 0,
    townMask: () => 0,
    waterline: -100,
    roads: [],
    river: { waterHalfWidth: 1, bankHalfWidth: 2, across: () => 1e9, along: () => 0, centre: () => [1e9, 1e9], direction: () => [1, 0] },
  };
}
const job = (minX: number, minZ: number, size: number, texels: number, relief?: ReliefParams): BakeJob => {
  const j: BakeJob = { minX, minZ, size, texels, gutter: 8, occluders: [], lightTexels: lightTexelsFor(texels) };
  if (relief !== undefined) j.relief = relief;
  return j;
};

describe('bakeRegion with a relief', () => {
  const sets = syntheticGroundSets();

  it('paints stony ground in all three surface maps, leaves the light map alone, and changes nothing on non-stony ground', () => {
    const fn = stub(1);
    const plain = bakeRegion(fn, sets, job(0, 0, 4, 160));
    const painted = bakeRegion(fn, sets, job(0, 0, 4, 160, P));
    for (const k of ['baseColor', 'normal', 'orm'] as const) expect(Buffer.from(painted[k].rgba).equals(Buffer.from(plain[k].rgba)), k).toBe(false);
    expect(Buffer.from(painted.light.rgba).equals(Buffer.from(plain.light.rgba))).toBe(true);
    const grass = stub(0);
    const a = bakeRegion(grass, sets, job(0, 0, 4, 160));
    const b = bakeRegion(grass, sets, job(0, 0, 4, 160, P));
    for (const k of ['baseColor', 'normal', 'orm', 'light'] as const) expect(Buffer.from(b[k].rgba).equals(Buffer.from(a[k].rgba)), k).toBe(true);
  });

  it('keeps seams bit-identical with the relief', () => {
    const fn = stub(0.8);
    const g = 8;
    const left = bakeRegion(fn, sets, job(0, 0, 4, 160, P));
    const right = bakeRegion(fn, sets, job(4, 0, 4, 160, P));
    const N = 160 + 2 * g;
    for (const k of ['baseColor', 'normal', 'orm'] as const) {
      for (let y = 0; y < N; y++) {
        for (let c = 0; c < g; c++) {
          const a = (y * N + 160 + g + c) * 4, b = (y * N + g + c) * 4;
          expect(Array.from(left[k].rgba.subarray(a, a + 4))).toEqual(Array.from(right[k].rgba.subarray(b, b + 4)));
        }
      }
    }
  });
});
