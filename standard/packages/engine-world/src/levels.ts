/**
 * The level policy: for a camera cell, which terrain level and which placement level of detail every cell shows, what is
 * shown given what has loaded, and which resources must be resident at which texture mip level. Pure: no I/O, no GPU.
 * Cameras are given as cell coordinates; a camera outside the grid is clamped onto it.
 */
import type { Catalog, CatalogShard, LayerEntry, MaterialEntry, ResourceDescriptor, World } from '@pof-std/contracts';
import { baseLevelFor } from './textureLevels.ts';
import { cellIndex, type Grid } from './grid.ts';

export interface LevelPolicy {
  id: string;
  /** Cells within this Chebyshev distance of the camera cell show detail terrain and detail placements. */
  detailRadiusCells: number;
  /** Shards within this Chebyshev distance of the camera shard show per-cell coarse terrain. */
  cellRadiusShards: number;
  /** Shards within this Chebyshev distance of the camera shard show their shard coarse layer and coarse placements. */
  coarseRadiusShards: number;
  /** Largest texture side, in texels, kept resident for a texture only coarse placements use. */
  coarseAssetTexels: number;
  /** Width of the skirt that hides cracks between terrain levels. */
  skirtMetres: number;
}

export const LEVELS_V1: LevelPolicy = {
  id: 'levels-v1',
  detailRadiusCells: 2,
  cellRadiusShards: 1,
  coarseRadiusShards: 3,
  coarseAssetTexels: 256,
  skirtMetres: 4,
};

export type ShardState = 'root' | 'shard' | 'cells';
export type PlacementState = 'none' | 'coarse' | 'detail';
/** Row-major arrays over the grid's shards (sz * shardsX + sx) and cells (z * cellsX + x). */
export interface Levels {
  shards: ShardState[];
  detail: boolean[];
  placements: PlacementState[];
}

export function shardCounts(g: Grid): { x: number; z: number } {
  return { x: Math.ceil(g.cellsX / g.shardCells), z: Math.ceil(g.cellsZ / g.shardCells) };
}

function clampCell(g: Grid, camera: { x: number; z: number }): { x: number; z: number } {
  const clamp = (v: number, n: number): number => Math.min(n - 1, Math.max(0, Math.floor(v)));
  return { x: clamp(camera.x, g.cellsX), z: clamp(camera.z, g.cellsZ) };
}

export function wantedLevels(g: Grid, camera: { x: number; z: number }, p: LevelPolicy): Levels {
  const cam = clampCell(g, camera);
  const camShard = { x: Math.floor(cam.x / g.shardCells), z: Math.floor(cam.z / g.shardCells) };
  const n = shardCounts(g);
  const shards: ShardState[] = [];
  for (let sz = 0; sz < n.z; sz++) {
    for (let sx = 0; sx < n.x; sx++) {
      const d = Math.max(Math.abs(sx - camShard.x), Math.abs(sz - camShard.z));
      shards.push(d <= p.cellRadiusShards ? 'cells' : d <= p.coarseRadiusShards ? 'shard' : 'root');
    }
  }
  const detail: boolean[] = [];
  const placements: PlacementState[] = [];
  for (let z = 0; z < g.cellsZ; z++) {
    for (let x = 0; x < g.cellsX; x++) {
      const inRing = Math.max(Math.abs(x - cam.x), Math.abs(z - cam.z)) <= p.detailRadiusCells;
      const d = Math.max(Math.abs(Math.floor(x / g.shardCells) - camShard.x), Math.abs(Math.floor(z / g.shardCells) - camShard.z));
      detail.push(inRing);
      placements.push(inRing ? 'detail' : d <= p.coarseRadiusShards ? 'coarse' : 'none');
    }
  }
  return { shards, detail, placements };
}

export interface Readiness {
  shardCoarse(sx: number, sz: number): boolean;
  cellCoarseTerrain(x: number, z: number): boolean;
  cellDetail(x: number, z: number): boolean;
  /**
   * The best state the cell's placements are ready at. States are ordered none < coarse < detail: 'coarse' means the last LOD
   * is ready, 'detail' means LOD 0 with full textures is ready and the last LOD is ready too. A runtime must not report
   * 'detail' before the last LOD has loaded.
   */
  cellPlacements(x: number, z: number): PlacementState;
}

const SHARD_RANK: Record<ShardState, number> = { root: 0, shard: 1, cells: 2 };
const RANK: Record<PlacementState, number> = { none: 0, coarse: 1, detail: 2 };

/**
 * What is drawn now. `previous` is the last result (undefined at the start); the root is always ready. Shard states are
 * ordered root < shard < cells. A shard takes its wanted state when that is ready; otherwise its previous state when that is
 * finer than the wanted one and still ready (a coarsening shard holds its cells until the coarser level is usable); otherwise
 * the finest ready state coarser than the wanted one. Placements have no hold: a cell shows the wanted state if ready at it,
 * else 'coarse' if ready at it, else 'none'.
 */
