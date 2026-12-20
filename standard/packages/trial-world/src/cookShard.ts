/**
 * One shard of the cook: its coarse terrain, and per cell the sim layer (heightfield, collision boxes,
 * the interior's door), the detail layer (terrain at stride 1, every site of the cell at LOD 0, the
 * interior in `rooms`) and the cell's coarse layer (the same heightfield at stride 4, the same sites at
 * their mesh's last LOD). A site's tint (the street town's buildings) goes on its placements at every LOD. Cells outside `recipe.cells` keep their heightfield and sim layer and get
 * empty detail and coarse layers; a shard with no selected cell gets an empty coarse layer.
 *
 * Every bake of the shard runs first (or comes from the cache), then every encode; the drafts are
 * built afterwards in a fixed order, so the result does not depend on which job finished first.
 */
import type { CellProducts, LayerDraft } from '@pof-std/engine-cook';
import { cellAt, cellBounds, cellEntityId, cellIndex, reservedEntityBase, type Grid } from '@pof-std/engine-world';
import type { BlobStore } from '@pof-std/engine-cook';
import type { CookedAsset } from './cookAssets.ts';
import { putHeightfield, regionHeightfield, terrainMaterial, type Region, type TerrainCooker, type TerrainTextures } from './cookTerrain.ts';
import type { Interior } from './interior.ts';
import type { Layout, Site } from './layout.ts';
import { COARSE_SPACING, type Recipe } from './recipe.ts';
import { cellHeightfield } from './terrain.ts';
import type { WorldFn } from './worldFn.ts';

export { COARSE_SPACING } from './recipe.ts';
/** A cell's coarse layer draws its heightfield at this stride. */
export const CELL_COARSE_STRIDE = 4;
/** The interior's room shell: the building's entity plus this. */
export const ROOM_SHELL_OFFSET = 63;
export const SHARD_TERRAIN_OFFSET = 8192;
export const ROOT_TERRAIN_OFFSET = 16383;

export interface ShardContext {
  recipe: Recipe;
  fn: WorldFn;
  store: BlobStore;
  terrain: TerrainCooker;
  layout: Layout;
  interior: Interior;
  /** The building that holds the interior. */
  interiorSite: Site;
  room: CookedAsset;
  assets: Map<string, CookedAsset>;
  /** Sites per cell index, in the layout's order. */
  sitesByCell: Map<number, Site[]>;
  selected(x: number, z: number): boolean;
  seconds: { bake: number; encode: number };
  /** Regions baked, and regions whose textures came from the bake cache. */
  bakes: { baked: number; cached: number };
}

const empty = (): LayerDraft => ({ resources: [], placements: [] });

/** Bakes (or finds in the cache) and encodes every region, in two timed phases, counting bakes and cache hits. */
export async function cookRegions(c: Pick<ShardContext, 'terrain' | 'seconds' | 'bakes'>, regions: Region[]): Promise<TerrainTextures[]> {
  let t = performance.now();
  const baked = await Promise.all(regions.map(async (r) => {
    const hit = await c.terrain.lookup(r);
    if (hit) {
      c.bakes.cached++;
      return { hit };
    }
    const maps = await c.terrain.bake(r);
    c.bakes.baked++;
    return { maps };
  }));
  c.seconds.bake += (performance.now() - t) / 1000;
  t = performance.now();
  const out = await Promise.all(regions.map((r, i) => {
    const b = baked[i];
    return b.hit ?? c.terrain.encode(r, b.maps!);
  }));
  c.seconds.encode += (performance.now() - t) / 1000;
  return out;
}

function placement(site: Site, asset: CookedAsset, lod: number, entity = site.entity): LayerDraft['placements'][number] {
  return { entity, mesh: asset.mesh, lod, materials: asset.materials, t: site.t, r: site.r, s: site.s };
}

/** A layout site's own placement: its transform and, when it has one, its tint (the room built inside it takes none). */
export function sitePlacement(site: Site, asset: CookedAsset, lod: number): LayerDraft['placements'][number] {
  const p = placement(site, asset, lod);
  if (site.tint !== undefined) p.tint = site.tint;
  return p;
}

