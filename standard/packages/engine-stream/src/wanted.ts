/**
 * The wanted set (rules 4 and 5) and the bootstrap set (D11). Textures and meshes, and their base levels, come from
 * `wantedResources` itself, so the runtime cannot drift from the forecast (D12); terrain variants and every
 * priority are derived here from the same walk over the level policy. Priority is the class rank times 1,000,000
 * plus the Chebyshev cell distance from the camera: root 0, shard coarse 1, cell coarse terrain 2, coarse placements 3,
 * detail (terrain, placements, rooms) 4; a resource wanted by several classes takes the lowest.
 */
import type { Catalog, CatalogShard, LayerEntry, MaterialEntry, ResourceDescriptor, World } from '@pof-std/contracts';
import {
  baseLevelFor, cellAt, placementResourceIndices, shardCounts, suffixRange, terrainResourceIndices, wantedLevels, wantedResources,
  type LevelPolicy, type Levels, type WantedResource,
} from '@pof-std/engine-world';
import type { Binder, MaterialSpec, TerrainSpec } from './binder.ts';
import type { WantSpec } from './pipeline.ts';

interface Tables { resources: readonly ResourceDescriptor[]; materials: readonly MaterialEntry[] }

export interface WantedSet {
  resources: Map<string, WantSpec>;
  /** Materials of the representations the levels may draw, by content key. */
  materials: Map<string, MaterialSpec>;
  levels: Levels;
  missingShards: { x: number; z: number }[];
}

const cheb = (ax: number, az: number, bx: number, bz: number): number => Math.max(Math.abs(ax - bx), Math.abs(az - bz));
const RANK = 1_000_000;

export function computeWanted(o: {
  world: World; catalog: Catalog; policy: LevelPolicy; blockAligned: boolean; binder: Binder;
  loaded(sx: number, sz: number): CatalogShard | undefined; cam: { x: number; z: number };
}): WantedSet {
  const { world, catalog, policy: p, binder, cam } = o;
  const g = world.grid;
  const n = shardCounts(g);
  const wr = wantedResources(world, catalog, { get: o.loaded }, cam, p, o.blockAligned);
  const prio = new Map<string, number>();
  const bumpLayer = (t: Tables, layer: LayerEntry, v: number, which: 'all' | 'terrain' | 'placements'): void => {
    const idx = which === 'terrain' ? terrainResourceIndices(layer, t)
      : which === 'placements' ? placementResourceIndices(layer, t) : [...terrainResourceIndices(layer, t), ...placementResourceIndices(layer, t)];
    for (const i of idx) {
      const d = t.resources[i];
      if (d && d.kind !== 'heightfield') prio.set(d.sha256, Math.min(prio.get(d.sha256) ?? Infinity, v));
    }
  };
  const resources = new Map<string, WantSpec>();
  const materials = new Map<string, MaterialSpec>();
  const terrain = (t: TerrainSpec | undefined, v: number): void => {
    if (!t) return;
    resources.set(t.resource, { kind: 'terrain', heightfield: t.heightfield, options: t.options, baseLevel: 0, priority: Math.min(v, resources.get(t.resource)?.priority ?? Infinity) });
    materials.set(t.material.key, t.material);
  };
  bumpLayer(catalog, catalog.root, 0, 'all');
  terrain(binder.root, 0);
  const camShard = { x: Math.floor(cam.x / g.shardCells), z: Math.floor(cam.z / g.shardCells) };
  const span = (lo: number, c: number): number => Math.max(0, lo - c, c - (lo + g.shardCells - 1));
  for (let sz = Math.max(0, camShard.z - p.coarseRadiusShards); sz <= Math.min(n.z - 1, camShard.z + p.coarseRadiusShards); sz++) {
    for (let sx = Math.max(0, camShard.x - p.coarseRadiusShards); sx <= Math.min(n.x - 1, camShard.x + p.coarseRadiusShards); sx++) {
      const shard = o.loaded(sx, sz);
      const bound = binder.shard(sx, sz);
      if (!shard || !bound) continue;
      const dist = Math.max(span(sx * g.shardCells, cam.x), span(sz * g.shardCells, cam.z));
      bumpLayer(shard, shard.coarse, RANK + dist, 'all');
      terrain(bound.coarse, RANK + dist);
      const refined = cheb(sx, sz, camShard.x, camShard.z) <= p.cellRadiusShards;
      for (const c of shard.cells) {
        const dc = cheb(c.x, c.z, cam.x, cam.z);
        const cell = bound.cells.get(c.z * g.cellsX + c.x);
        const ring = dc <= p.detailRadiusCells;
        bumpLayer(shard, c.coarse, 3 * RANK + dc, 'placements');
        if (refined) {
          bumpLayer(shard, c.coarse, 2 * RANK + dc, 'terrain');
          terrain(cell?.coarse, 2 * RANK + dc);
        }
        if (ring) {
          bumpLayer(shard, c.detail, 4 * RANK + dc, 'all');
          for (const room of c.rooms ?? []) bumpLayer(shard, room.detail, 4 * RANK + dc, 'all');
          terrain(cell?.detail, 4 * RANK + dc);
        }
        // A detail-ring cell needs its coarse placements ready too (Readiness: 'detail' implies the last LOD).
        for (const pl of cell?.placements ?? []) {
          if (pl.coarseLod !== undefined || (ring && pl.fineLod !== undefined)) for (const m of pl.materials) materials.set(m.key, m);
        }
      }
    }
  }
  for (const [sha, w] of wr.resources) {
    const d = w.descriptor;
    const priority = prio.get(sha) ?? 5 * RANK;
    if (d.kind === 'texture') resources.set(sha, { kind: 'texture', descriptor: d, baseLevel: w.baseLevel, priority });
    else if (d.kind === 'mesh') resources.set(sha, { kind: 'mesh', descriptor: d, baseLevel: 0, priority });
  }
  return { resources, materials, levels: wantedLevels(g, cam, p), missingShards: wr.missingShards };
}

