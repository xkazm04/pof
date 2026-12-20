import { describe, expect, it } from 'vitest';
import type { Recipe } from '../src/recipe.ts';
import { rng } from '../src/rng.ts';
import { GROUND_MATERIALS, createWorldFn, type WorldFn } from '../src/worldFn.ts';
import { KM, MINI } from './testRecipes.ts';

function points(recipe: Recipe, seed: number, n: number): [number, number][] {
  const g = recipe.grid;
  const size = g.cellsX * g.cellSize;
  const r = rng(seed, 99);
  return Array.from({ length: n }, () => [g.originX + r() * size, g.originZ + r() * size] as [number, number]);
}

/** Rise over run of the surface at (x, z), from the unit normal. */
function slope(fn: WorldFn, x: number, z: number): number {
  const [nx, ny, nz] = fn.normal(x, z);
  return Math.hypot(nx, nz) / ny;
}

describe.each([
  ['1 km', KM],
  ['miniature', MINI],
])('createWorldFn on the %s world', (_name, recipe) => {
  const fn = createWorldFn(recipe);
  const g = recipe.grid;

  it('is pure: a height is identical after 10,000 other calls', () => {
    const probe = points(recipe, 1, 20);
    const before = probe.map(([x, z]) => fn.height(x, z));
    for (const [x, z] of points(recipe, 2, 10_000)) fn.height(x, z);
    for (const [x, z] of points(recipe, 3, 200)) fn.weights(x, z);
    expect(probe.map(([x, z]) => fn.height(x, z))).toEqual(before);
    expect(probe.map(([x, z]) => createWorldFn(recipe).height(x, z))).toEqual(before);
  });

  it('keeps every height inside the grid range', () => {
    for (const [x, z] of points(recipe, 4, 10_000)) {
      const h = fn.height(x, z);
      expect(h).toBeGreaterThanOrEqual(g.heightMin);
      expect(h).toBeLessThanOrEqual(g.heightMax);
    }
  });

  it('gives one weight per ground material, summing to 1', () => {
    for (const [x, z] of points(recipe, 5, 1_000)) {
      const w = fn.weights(x, z);
      expect(w.length).toBe(GROUND_MATERIALS.length);
      let sum = 0;
      for (const v of w) {
        expect(v).toBeGreaterThanOrEqual(0);
        sum += v;
      }
      expect(Math.abs(sum - 1)).toBeLessThan(1e-6);
    }
  });

  it('fills and returns a given output array', () => {
    const [x, z] = points(recipe, 6, 1)[0];
    const out = new Float32Array(GROUND_MATERIALS.length);
    expect(fn.weights(x, z, out)).toBe(out);
    expect(Array.from(out)).toEqual(Array.from(fn.weights(x, z)));
  });

  it('gives unit normals', () => {
    for (const [x, z] of points(recipe, 7, 1_000)) {
      const [nx, ny, nz] = fn.normal(x, z);
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 9);
      expect(ny).toBeGreaterThan(0);
    }
  });

  it('flattens the town: townMask 1 at the centre, slope below 2 % within half the radius', () => {
    const [cx, cz] = recipe.town.centre;
    const r = recipe.town.radius;
    expect(fn.townMask(cx, cz)).toBe(1);
    const p = rng(8, 1);
    for (let i = 0; i < 500; i++) {
      const a = p() * Math.PI * 2;
      const d = Math.sqrt(p()) * r * 0.5;
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      expect(slope(fn, x, z)).toBeLessThan(0.02);
      expect(fn.townMask(x, z)).toBe(1);
    }
    expect(fn.townMask(cx + r * 1.5, cz)).toBe(0);
  });

  it('marks every road vertex with roadMask 1, has a loop inside the town and spurs to the edges', () => {
    expect(fn.roads.length).toBeGreaterThanOrEqual(2);
    for (const road of fn.roads) {
      for (const [x, z] of road.points) expect(fn.roadMask(x, z)).toBe(1);
    }
    const loop = fn.roads.find((r) => r.id === 'loop');
    expect(loop?.closed).toBe(true);
    const [cx, cz] = recipe.town.centre;
    for (const [x, z] of loop?.points ?? []) expect(Math.hypot(x - cx, z - cz)).toBeLessThan(recipe.town.radius);
    const size = g.cellsX * g.cellSize;
    const onEdge = ([x, z]: [number, number]): boolean =>
      x === g.originX || z === g.originZ || x === g.originX + size || z === g.originZ + size;
    const spurs = fn.roads.filter((r) => !r.closed);
    expect(spurs.length).toBeGreaterThanOrEqual(1);
    for (const s of spurs) expect(onEdge(s.points[s.points.length - 1])).toBe(true);
  });

  it('runs the road from the town across the bridge', () => {
    const bridge = fn.roads.find((r) => r.id === 'bridge');
    const pts = bridge?.points ?? [];
    const key = (p: readonly number[]): string => `${p[0]},${p[1]}`;
    const keys = pts.map(key);
    const ia = keys.indexOf(key(recipe.bridge.a));
    const ib = keys.indexOf(key(recipe.bridge.b));
    expect(ia).toBeGreaterThan(0);
    expect(ib).toBeGreaterThan(0);
    expect(Math.abs(ia - ib)).toBe(1);
  });

  it('puts the river under the middle of the bridge with both ends above the waterline', () => {
    const [ax, az] = recipe.bridge.a;
    const [bx, bz] = recipe.bridge.b;
    expect(fn.height(ax, az)).toBeGreaterThan(fn.waterline);
    expect(fn.height(bx, bz)).toBeGreaterThan(fn.waterline);
    expect(fn.height((ax + bx) / 2, (az + bz) / 2)).toBeLessThan(fn.waterline);
    // Only one wet stretch along the bridge axis: one river, two banks.
    let changes = 0;
    let wet = false;
    for (let i = 0; i <= 200; i++) {
      const t = i / 200;
      const now = fn.height(ax + (bx - ax) * t, az + (bz - az) * t) < fn.waterline;
      if (now !== wet) changes++;
      wet = now;
    }
    expect(changes).toBe(2);
  });

  it('has no step in height or roadMask around any road vertex or junction', () => {
    // Lines across the neighbourhood of every vertex (spurs and the bridge road start on loop
    // vertices, so junctions are vertices too), sampled every 4 mm. A continuous surface with slope
    // below MAX_SLOPE moves less than MAX_SLOPE * STEP between samples; a step does not.
    const STEP = 0.004;
    const MAX_SLOPE = 6;
    const MAX_MASK_SLOPE = 5;
    const half = Math.min(3, Math.max(0.75, 0.004 * g.cellsX * g.cellSize)); // the road half-width
    const reach = 3.5 * half;
    const steps = Math.round((2 * reach) / STEP);
    let worstH = 0;
    let worstM = 0;
    for (const road of fn.roads) {
      for (const [vx, vz] of road.points) {
        for (const o of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
          for (const alongX of [true, false]) {
            let ph = NaN;
            let pm = NaN;
            for (let i = 0; i <= steps; i++) {
              const a = -reach + i * STEP;
              const x = alongX ? vx + a : vx + o * half;
              const z = alongX ? vz + o * half : vz + a;
              const h = fn.height(x, z);
              const m = fn.roadMask(x, z);
              if (i > 0) {
                worstH = Math.max(worstH, Math.abs(h - ph));
                worstM = Math.max(worstM, Math.abs(m - pm));
              }
              ph = h;
              pm = m;
            }
          }
        }
      }
    }
    expect(worstH).toBeLessThan(MAX_SLOPE * STEP);
    expect(worstM).toBeLessThan(MAX_MASK_SLOPE * STEP);
  }, 60_000);

  it('exposes the river frame: the bed lies below the waterline exactly where |across| < waterHalfWidth, and centre(s) is on the centreline', () => {
    const river = fn.river;
    const [ax, az] = recipe.bridge.a;
    const [bx, bz] = recipe.bridge.b;
    expect(river.bankHalfWidth).toBeCloseTo(Math.hypot(bx - ax, bz - az) / 2, 9);
    expect(river.waterHalfWidth).toBeCloseTo(0.4 * river.bankHalfWidth, 9);
    expect(river.across(bx, bz)).toBeCloseTo(river.bankHalfWidth, 6);
    expect(river.across(ax, az)).toBeCloseTo(-river.bankHalfWidth, 6);
    expect(river.along((ax + bx) / 2, (az + bz) / 2)).toBeCloseTo(0, 9);
    const L = g.cellsX * g.cellSize;
    let wet = 0;
    for (let s = -L / 2; s <= L / 2; s += L / 64) {
      const [cx, cz] = river.centre(s);
      expect(Math.abs(river.across(cx, cz))).toBeLessThan(1e-3 * L);
      expect(river.along(cx, cz)).toBeCloseTo(s, 6);
      const [dx, dz] = river.direction(s);
      expect(Math.hypot(dx, dz)).toBeCloseTo(1, 12);
      // Across the river at s: below the waterline exactly inside the water's half width (0.5 % slack for the table).
      for (let k = -40; k <= 40; k++) {
        const off = (k / 20) * river.waterHalfWidth;
        const x = cx - dz * off, z = cz + dx * off;
        if (x < g.originX || x > g.originX + L || z < g.originZ || z > g.originZ + L) continue;
        const a = Math.abs(river.across(x, z)) / river.waterHalfWidth;
        if (Math.abs(a - 1) < 0.005) continue;
        expect(fn.height(x, z) < fn.waterline, `${x}, ${z}`).toBe(a < 1);
        if (a < 1) wet++;
      }
    }
    expect(wet).toBeGreaterThan(100);
  });

  it('keeps the town dry', () => {
    const [cx, cz] = recipe.town.centre;
    expect(fn.height(cx, cz)).toBeGreaterThan(fn.waterline);
  });
});

