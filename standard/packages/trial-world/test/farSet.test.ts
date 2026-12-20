/**
 * The far set (phase 3, Task 4 ruling 6; plan P6): the coarse layers of a revision 2 world keep buildings, abutments
 * and the cluster dominants only, and the far occluders are exactly the boxes of what those layers draw. Checked on
 * real `cookShard` output for a few shards of the r2 world (a fake store and terrain cooker: no bake runs).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BlobStore } from '@pof-std/engine-cook';
import { cellIndex, reservedEntityBase } from '@pof-std/engine-world';
import { describe, expect, it } from 'vitest';
import type { CookedAsset } from '../src/cookAssets.ts';
import { cookShard, farOccluders, farSet, farTurnedOccluders, type ShardContext } from '../src/cookShard.ts';
import { placedRect } from '../src/geometry2d.ts';
import type { TerrainCooker, TerrainTextures } from '../src/cookTerrain.ts';
import { buildInterior } from '../src/interior.ts';
import { planLayout, type Site } from '../src/layout.ts';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import { PROP_OFFSET } from '../src/townPlan.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { kitShapedAssets } from './kitShapedAssets.ts';

const load = (name: string): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL(`../recipes/${name}.json`, import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error(`${name} does not parse`);
  return r.value;
};
const R2 = load('trial-1km-r2');
const ASSETS = kitShapedAssets();
const byId = new Map(ASSETS.map((a) => [a.id, a]));

const fakeStore: BlobStore = {
  put: async (bytes) => ({ sha256: 'f'.repeat(64), bytes: bytes.length, existed: false }),
  has: async () => true,
  get: async () => new Uint8Array(),
  pathOf: (s) => s,
};
const tex = { kind: 'texture' } as unknown as TerrainTextures['baseColor'];
const fakeTerrain: TerrainCooker = {
  lookup: async () => ({ baseColor: tex, normal: tex, orm: tex, light: tex }),
  bake: async () => { throw new Error('no bake in this test'); },
  encode: async () => { throw new Error('no encode in this test'); },
  close: async () => {},
};

describe('farSet and farOccluders', () => {
  const fn = createWorldFn(R2);
  const layout = planLayout(R2, fn, ASSETS);
  const g = R2.grid;
  const base = reservedEntityBase(g);
  const far = farSet(layout);
  const isRock = (s: Site): boolean => byId.get(s.asset)?.kind === 'rock';

  it('names the buildings, the abutments and the dominants, and no other rock or prop', () => {
    for (const s of layout.sites) {
      const want = isRock(s) ? s.dominant === true : s.entity < base + PROP_OFFSET;
      expect(far.has(s.entity), `site ${s.entity} (${s.asset})`).toBe(want);
    }
    expect(layout.sites.some((s) => s.entity >= base + PROP_OFFSET)).toBe(true);
    expect([...far].filter((e) => e < base).length).toBe(layout.rocks!.clusters.length);
  });

  it('is exactly what cookShard puts in the coarse layers, and the far occluders are exactly those sites\' boxes', async () => {
    const site = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!;
    const interior = buildInterior(R2, site, ASSETS);
    const sitesByCell = new Map<number, Site[]>();
    for (const s of layout.sites) {
      const k = cellIndex(g, s.cell.x, s.cell.z);
      sitesByCell.set(k, [...(sitesByCell.get(k) ?? []), s]);
    }
    const cooked = (id: string): CookedAsset => ({ id, mesh: { kind: 'mesh' } as unknown as CookedAsset['mesh'], materials: [], lastLod: 2 });
    const assets = new Map([...new Set([...layout.sites, ...interior.props].map((s) => s.asset))].map((id) => [id, cooked(id)]));
    const ctx: ShardContext = {
      recipe: R2, fn, store: fakeStore, terrain: fakeTerrain, layout, interior, interiorSite: site, room: cooked(interior.roomId), assets,
      sitesByCell, selected: () => true, seconds: { bake: 0, encode: 0 }, bakes: { baked: 0, cached: 0 },
    };
    // The town's shard (buildings, props) and the three shards with the most dominants.
    const shardOf = (s: Site): string => `${Math.floor(s.cell.x / g.shardCells)},${Math.floor(s.cell.z / g.shardCells)}`;
    const count = new Map<string, number>();
    for (const s of layout.sites) if (s.dominant === true) count.set(shardOf(s), (count.get(shardOf(s)) ?? 0) + 1);
    const shards = new Set([shardOf(site), ...[...count].sort((p, q) => q[1] - p[1]).slice(0, 3).map(([k]) => k)]);
    const coarse = new Set<number>();
    const placedHere = new Set<number>();
    for (const key of shards) {
      const [sx, sz] = key.split(',').map(Number);
      const out = await cookShard(ctx, sx, sz);
      expect(out.coarse.placements).toEqual([]);
      for (const c of out.cells) for (const p of c.coarse.placements) coarse.add(p.entity);
    }
    for (const s of layout.sites) if (shards.has(shardOf(s))) placedHere.add(s.entity);
    const expected = new Set([...far].filter((e) => placedHere.has(e)));
    expect([...coarse].sort((p, q) => p - q)).toEqual([...expected].sort((p, q) => p - q));
    expect([...coarse].some((e) => e < base)).toBe(true);
    // The far occluders: one box per far site that has a box, nothing else.
    const boxed = new Set([...layout.boxes.values()].flat().map((b) => b.entity));
    const occ = farOccluders(layout);
    expect(new Set(occ).size).toBe(occ.length);
    expect(occ.map((b) => b.entity).sort((p, q) => p - q)).toEqual([...far].filter((e) => boxed.has(e)).sort((p, q) => p - q));
  }, 60_000);

  it('turns the far occluders with their sites (R27): one per far box, the turned footprint inside the box\'s bounds, the same vertical extent', () => {
    const turned = farTurnedOccluders(layout, byId);
    const boxes = farOccluders(layout);
    expect(turned.map((b) => b.entity).sort((p, q) => p! - q!)).toEqual(boxes.map((b) => b.entity).sort((p, q) => p - q));
    const boxOf = new Map(boxes.map((b) => [b.entity, b]));
    const siteOf = new Map(layout.sites.map((q) => [q.entity, q]));
    let turnedSome = 0;
    for (const t of turned) {
      const b = boxOf.get(t.entity!)!;
      const s = siteOf.get(t.entity!)!;
      const a = byId.get(s.asset)!;
      expect([t.bottom, t.top]).toEqual([b.min[1], b.max[1]]);
      // The turned rectangle is the asset's footprint, scaled, turned by the site's yaw, at its position.
      expect(t.hx * 2).toBeCloseTo((a.footprint.max[0] - a.footprint.min[0]) * s.s, 9);
      expect(t.hz * 2).toBeCloseTo((a.footprint.max[1] - a.footprint.min[1]) * s.s, 9);
      // A tilted rock's box holds its tilted corners, so its level footprint may stick out by the tilt's shrink (1 - cos 25).
      const slack = s.dominant === true ? 0.1 * Math.hypot(t.hx, t.hz) : 1e-6;
      const corners = placedRect([-t.hx, -t.hz], [t.hx, t.hz], [t.cx, t.cz], t.yaw);
      for (const [x, z] of corners) {
        expect(x).toBeGreaterThanOrEqual(b.min[0] - slack);
        expect(x).toBeLessThanOrEqual(b.max[0] + slack);
        expect(z).toBeGreaterThanOrEqual(b.min[2] - slack);
        expect(z).toBeLessThanOrEqual(b.max[2] + slack);
      }
      if (Math.abs(Math.sin(2 * t.yaw)) > 0.2) turnedSome++;
    }
    expect(turnedSome).toBeGreaterThan(10);
  });

  it('keeps every rock far in a revision 1 world (no rocks block)', () => {
    const { rocks: _r, ...r1 } = R2;
    const l1 = planLayout(r1, createWorldFn(r1), ASSETS);
    const f1 = farSet(l1);
    for (const s of l1.sites) if (isRock(s)) expect(f1.has(s.entity)).toBe(true);
  });
});
