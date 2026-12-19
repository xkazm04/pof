import { cellAt, cellIndex, entityCell, reservedEntityBase } from '@pof-std/engine-world';
import { describe, expect, it } from 'vitest';
import { planLayout, type Box, type Layout, type Site } from '../src/layout.ts';
import type { KitAsset } from '../src/kits/kitTypes.ts';
import type { Recipe } from '../src/recipe.ts';
import { townStreets } from '../src/streets.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { syntheticAssets } from './syntheticAssets.ts';
import { FOUR, KM, MINI } from './testRecipes.ts';

type P = [number, number];

/** Yaw of a rotation about +Y from (x, y, z, w). */
const yawOf = (s: Site): number => 2 * Math.atan2(s.r[1], s.r[3]);

/** World corners of a site's footprint (yaw 0 looks toward +z; local +x maps to (cos, -sin)). */
function corners(site: Site, a: KitAsset): P[] {
  const y = yawOf(site);
  const c = Math.cos(y), s = Math.sin(y);
  const [x0, z0] = a.footprint.min, [x1, z1] = a.footprint.max;
  return ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as P[]).map(([x, z]) => [
    site.t[0] + (x * c + z * s) * site.s,
    site.t[2] + (-x * s + z * c) * site.s,
  ]);
}

/** Points every `step` metres along a closed polygon's edges. */
function edgePoints(poly: P[], step: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

function inside(p: P, poly: P[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function pointSeg(c: P, a: P, b: P): number {
  const vx = b[0] - a[0], vz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * vx + (c[1] - a[1]) * vz) / (vx * vx + vz * vz || 1)));
  return Math.hypot(a[0] + vx * t - c[0], a[1] + vz * t - c[1]);
}

/** Distance between two convex polygons: 0 if any edge point (5 cm apart) of one lies in the other, else the vertex-to-edge minimum. */
function gap(p: P[], q: P[]): number {
  if (edgePoints(p, 0.05).some((x) => inside(x, q)) || edgePoints(q, 0.05).some((x) => inside(x, p))) return 0;
  let best = Infinity;
  for (const [u, v] of [[p, q], [q, p]]) {
    for (const c of u) for (let i = 0; i < v.length; i++) best = Math.min(best, pointSeg(c, v[i], v[(i + 1) % v.length]));
  }
  return best;
}

const ASSETS = syntheticAssets();
const byId = new Map(ASSETS.map((a) => [a.id, a]));
const heightOf = (a: KitAsset): number => {
  let h = 0;
  for (const p of a.mesh.primitives) for (let i = 1; i < p.positions.length; i += 3) h = Math.max(h, p.positions[i]);
  return h;
};

function snapshot(l: Layout): string {
  return JSON.stringify({ sites: l.sites, town: l.town, bridge: l.bridge, boxes: [...l.boxes].sort((a, b) => a[0] - b[0]) });
}