export function activeLevels(g: Grid, wanted: Levels, ready: Readiness, previous: Levels | undefined): Levels {
  const n = shardCounts(g);
  const shardReady = (state: ShardState, sx: number, sz: number): boolean => {
    if (state === 'root') return true;
    if (state === 'shard') return ready.shardCoarse(sx, sz);
    for (let z = sz * g.shardCells; z < Math.min(g.cellsZ, (sz + 1) * g.shardCells); z++) {
      for (let x = sx * g.shardCells; x < Math.min(g.cellsX, (sx + 1) * g.shardCells); x++) {
        if (!ready.cellCoarseTerrain(x, z)) return false;
      }
    }
    return true;
  };
  const shards: ShardState[] = [];
  for (let sz = 0; sz < n.z; sz++) {
    for (let sx = 0; sx < n.x; sx++) {
      const i = sz * n.x + sx;
      const want = wanted.shards[i];
      const before = previous?.shards[i];
      const candidates: ShardState[] = [want];
      if (before !== undefined && SHARD_RANK[before] > SHARD_RANK[want]) candidates.push(before);
      candidates.push(...(['shard', 'root'] as const).filter((s) => SHARD_RANK[s] < SHARD_RANK[want]));
      shards.push(candidates.find((s) => shardReady(s, sx, sz)) ?? 'root');
    }
  }
  const detail: boolean[] = [];
  const placements: PlacementState[] = [];
  for (let z = 0; z < g.cellsZ; z++) {
    for (let x = 0; x < g.cellsX; x++) {
      const c = cellIndex(g, x, z);
      const inRefined = shards[Math.floor(z / g.shardCells) * n.x + Math.floor(x / g.shardCells)] === 'cells';
      detail.push(inRefined && wanted.detail[c] && ready.cellDetail(x, z));
      const got = RANK[ready.cellPlacements(x, z)];
      const want = wanted.placements[c];
      if (RANK[want] <= got) placements.push(want);
      else if (got >= RANK.coarse) placements.push('coarse');
      else placements.push('none');
    }
  }
  return { shards, detail, placements };
}

export interface WantedResource {
  descriptor: ResourceDescriptor;
  baseLevel: number;
}
export interface ShardSource {
  get(sx: number, sz: number): CatalogShard | undefined;
}

interface Tables {
  resources: readonly ResourceDescriptor[];
  materials: readonly MaterialEntry[];
}

function materialTextures(m: MaterialEntry | undefined): number[] {
  if (!m) return [];
  return [m.baseColor, m.normal, m.orm, m.emissive, m.light].filter((i): i is number => i !== undefined);
}

/** A layer's terrain resources: its heightfield and the textures of its terrain material. */
export function terrainResourceIndices(layer: LayerEntry, t: Tables): number[] {
  return layer.terrain ? [layer.terrain.heightfield, ...materialTextures(t.materials[layer.terrain.material])] : [];
}

/** A layer's placement resources: each placement's mesh and the textures of its materials. */
export function placementResourceIndices(layer: LayerEntry, t: Tables): number[] {
  const out: number[] = [];
  for (const p of layer.placements) {
    out.push(p.mesh);
    for (const m of p.materials) out.push(...materialTextures(t.materials[m]));
  }
  return out;
}

export function wantedResources(
  world: World,
  catalog: Catalog,
  shards: ShardSource,
  camera: { x: number; z: number },
  p: LevelPolicy,
  blockAligned: boolean,
): { resources: Map<string, WantedResource>; missingShards: { x: number; z: number }[] } {
  const g = world.grid;
  const cam = clampCell(g, camera);
  const camShard = { x: Math.floor(cam.x / g.shardCells), z: Math.floor(cam.z / g.shardCells) };
  const n = shardCounts(g);
  const resources = new Map<string, WantedResource>();
  const missingShards: { x: number; z: number }[] = [];

  const want = (t: Tables, indices: readonly number[], coarseAssets: boolean): void => {
    for (const i of indices) {
      const d = t.resources[i];
      if (!d) continue;
      const level = d.kind === 'texture' && coarseAssets ? baseLevelFor(d, p.coarseAssetTexels, blockAligned) : 0;
      const have = resources.get(d.sha256);
      if (!have) resources.set(d.sha256, { descriptor: d, baseLevel: level });
      else if (level < have.baseLevel) have.baseLevel = level;
    }
  };
  const wantLayer = (t: Tables, layer: LayerEntry): void => {
    want(t, terrainResourceIndices(layer, t), false);
    want(t, placementResourceIndices(layer, t), false);
  };

  wantLayer(catalog, catalog.root);
  for (let sz = Math.max(0, camShard.z - p.coarseRadiusShards); sz <= Math.min(n.z - 1, camShard.z + p.coarseRadiusShards); sz++) {
    for (let sx = Math.max(0, camShard.x - p.coarseRadiusShards); sx <= Math.min(n.x - 1, camShard.x + p.coarseRadiusShards); sx++) {
      const shard = shards.get(sx, sz);
      if (!shard) {
        missingShards.push({ x: sx, z: sz });
        continue;
      }
      wantLayer(shard, shard.coarse);
      const refined = Math.max(Math.abs(sx - camShard.x), Math.abs(sz - camShard.z)) <= p.cellRadiusShards;
      for (const c of shard.cells) {
        want(shard, placementResourceIndices(c.coarse, shard), true);
        if (refined) want(shard, terrainResourceIndices(c.coarse, shard), false);
        if (Math.max(Math.abs(c.x - cam.x), Math.abs(c.z - cam.z)) <= p.detailRadiusCells) {
          wantLayer(shard, c.detail);
          for (const room of c.rooms ?? []) wantLayer(shard, room.detail);
          want(shard, [c.sim.heightfield], false);
        }
      }
    }
  }
  return { resources, missingShards };
}