/**
 * What a cold start needs before play (D11): the root layer with its terrain textures capped at 260 texels (asset
 * textures of root placements at 256), and the spawn cell's sim heightfield, coarse terrain (textures whole) and coarse
 * placements with asset textures capped at 256. `bytes` is what fetching them costs: a texture's level suffix range
 * when the blob allows one, else the whole blob.
 */
export function bootstrapResources(world: World, catalog: Catalog, spawnShard: CatalogShard, blockAligned: boolean): { resources: Map<string, WantedResource>; bytes: number } {
  const resources = new Map<string, WantedResource>();
  const add = (t: Tables, indices: readonly number[], cap: number | undefined): void => {
    for (const i of indices) {
      const d = t.resources[i];
      if (!d) continue;
      const level = d.kind === 'texture' ? baseLevelFor(d, cap, blockAligned) : 0;
      const have = resources.get(d.sha256);
      if (!have) resources.set(d.sha256, { descriptor: d, baseLevel: level });
      else if (level < have.baseLevel) have.baseLevel = level;
    }
  };
  add(catalog, terrainResourceIndices(catalog.root, catalog), 260);
  add(catalog, placementResourceIndices(catalog.root, catalog), 256);
  const at = cellAt(world.grid, world.spawn.x, world.spawn.z);
  const cell = at && spawnShard.cells.find((c) => c.x === at.x && c.z === at.z);
  if (cell) {
    add(spawnShard, [cell.sim.heightfield], undefined);
    add(spawnShard, terrainResourceIndices(cell.coarse, spawnShard), undefined);
    add(spawnShard, placementResourceIndices(cell.coarse, spawnShard), 256);
  }
  let bytes = 0;
  for (const w of resources.values()) bytes += w.descriptor.kind === 'texture' ? suffixRange(w.descriptor, w.baseLevel)?.bytes ?? w.descriptor.bytes : w.descriptor.bytes;
  return { resources, bytes };
}