describe.each([
  ['1 km', KM],
  ['four-cell', FOUR],
  ['miniature', MINI],
])('planLayout on the %s world', (_name, recipe: Recipe) => {
  const fn = createWorldFn(recipe);
  const g = recipe.grid;
  const base = reservedEntityBase(g);
  const layout = planLayout(recipe, fn, ASSETS);
  const buildings = layout.town.buildings;
  const rocks = layout.sites.filter((s) => byId.get(s.asset)?.kind === 'rock');
  const abutments = layout.sites.filter((s) => byId.get(s.asset)?.kind === 'bridge');

  it('places a building count within the recipe, each a building asset inside the town radius', () => {
    expect(buildings.length).toBeGreaterThanOrEqual(recipe.town.buildings[0]);
    expect(buildings.length).toBeLessThanOrEqual(recipe.town.buildings[1]);
    const [cx, cz] = recipe.town.centre;
    for (const b of buildings) {
      const a = byId.get(b.asset) as KitAsset;
      expect(a.kind).toBe('building');
      for (const [x, z] of corners(b, a)) expect(Math.hypot(x - cx, z - cz)).toBeLessThanOrEqual(recipe.town.radius + 1e-6);
    }
  });

  it('keeps building footprints at least 1 m apart', () => {
    for (let i = 0; i < buildings.length; i++) {
      for (let j = i + 1; j < buildings.length; j++) {
        const d = gap(corners(buildings[i], byId.get(buildings[i].asset) as KitAsset), corners(buildings[j], byId.get(buildings[j].asset) as KitAsset));
        expect(d, `${i} - ${j}`).toBeGreaterThanOrEqual(1 - 1e-6);
      }
    }
  });

  it('keeps every building footprint 2 m from the orbit ring and from the avenue through the centre', () => {
    const c = recipe.town.centre;
    const r = layout.town.orbitRadius;
    const avenue = layout.town.cross === undefined ? [] : (townStreets(recipe, fn, layout.town.cross).avenue as P[]);
    if (recipe !== MINI) expect(layout.town.cross).toBeDefined();
    for (const b of buildings) {
      const poly = corners(b, byId.get(b.asset) as KitAsset);
      for (const q of edgePoints(poly, 0.05)) expect(Math.abs(Math.hypot(q[0] - c[0], q[1] - c[1]) - r), b.asset).toBeGreaterThanOrEqual(2 - 1e-6);
      for (let i = 1; i < avenue.length; i++) {
        for (const q of edgePoints([avenue[i - 1], avenue[i]], 0.05)) expect(inside(q, poly)).toBe(false);
        for (const q of poly) expect(pointSeg(q, avenue[i - 1], avenue[i])).toBeGreaterThanOrEqual(2 - 1e-6);
      }
    }
  });

  it('keeps every building footprint 1 m clear of road surface', () => {
    for (const b of buildings) {
      const a = byId.get(b.asset) as KitAsset;
      const [x0, z0] = a.footprint.min, [x1, z1] = a.footprint.max;
      const y = yawOf(b);
      const c = Math.cos(y), s = Math.sin(y);
      for (let lz = z0 - 1; lz <= z1 + 1 + 1e-9; lz += 0.25) {
        for (let lx = x0 - 1; lx <= x1 + 1 + 1e-9; lx += 0.25) {
          const x = b.t[0] + lx * c + lz * s, z = b.t[2] - lx * s + lz * c;
          expect(fn.roadMask(x, z), `${b.asset} at ${x.toFixed(2)}, ${z.toFixed(2)}`).toBeLessThan(0.5);
        }
      }
    }
  });

  it('scatters rocks off roads, out of the town, above the water, at most 24 per cell, scale 0.7..1.4', () => {
    const perCell = new Map<number, number>();
    for (const r of rocks) {
      expect(fn.roadMask(r.t[0], r.t[2])).toBeLessThanOrEqual(0.5);
      expect(fn.townMask(r.t[0], r.t[2])).toBe(0);
      expect(r.t[1]).toBeGreaterThanOrEqual(fn.waterline + 0.2);
      expect(r.s).toBeGreaterThanOrEqual(0.7);
      expect(r.s).toBeLessThanOrEqual(1.4);
      const k = cellIndex(g, r.cell.x, r.cell.z);
      perCell.set(k, (perCell.get(k) ?? 0) + 1);
    }
    for (const n of perCell.values()) expect(n).toBeLessThanOrEqual(24);
    if (recipe === KM) expect(rocks.length).toBeGreaterThan(200);
  });

  it('follows the entity id rules', () => {
    const ids = layout.sites.map((s) => s.entity);
    expect(new Set(ids).size).toBe(ids.length);
    buildings.forEach((b, n) => expect(b.entity).toBe(base + 64 * n));
    expect(abutments.map((s) => s.entity)).toEqual([base + 4096, base + 4097]);
    expect(layout.bridge).toMatchObject({ id: 'bridge', kind: 'bridge', firstEntity: base + 4098, entityCount: 62 });
    for (const r of rocks) {
      const c = entityCell(g, r.entity);
      expect(c).toBeDefined();
      expect({ x: c?.x, z: c?.z }).toEqual(r.cell);
      expect(c?.local).toBeGreaterThanOrEqual(1);
      expect(c?.local).toBeLessThanOrEqual(24);
    }
  });

  it("puts every site's y on the terrain and its cell under it", () => {
    for (const s of layout.sites) {
      expect(Math.abs(s.t[1] - fn.height(s.t[0], s.t[2]))).toBeLessThan(0.01);
      expect(s.cell).toEqual(cellAt(g, s.t[0], s.t[2]));
    }
  });

  it('sets the abutments at the bridge points facing each other, inside the bridge bounds', () => {
    const { a, b } = recipe.bridge;
    expect([abutments[0].t[0], abutments[0].t[2]]).toEqual(a);
    expect([abutments[1].t[0], abutments[1].t[2]]).toEqual(b);
    for (const [site, from, to] of [[abutments[0], a, b], [abutments[1], b, a]] as const) {
      const y = yawOf(site);
      const along = [Math.cos(y), -Math.sin(y)]; // local +x in the world
      const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
      expect(along[0] * ((to[0] - from[0]) / d) + along[1] * ((to[1] - from[1]) / d)).toBeCloseTo(1, 6);
      expect(byId.get(site.asset)?.bridgeRole).toBe('abutment');
    }
    const { min, max } = layout.bridge;
    for (const p of [a, b, ...abutments.flatMap((s) => corners(s, byId.get(s.asset) as KitAsset))]) {
      expect(p[0]).toBeGreaterThanOrEqual(min[0]);
      expect(p[0]).toBeLessThanOrEqual(max[0]);
      expect(p[1]).toBeGreaterThanOrEqual(min[2]);
      expect(p[1]).toBeLessThanOrEqual(max[2]);
    }
  });

  it('lists a collision box for every building and every rock over 1 m in every cell the box overlaps', () => {
    const listedIn = new Map<number, Set<number>>();
    const boxOf = new Map<number, Box>();
    for (const [ci, list] of layout.boxes) {
      for (const b of list) {
        listedIn.set(b.entity, (listedIn.get(b.entity) ?? new Set()).add(ci));
        boxOf.set(b.entity, b);
      }
    }
    for (const s of [...buildings, ...rocks]) {
      const a = byId.get(s.asset) as KitAsset;
      const h = heightOf(a) * s.s;
      const one = boxOf.get(s.entity);
      const mine = one === undefined ? [] : [one];
      if (a.kind === 'rock' && h <= 1) {
        expect(mine, s.asset).toEqual([]);
        continue;
      }
      expect(mine.length).toBeGreaterThan(0);
      const box = mine[0];
      for (const [x, z] of corners(s, a)) {
        expect(x).toBeGreaterThanOrEqual(box.min[0] - 1e-6);
        expect(x).toBeLessThanOrEqual(box.max[0] + 1e-6);
        expect(z).toBeGreaterThanOrEqual(box.min[2] - 1e-6);
        expect(z).toBeLessThanOrEqual(box.max[2] + 1e-6);
      }
      expect(box.max[1] - box.min[1]).toBeCloseTo(h, 6);
      const expected: number[] = [];
      for (let cz = 0; cz < g.cellsZ; cz++) {
        for (let cx = 0; cx < g.cellsX; cx++) {
          const x0 = g.originX + cx * g.cellSize, z0 = g.originZ + cz * g.cellSize;
          if (box.max[0] > x0 && box.min[0] < x0 + g.cellSize && box.max[2] > z0 && box.min[2] < z0 + g.cellSize) expected.push(cellIndex(g, cx, cz));
        }
      }
      expect([...(listedIn.get(s.entity) ?? [])].sort((u, v) => u - v), `${s.asset} ${s.entity}`).toEqual(expected);
    }
  });

  it('chooses the interior building: the first with a shorter side of at least 5 m', () => {
    const shorter = (a: KitAsset): number => Math.min(a.footprint.max[0] - a.footprint.min[0], a.footprint.max[1] - a.footprint.min[1]);
    const first = buildings.find((b) => shorter(byId.get(b.asset) as KitAsset) >= 5);
    const area = (a: KitAsset): number => (a.footprint.max[0] - a.footprint.min[0]) * (a.footprint.max[1] - a.footprint.min[1]);
    const expected = first?.asset ?? [...buildings].sort((u, v) => area(byId.get(v.asset) as KitAsset) - area(byId.get(u.asset) as KitAsset))[0].asset;
    expect(layout.town.interiorOf).toBe(expected);
  });

  it('refuses a building range outside 1..63 given an unparsed recipe', () => {
    for (const buildings of [[0, 0], [20, 64]] as [number, number][]) {
      expect(() => planLayout({ ...recipe, town: { ...recipe.town, buildings } }, fn, ASSETS)).toThrow(/outside 1\.\.63/);
    }
  });

  it('is deterministic for a recipe and differs for another seed', () => {
    expect(snapshot(planLayout(recipe, fn, ASSETS))).toBe(snapshot(layout));
    const other = { ...recipe, seed: recipe.seed + 1 };
    expect(snapshot(planLayout(other, createWorldFn(other), ASSETS))).not.toBe(snapshot(layout));
  });
});