export async function cookShard(c: ShardContext, sx: number, sz: number): Promise<{ coarse: LayerDraft; cells: CellProducts[] }> {
  const { recipe, fn } = c;
  const g: Grid = recipe.grid;
  const n = g.shardCells;
  const cells: { x: number; z: number }[] = [];
  for (let z = sz * n; z < (sz + 1) * n; z++) for (let x = sx * n; x < (sx + 1) * n; x++) cells.push({ x, z });
  const chosen = cells.filter((q) => c.selected(q.x, q.z));

  const shardSize = n * g.cellSize;
  const shardMinX = g.originX + sx * shardSize;
  const shardMinZ = g.originZ + sz * shardSize;
  const regions: Region[] = [];
  if (chosen.length > 0) regions.push({ minX: shardMinX, minZ: shardMinZ, size: shardSize, texels: recipe.shardTexels });
  for (const q of chosen) {
    const b = cellBounds(g, q.x, q.z);
    regions.push({ minX: b.minX, minZ: b.minZ, size: g.cellSize, texels: recipe.detailTexels });
    regions.push({ minX: b.minX, minZ: b.minZ, size: g.cellSize, texels: recipe.coarseTexels });
  }
  const textures = await cookRegions(c, regions);
  const material = (i: number) => terrainMaterial(textures[i], regions[i].texels, recipe.gutter);

  const coarse = empty();
  if (chosen.length > 0) {
    const hf = await putHeightfield(c.store, regionHeightfield(fn, g, shardMinX, shardMinZ, shardSize, COARSE_SPACING));
    coarse.terrain = { heightfield: hf, stride: 1, material: material(0), entity: reservedEntityBase(g) + SHARD_TERRAIN_OFFSET + sz * (g.cellsX / n) + sx };
  }

  const door = c.interior.door.at;
  const doorCell = cellAt(g, door[0], door[2]);
  const out: CellProducts[] = [];
  for (const q of cells) {
    const hf = await putHeightfield(c.store, cellHeightfield(fn, recipe, q.x, q.z));
    const interactables = doorCell && doorCell.x === q.x && doorCell.z === q.z
      ? [{ id: 'interior-door', kind: 'door' as const, at: door, target: c.interior.door.teleport.id }]
      : [];
    const cell: CellProducts = {
      x: q.x, z: q.z,
      sim: { heightfield: hf, boxes: c.layout.boxes.get(cellIndex(g, q.x, q.z)) ?? [], interactables },
      detail: empty(),
      coarse: empty(),
    };
    const k = chosen.indexOf(q);
    if (k >= 0) {
      const entity = cellEntityId(g, q.x, q.z, 0);
      cell.detail.terrain = { heightfield: hf, stride: 1, material: material(1 + 2 * k), entity };
      cell.coarse.terrain = { heightfield: hf, stride: CELL_COARSE_STRIDE, material: material(2 + 2 * k), entity };
      for (const site of c.sitesByCell.get(cellIndex(g, q.x, q.z)) ?? []) {
        const asset = c.assets.get(site.asset);
        if (!asset) throw new Error(`site ${site.entity} places ${site.asset}, which was not cooked`);
        cell.detail.placements.push(sitePlacement(site, asset, 0));
        cell.coarse.placements.push(sitePlacement(site, asset, asset.lastLod));
      }
      const b = c.interiorSite;
      if (b.cell.x === q.x && b.cell.z === q.z) {
        const room = empty();
        room.placements.push(placement(b, c.room, 0, b.entity + ROOM_SHELL_OFFSET));
        for (const p of c.interior.props) {
          const asset = c.assets.get(p.asset);
          if (!asset) throw new Error(`interior prop ${p.entity} places ${p.asset}, which was not cooked`);
          room.placements.push(placement(p, asset, 0));
        }
        cell.rooms = [{ id: c.interior.roomId, detail: room }];
      }
    }
    out.push(cell);
  }
  return { coarse, cells: out };
}
