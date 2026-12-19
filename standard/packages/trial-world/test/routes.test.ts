import { describe, expect, it } from 'vitest';
import { buildInterior } from '../src/interior.ts';
import { planLayout, type Site } from '../src/layout.ts';
import type { Recipe } from '../src/recipe.ts';
import { planRoutes } from '../src/routes.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { syntheticAssets } from './syntheticAssets.ts';
import { FOUR, KM, MINI } from './testRecipes.ts';

type P = [number, number];

/** Every 1 m sample of a polyline (consecutive points joined by straight segments). */
function samples(points: P[]): P[] {
  const out: P[] = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

const length = (points: P[]): number => points.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);

function segDist(c: P, a: P, b: P): number {
  const vx = b[0] - a[0], vz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * vx + (c[1] - a[1]) * vz) / (vx * vx + vz * vz || 1)));
  return Math.hypot(a[0] + vx * t - c[0], a[1] + vz * t - c[1]);
}

/** The verifier's measure: cells within 2 (Chebyshev) of the cell under each step, over the cells outside the town radius. */
function coverage(recipe: Recipe, points: P[]): number {
  const g = recipe.grid;
  const hit = new Set<number>();
  for (const [x, z] of samples(points)) {
    const cx = Math.floor((x - g.originX) / g.cellSize), cz = Math.floor((z - g.originZ) / g.cellSize);
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) hit.add((cz + dz) * 10_000 + (cx + dx));
  }
  let total = 0, covered = 0;
  for (let cz = 0; cz < g.cellsZ; cz++) {
    for (let cx = 0; cx < g.cellsX; cx++) {
      const x = g.originX + (cx + 0.5) * g.cellSize, z = g.originZ + (cz + 0.5) * g.cellSize;
      if (Math.hypot(x - recipe.town.centre[0], z - recipe.town.centre[1]) <= recipe.town.radius) continue;
      total++;
      if (hit.has(cz * 10_000 + cx)) covered++;
    }
  }
  return covered / total;
}

const ASSETS = syntheticAssets();
const byId = new Map(ASSETS.map((a) => [a.id, a]));

/** A building's footprint corners in the world (yaw 0 looks toward +z; local +x maps to (cos, -sin)). */
function footprint(s: Site): P[] {
  const a = byId.get(s.asset);
  if (a === undefined) throw new Error(s.asset);
  const y = 2 * Math.atan2(s.r[1], s.r[3]);
  const c = Math.cos(y), si = Math.sin(y);
  const [x0, z0] = a.footprint.min, [x1, z1] = a.footprint.max;
  return ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as P[]).map(([x, z]) => [s.t[0] + (x * c + z * si) * s.s, s.t[2] + (-x * si + z * c) * s.s]);
}

/** Distance from a point to a convex polygon; 0 inside. */
function polyDist(q: P, poly: P[]): number {
  let inside = true;
  let sign = 0;
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const c = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) inside = false;
    d = Math.min(d, segDist(q, a, b));
  }
  return inside ? 0 : d;
}

function plan(recipe: Recipe) {
  const fn = createWorldFn(recipe);
  const layout = planLayout(recipe, fn, ASSETS);
  const building = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf) as Site;
  const interior = buildInterior(recipe, building, ASSETS);
  return { fn, layout, building, interior, ...planRoutes(recipe, fn, layout, interior) };
}

