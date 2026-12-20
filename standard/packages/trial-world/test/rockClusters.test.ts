/**
 * The rocks of world revision 2 (phase 3, Task 4; plan P6) on the committed r2 recipe, with box stand-ins: clusters
 * with one dominant and clearings between, every rock tilted to the ground and sunk into it, its lowest vertices
 * checked here independently against the triangles of the cell heightfields the cook writes, and boxes that hold
 * the fully rotated meshes.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cellAt, entityCell, groundHeightAt, reservedEntityBase, type Heightfield } from '@pof-std/engine-world';
import { describe, expect, it } from 'vitest';
import { BOTTOM_SHARE, placePoint, quatRotate } from '../src/grounding.ts';
import { assetSize, type KitAsset } from '../src/kits/kitTypes.ts';
import { planLayout, type Layout, type Site } from '../src/layout.ts';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import type { Vec2 } from '../src/geometry2d.ts';
import { CLUSTER_ROCKS_PER_CELL, DOMINANT_SCALE_MIN, WORKED_STONE, WORKED_STONE_SCALE_MAX } from '../src/rockClusters.ts';
import { clearingShare, closeNeighbourShare, openStonySamples, quadratDispersion } from '../src/rockMeasures.ts';
import { boxAsset } from '../src/syntheticAssets.ts';
import { cellHeightfield } from '../src/terrain.ts';
import { createWorldFn, type WorldFn } from '../src/worldFn.ts';
import { kitShapedAssets } from './kitShapedAssets.ts';

const load = (name: string): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL(`../recipes/${name}.json`, import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error(`${name} does not parse`);
  return r.value;
};
const R2 = load('trial-1km-r2');
const ASSETS = kitShapedAssets();
const byId = new Map(ASSETS.map((a) => [a.id, a]));

/** The count band of ledger R26 (density variation before P6's count): clusters and rocks on the r2 recipe. */
const CLUSTERS: [number, number] = [250, 450];
const ROCKS: [number, number] = [1800, 3000];
/** R26: at least this share of open stony ground has no rock within 30 m (the clearings). */
const CLEARING_SHARE_MIN = 0.3;
/**
 * R26's concentrations, two declared measures that an even spread fails: at least this share of clusters has
 * another dominant within 16 m (an outcrop of clusters), and the dominants' counts over 48 m squares of open stony
 * ground have at least this variance-to-mean ratio (crowded squares beside empty ones; an even spread is below 1).
 */
const CLOSE_SHARE_MIN = 0.5;
const DISPERSION_MIN = 2;

/** The drawn ground: the triangles of the cell heightfield the cook writes, read with engine-world's own query. */
function drawnGround(recipe: Recipe, fn: WorldFn): (x: number, z: number) => number {
  const cache = new Map<string, Heightfield>();
  const g = recipe.grid;
  return (x, z) => {
    const c = cellAt(g, x, z);
    if (c === undefined) throw new Error(`${x}, ${z} is outside the grid`);
    const key = `${c.x},${c.z}`;
    let h = cache.get(key);
    if (!h) cache.set(key, (h = cellHeightfield(fn, recipe, c.x, c.z)));
    return groundHeightAt(h, x - (g.originX + c.x * g.cellSize), z - (g.originZ + c.z * g.cellSize));
  };
}

function localVertices(a: KitAsset): number[][] {
  const out: number[][] = [];
  for (const p of a.mesh.primitives) for (let i = 0; i < p.positions.length; i += 3) out.push([p.positions[i], p.positions[i + 1], p.positions[i + 2]]);
  return out;
}

/** The highest of a rock's bottom vertices above the drawn ground, and its burial share at its centre. */
function contact(site: Site, ground: (x: number, z: number) => number): { gap: number; burial: number } {
  const a = byId.get(site.asset)!;
  const H = assetSize(a)[1];
  let gap = -Infinity;
  for (const [x, y, z] of localVertices(a)) {
    if (y > H * BOTTOM_SHARE) continue;
    const p = placePoint(site.t, site.r, site.s, x, y, z);
    gap = Math.max(gap, p[1] - ground(p[0], p[2]));
  }
  return { gap, burial: (ground(site.t[0], site.t[2]) - site.t[1]) / (H * site.s) };
}