describe('the 1 km world', () => {
  const fn = createWorldFn(KM);
  const g = KM.grid;
  const size = g.cellsX * g.cellSize;

  it('brings every ground material above 0.5 somewhere', () => {
    const best = new Float32Array(GROUND_MATERIALS.length);
    const out = new Float32Array(GROUND_MATERIALS.length);
    const r = rng(11, 3);
    const n = 160;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const x = g.originX + ((i + r()) / n) * size;
        const z = g.originZ + ((j + r()) / n) * size;
        fn.weights(x, z, out);
        for (let k = 0; k < out.length; k++) if (out[k] > best[k]) best[k] = out[k];
      }
    }
    const dead = GROUND_MATERIALS.filter((_m, k) => !(best[k] > 0.5));
    expect(dead).toEqual([]);
  });

  it('lets no material but grass dominate more than 30 % of the map', () => {
    const dominant = new Array<number>(GROUND_MATERIALS.length).fill(0);
    const out = new Float32Array(GROUND_MATERIALS.length);
    const r = rng(14, 2);
    const n = 120;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        fn.weights(g.originX + ((i + r()) / n) * size, g.originZ + ((j + r()) / n) * size, out);
        let b = 0;
        for (let k = 1; k < out.length; k++) if (out[k] > out[b]) b = k;
        dominant[b]++;
      }
    }
    const over = GROUND_MATERIALS.filter((m, k) => m !== 'grass' && dominant[k] / (n * n) > 0.3);
    expect(over).toEqual([]);
  });

  it('has relief: hills, a valley and at least one cliff face', () => {
    let lo = Infinity;
    let hi = -Infinity;
    let cliffs = 0;
    const r = rng(12, 1);
    for (let i = 0; i < 20_000; i++) {
      const x = g.originX + r() * size;
      const z = g.originZ + r() * size;
      const h = fn.height(x, z);
      if (h > fn.waterline) lo = Math.min(lo, h);
      hi = Math.max(hi, h);
      if (slope(fn, x, z) > 1.4) cliffs++;
    }
    expect(hi - fn.waterline).toBeGreaterThan(40);
    expect(hi - lo).toBeGreaterThan(40);
    expect(cliffs).toBeGreaterThan(20);
  });

  it('is different for another seed', () => {
    const other = createWorldFn({ ...KM, seed: KM.seed + 1 });
    let differs = 0;
    for (const [x, z] of points(KM, 13, 100)) if (other.height(x, z) !== fn.height(x, z)) differs++;
    expect(differs).toBeGreaterThan(50);
  });
});