describe.each([
  ['1 km', KM],
  ['four-cell', FOUR],
  ['miniature', MINI],
])('planRoutes on the %s world', (_name, recipe: Recipe) => {
  const g = recipe.grid;
  const X1 = g.originX + g.cellsX * g.cellSize, Z1 = g.originZ + g.cellsZ * g.cellSize;
  const p = plan(recipe);
  const { fn } = p;
  const route = (id: string) => {
    const r = p.routes.find((x) => x.id === id);
    if (r === undefined) throw new Error(`no route ${id}`);
    return r;
  };
  const rural = route('rural-fast');
  const pts = rural.points as P[];
  const b = p.layout.bridge;
  const inBridge = ([x, z]: P): boolean => x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2];

  it('has three routes with unique ids and their speeds', () => {
    expect(p.routes.map((r) => r.id).sort()).toEqual(['rural-fast', 'town-approach', 'town-orbit']);
    expect(rural.speed).toBe(32);
    expect(route('town-approach').speed).toBe(8);
    expect(route('town-orbit').speed).toBe(4);
  });

  it('keeps rural-fast within the length bounds, margin inside the grid and out of the town', () => {
    const len = length(pts);
    expect(len).toBeGreaterThanOrEqual(recipe.routes.ruralMetres[0]);
    expect(len).toBeLessThanOrEqual(recipe.routes.ruralMetres[1]);
    const m = recipe.routes.margin;
    for (const [x, z] of samples(pts)) {
      expect(x).toBeGreaterThanOrEqual(g.originX + m);
      expect(x).toBeLessThanOrEqual(X1 - m);
      expect(z).toBeGreaterThanOrEqual(g.originZ + m);
      expect(z).toBeLessThanOrEqual(Z1 - m);
    }
    for (let i = 1; i < pts.length; i++) expect(segDist(recipe.town.centre, pts[i - 1], pts[i])).toBeGreaterThan(recipe.town.radius);
  });

  it('keeps rural-fast on dry ground except for one crossing inside the bridge site', () => {
    let runs = 0;
    let wet = false;
    for (const s of samples(pts)) {
      const w = fn.height(s[0], s[1]) < fn.waterline + 0.3;
      if (w) expect(inBridge(s), `${s[0].toFixed(1)}, ${s[1].toFixed(1)}`).toBe(true);
      if (w && !wet) runs++;
      wet = w;
    }
    expect(runs).toBe(1);
  });

  it('makes rural-fast cover at least 88 % of the cells outside the town', () => {
    expect(coverage(recipe, pts)).toBeGreaterThanOrEqual(0.88);
  });

  it('closes town-orbit on a circle of the layout\'s orbit radius (the recipe\'s unless shrunk) round the town centre', () => {
    const o = route('town-orbit').points;
    expect(o[0]).toEqual(o[o.length - 1]);
    expect(p.layout.town.orbitRadius).toBeLessThanOrEqual(recipe.routes.orbitRadius);
    expect(p.layout.town.orbitRadius).toBeGreaterThanOrEqual(2);
    if (recipe !== MINI) expect(p.layout.town.orbitRadius).toBe(recipe.routes.orbitRadius);
    for (const [x, z] of o) expect(Math.hypot(x - recipe.town.centre[0], z - recipe.town.centre[1])).toBeCloseTo(p.layout.town.orbitRadius, 6);
  });

  it('keeps town-approach and town-orbit on dry ground and at least 1 m from every building footprint', () => {
    const feet = p.layout.town.buildings.map((s) => footprint(s));
    for (const id of ['town-approach', 'town-orbit']) {
      for (const sp of samples(route(id).points as P[])) {
        expect(fn.height(sp[0], sp[1]), `${id} at ${sp.join(', ')}`).toBeGreaterThanOrEqual(fn.waterline + 0.3);
        for (const f of feet) expect(polyDist(sp, f), `${id} at ${sp.join(', ')}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('starts town-approach on road surface at least approachMetres beyond the town and passes the town centre if it can', () => {
    const a = route('town-approach').points;
    const [x, z] = a[0];
    expect(fn.roadMask(x, z)).toBeGreaterThan(0.5);
    expect(Math.hypot(x - recipe.town.centre[0], z - recipe.town.centre[1])).toBeGreaterThanOrEqual(recipe.town.radius + recipe.routes.approachMetres - 1e-6);
    // Through the centre when the layout kept an avenue clear (it cannot in the 64 m miniature town).
    expect(a.some(([u, v]) => u === recipe.town.centre[0] && v === recipe.town.centre[1])).toBe(p.layout.town.cross !== undefined);
    if (recipe !== MINI) expect(p.layout.town.cross).toBeDefined();
  });

  it('has the five teleports inside the grid, each on the ground (the interior on its floor)', () => {
    expect(p.teleports.map((t) => t.id).sort()).toEqual(['bridge-west', 'cliff-top', 'far-corner', 'interior', 'town-centre']);
    for (const t of p.teleports) {
      expect(t.x).toBeGreaterThanOrEqual(g.originX);
      expect(t.x).toBeLessThanOrEqual(X1);
      expect(t.z).toBeGreaterThanOrEqual(g.originZ);
      expect(t.z).toBeLessThanOrEqual(Z1);
      const ground = t.id === 'interior' ? p.building.t[1] + 0.1 : fn.height(t.x, t.z);
      expect(Math.abs(t.y - ground), t.id).toBeLessThan(0.01);
    }
    const tp = (id: string) => p.teleports.find((t) => t.id === id) as (typeof p.teleports)[number];
    const look = (t: { yaw: number }): P => [Math.sin(t.yaw), Math.cos(t.yaw)];
    // bridge-west: on the side of the bridge end with the smaller x, looking across.
    const [w, e] = recipe.bridge.a[0] <= recipe.bridge.b[0] ? [recipe.bridge.a, recipe.bridge.b] : [recipe.bridge.b, recipe.bridge.a];
    const bw = tp('bridge-west');
    const d = Math.hypot(e[0] - w[0], e[1] - w[1]);
    const [lx, lz] = look(bw);
    expect(lx * (e[0] - w[0]) / d + lz * (e[1] - w[1]) / d).toBeCloseTo(1, 6);
    expect(Math.hypot(bw.x - w[0], bw.z - w[1])).toBeLessThan(Math.hypot(bw.x - e[0], bw.z - e[1]));
    // far-corner: the margin-inset corner farthest from the town, looking at the grid centre.
    const fc = tp('far-corner');
    const m = recipe.routes.margin;
    const corners: P[] = [[g.originX + m, g.originZ + m], [X1 - m, g.originZ + m], [X1 - m, Z1 - m], [g.originX + m, Z1 - m]];
    const dist = (c: P): number => Math.hypot(c[0] - recipe.town.centre[0], c[1] - recipe.town.centre[1]);
    const far = corners.reduce((u, v) => (dist(v) > dist(u) ? v : u));
    expect([fc.x, fc.z]).toEqual(far);
    const toC: P = [(g.originX + X1) / 2 - fc.x, (g.originZ + Z1) / 2 - fc.z];
    expect(look(fc)[0] * toC[0] + look(fc)[1] * toC[1]).toBeCloseTo(Math.hypot(...toC), 6);
    // town-centre: at the centre, looking along a street (towards the loop).
    const tc = tp('town-centre');
    if (p.layout.town.cross !== undefined) expect([tc.x, tc.z]).toEqual(recipe.town.centre);
    else expect(fn.roadMask(tc.x, tc.z)).toBeGreaterThan(0.5);
    // cliff-top: looking down.
    const ct = tp('cliff-top');
    const ahead = fn.height(ct.x + look(ct)[0] * 5, ct.z + look(ct)[1] * 5);
    expect(ahead).toBeLessThan(ct.y);
  });

  it('spawns at the start of town-approach, on the ground, looking along it', () => {
    const [s0, s1] = route('town-approach').points;
    expect([p.spawn.x, p.spawn.z]).toEqual(s0);
    expect(Math.abs(p.spawn.y - fn.height(s0[0], s0[1]))).toBeLessThan(0.01);
    expect(p.spawn.yaw).toBeCloseTo(Math.atan2(s1[0] - s0[0], s1[1] - s0[1]), 9);
  });

  it('is deterministic', () => {
    const again = plan(recipe);
    expect(JSON.stringify([again.routes, again.teleports, again.spawn])).toBe(JSON.stringify([p.routes, p.teleports, p.spawn]));
  });
});

describe('planRoutes refusing a rural-fast it cannot make', () => {
  const run = (ruralMetres: [number, number]) => () => plan({ ...FOUR, routes: { ...FOUR.routes, ruralMetres } });
  it('throws when the shortest covering plan is longer than the bound', () => {
    expect(run([10, 20])).toThrow(/rural-fast plan reaching .* m, above 20 m/);
  });
  it('throws when no plan reaches the minimum length, naming the best coverage and length', () => {
    expect(run([100_000, 200_000])).toThrow(/no rural-fast plan reaches .* the best plan covers [0-9.]+ % at [0-9]+ m/);
  });
});