describe('planLayout rocks with recipe.rocks (r2)', () => {
  const fn = createWorldFn(R2);
  const layout: Layout = planLayout(R2, fn, ASSETS);
  const rocks = layout.sites.filter((s) => byId.get(s.asset)?.kind === 'rock');
  const info = layout.rocks!;
  const ground = drawnGround(R2, fn);
  const siteOf = new Map(rocks.map((s) => [s.entity, s]));

  it('makes clusters and rocks within the R26 band, every rock in one cluster, the dominant first', () => {
    expect(info.clusters.length).toBeGreaterThanOrEqual(CLUSTERS[0]);
    expect(info.clusters.length).toBeLessThanOrEqual(CLUSTERS[1]);
    expect(rocks.length).toBeGreaterThanOrEqual(ROCKS[0]);
    expect(rocks.length).toBeLessThanOrEqual(ROCKS[1]);
    expect(info.clusters.flatMap((c) => c.entities).sort((p, q) => p - q)).toEqual(rocks.map((s) => s.entity).sort((p, q) => p - q));
    const [nMin, nMax] = R2.rocks!.clusterRocks;
    for (const c of info.clusters) {
      expect(c.entities.length).toBeGreaterThanOrEqual(nMin);
      expect(c.entities.length).toBeLessThanOrEqual(nMax);
      const [d, ...rest] = c.entities.map((e) => siteOf.get(e)!);
      expect(d.dominant).toBe(true);
      expect(d.s).toBeGreaterThanOrEqual(DOMINANT_SCALE_MIN);
      expect(d.s).toBeLessThanOrEqual(R2.rocks!.dominantScaleMax);
      for (const s of rest) {
        expect(s.dominant).toBe(false);
        expect(s.s).toBeLessThan(d.s);
      }
    }
  });

  it('keeps every cluster together: each other rock touches or nearly touches another rock of its cluster', () => {
    const radius = (s: Site): number => {
      const a = byId.get(s.asset)!;
      return ((a.footprint.max[0] - a.footprint.min[0] + a.footprint.max[1] - a.footprint.min[1]) / 4) * s.s;
    };
    for (const c of info.clusters) {
      const ss = c.entities.map((e) => siteOf.get(e)!);
      for (const s of ss.slice(1)) {
        const near = ss.some((o) => o !== s && Math.hypot(o.t[0] - s.t[0], o.t[2] - s.t[2]) <= 1.05 * (radius(o) + radius(s)));
        expect(near, `rock ${s.entity}`).toBe(true);
      }
    }
  });

  it('grounds every rock: no bottom vertex more than 5 cm above the drawn terrain, none buried past 40 %, tilt within the cap', () => {
    const cap = R2.rocks!.tiltMaxDegrees;
    for (const s of rocks) {
      const { gap, burial } = contact(s, ground);
      expect(gap, `rock ${s.entity}`).toBeLessThanOrEqual(0.05 + 1e-6);
      expect(burial, `rock ${s.entity}`).toBeLessThanOrEqual(0.4 + 1e-9);
      expect(burial, `rock ${s.entity}`).toBeGreaterThanOrEqual(R2.rocks!.burial[0] - 1e-9);
      const up = quatRotate(s.r, 0, 1, 0);
      expect((Math.acos(Math.min(1, up[1])) * 180) / Math.PI, `rock ${s.entity}`).toBeLessThanOrEqual(cap + 1e-6);
      expect(Math.hypot(...s.r)).toBeCloseTo(1, 12);
    }
    // The tilt is used: on this terrain many rocks lean.
    expect(rocks.filter((s) => quatRotate(s.r, 0, 1, 0)[1] < Math.cos((5 * Math.PI) / 180)).length).toBeGreaterThan(rocks.length / 4);
  });

  it('the contact check would catch a floating or a sunk rock', () => {
    const s = rocks[0];
    const lift = 0.1 - contact(s, ground).gap;
    expect(contact({ ...s, t: [s.t[0], s.t[1] + lift, s.t[2]] }, ground).gap).toBeGreaterThan(0.05);
    const H = assetSize(byId.get(s.asset)!)[1] * s.s;
    expect(contact({ ...s, t: [s.t[0], s.t[1] - 0.5 * H, s.t[2]] }, ground).burial).toBeGreaterThan(0.4);
  });

  const samples = openStonySamples(R2, fn);
  const dominants = rocks.filter((s) => s.dominant === true).map((s): Vec2 => [s.t[0], s.t[2]]);

  it('leaves clearings: at least 30 % of open stony ground has no rock within 30 m', () => {
    expect(samples.length).toBeGreaterThan(5000);
    expect(clearingShare(samples, rocks.map((s): Vec2 => [s.t[0], s.t[2]]))).toBeGreaterThanOrEqual(CLEARING_SHARE_MIN);
  });

  it('gathers clusters into outcrops: close neighbours and a clumped count over squares', () => {
    expect(closeNeighbourShare(dominants)).toBeGreaterThanOrEqual(CLOSE_SHARE_MIN);
    expect(quadratDispersion(dominants, samples, [R2.grid.originX, R2.grid.originZ])).toBeGreaterThanOrEqual(DISPERSION_MIN);
  });

  it('the concentration measures fail an even spread: the same number of dominants on a lattice over the stony ground', () => {
    // A square lattice over the open stony samples, thinned evenly to the dominants' count.
    const step = Math.sqrt((samples.length * 16) / dominants.length);
    const lattice = samples.filter(([x, z]) => Math.abs(((x + 1e4) % step) - step / 2) < 2 && Math.abs(((z + 1e4) % step) - step / 2) < 2);
    expect(lattice.length).toBeGreaterThan(dominants.length / 3);
    expect(closeNeighbourShare(lattice)).toBeLessThan(CLOSE_SHARE_MIN);
    expect(quadratDispersion(lattice, samples, [R2.grid.originX, R2.grid.originZ])).toBeLessThan(DISPERSION_MIN);
  });

  it('numbers rocks 1..n in their own cell, at most CLUSTER_ROCKS_PER_CELL a cell', () => {
    const base = reservedEntityBase(R2.grid);
    const perCell = new Map<string, number[]>();
    for (const s of rocks) {
      expect(s.entity).toBeLessThan(base);
      const c = entityCell(R2.grid, s.entity)!;
      expect({ x: c.x, z: c.z }).toEqual(s.cell);
      expect(cellAt(R2.grid, s.t[0], s.t[2])).toEqual(s.cell);
      perCell.set(`${c.x},${c.z}`, [...(perCell.get(`${c.x},${c.z}`) ?? []), c.local]);
    }
    for (const locals of perCell.values()) {
      expect(locals.length).toBeLessThanOrEqual(CLUSTER_ROCKS_PER_CELL);
      expect([...locals].sort((p, q) => p - q)).toEqual(locals.map((_, k) => k + 1));
    }
  });

  it('gives every rock over 1 m a box that holds every vertex of its rotated mesh above the ground, in every cell it overlaps', () => {
    const g = R2.grid;
    const all = [...new Set([...layout.boxes.values()].flat())];
    const boxOf = new Map(all.map((b) => [b.entity, b]));
    let boxed = 0;
    for (const s of rocks) {
      const a = byId.get(s.asset)!;
      const b = boxOf.get(s.entity);
      if (assetSize(a)[1] * s.s <= 1) {
        expect(b, `rock ${s.entity}`).toBeUndefined();
        continue;
      }
      boxed++;
      expect(b, `rock ${s.entity}`).toBeDefined();
      for (const [x, y, z] of localVertices(a)) {
        const p = placePoint(s.t, s.r, s.s, x, y, z);
        for (const c of [0, 2]) {
          expect(p[c]).toBeGreaterThanOrEqual(b!.min[c] - 1e-9);
          expect(p[c]).toBeLessThanOrEqual(b!.max[c] + 1e-9);
        }
        expect(p[1]).toBeLessThanOrEqual(b!.max[1] + 1e-9);
        if (p[1] >= ground(p[0], p[2])) expect(p[1], `rock ${s.entity}`).toBeGreaterThanOrEqual(b!.min[1] - 1e-9);
      }
      for (let cz = 0; cz < g.cellsZ; cz++) {
        for (let cx = 0; cx < g.cellsX; cx++) {
          const x0 = g.originX + cx * g.cellSize, z0 = g.originZ + cz * g.cellSize;
          const overlaps = b!.max[0] > x0 && b!.min[0] < x0 + g.cellSize && b!.max[2] > z0 && b!.min[2] < z0 + g.cellSize;
          if (overlaps) expect(layout.boxes.get(cz * g.cellsX + cx), `rock ${s.entity} cell ${cx},${cz}`).toContain(b);
        }
      }
    }
    expect(boxed).toBeGreaterThan(rocks.length / 3);
  });

  it('is deterministic', () => {
    const again = planLayout(R2, fn, ASSETS);
    expect(again.sites).toEqual(layout.sites);
    expect([...again.boxes]).toEqual([...layout.boxes]);
  });

  it('never makes worked stone (the carved waystone) a dominant, nor scales it above 1.2', () => {
    expect([...WORKED_STONE]).toEqual(['waystone']);
    const withWaystone = [...ASSETS, boxAsset('waystone', 'rock', 2.1, 2.4, 1)];
    const l = planLayout(R2, fn, withWaystone);
    const ways = l.sites.filter((s) => s.asset === 'waystone');
    expect(ways.length).toBeGreaterThan(10);
    for (const s of ways) {
      expect(s.dominant).toBe(false);
      expect(s.s).toBeLessThanOrEqual(WORKED_STONE_SCALE_MAX);
    }
  });

  it('a recipe without rocks keeps the scatter: no layout.rocks and no dominant on any site', () => {
    const { rocks: _r, ...r1 } = R2;
    const l1 = planLayout(r1, createWorldFn(r1), ASSETS);
    expect(l1.rocks).toBeUndefined();
    expect(l1.sites.every((s) => s.dominant === undefined)).toBe(true);
  });
});
