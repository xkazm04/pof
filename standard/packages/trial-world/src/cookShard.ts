/**
 * One shard of the cook: its coarse terrain, and per cell the sim layer (heightfield, collision boxes,
 * the interior's door), the detail layer (terrain at stride 1, every site of the cell at LOD 0, the
 * interior in `rooms`) and the cell's coarse layer (the same heightfield at stride 4, the cell's sites of the
 * far set (`farSet`) at their mesh's last LOD; with `water`, both also place the cell's river surface). A site's tint (the street town's buildings) and light sample (a recipe with `water`) go on its placements at every LOD. Cells outside `recipe.cells` keep their heightfield and sim layer and get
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
import { ABUTMENT_OFFSET, BRIDGE_SPAN_OFFSET, type Box, type Layout, type Site } from './layout.ts';
import { CELL_COARSE_STRIDE, COARSE_SPACING, type Recipe } from './recipe.ts';
import { cellHeightfield } from './terrain.ts';
import { rotate, twistYaw } from './geometry2d.ts';
import type { KitAsset } from './kits/kitTypes.ts';
import type { TurnedBox } from './occluderIndex.ts';
import { waterEntity } from './water.ts';
import type { WorldFn } from './worldFn.ts';

export { COARSE_SPACING } from './recipe.ts';
/** A cell's coarse layer draws its heightfield at this stride (recipe.ts; the river surface's shore rule reads it too). */
export { CELL_COARSE_STRIDE };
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
  /** A recipe with `water`: per cell index, the cell's cooked river surface and its placement's translation (water.ts). */
  water?: Map<number, { asset: CookedAsset; t: [number, number, number] }>;
}

const empty = (): LayerDraft => ({ resources: [], placements: [] });

const farSets = new WeakMap<Layout, Set<number>>();

/**
 * The far set: the entities of the sites placed in coarse layers (a cell's coarse layer, at the mesh's last LOD).
 * It holds the buildings, the two abutments and, of the rocks, every rock of a revision 1 world but only the
 * cluster dominants of a revision 2 one (`layout.rocks` present); the town's props are detail only. The same set
 * names the far occluders (`farOccluders`): what casts a shadow at distance is exactly what is drawn there.
 * A shard's coarse layer draws no placements itself, but the cells' coarse placements stay drawn while it shows (out to
 * three shards), so its light map's occluder channel holds the far occluders too; only the root, which draws no
 * placement of the far set, has none: its occluder channel is baked from the terrain alone (cookTerrain.ts).
 */
export function farSet(layout: Layout): Set<number> {
  let s = farSets.get(layout);
  if (s) return s;
  // Cell-local ids (below the reserved base) are rocks; the reserved range holds buildings, abutments and props.
  const base = layout.bridge.firstEntity - BRIDGE_SPAN_OFFSET;
  const buildings = new Set(layout.town.buildings.map((b) => b.entity));
  s = new Set<number>();
  for (const site of layout.sites) {
    const rock = site.entity < base;
    const abutment = site.entity === base + ABUTMENT_OFFSET || site.entity === base + ABUTMENT_OFFSET + 1;
    if (rock ? layout.rocks === undefined || site.dominant === true : buildings.has(site.entity) || abutment) s.add(site.entity);
  }
  farSets.set(layout, s);
  return s;
}

/** The collision boxes of the far set's sites, each once: the occluders of the layers that draw placements at distance. */
export function farOccluders(layout: Layout): Box[] {
  const far = farSet(layout);
  return [...new Set([...layout.boxes.values()].flat())].filter((b) => far.has(b.entity));
}

/**
 * The far occluders turned with their sites (ledger R27): for each far site with a box, its asset's footprint rectangle,
 * scaled, turned by the site's yaw (a grounded rock's twist about +Y, `twistYaw`) at its position, with the vertical
 * extent of its box (a building or abutment from its ground to its height; a dominant rock its real tilted, sunk bounds
 * above the ground). What the light map's g channel, the sky term and the placement samples read, instead of the boxes'
 * axis-aligned bounds, which around a turned building overshoot its footprint and swallow its neighbours.
 */
export function farTurnedOccluders(layout: Layout, assets: ReadonlyMap<string, KitAsset>): TurnedBox[] {
  const siteOf = new Map(layout.sites.map((s) => [s.entity, s]));
  return farOccluders(layout).map((b) => {
    const site = siteOf.get(b.entity)!;
    const a = assets.get(site.asset);
    if (a === undefined) throw new Error(`farTurnedOccluders: site ${site.entity} places ${site.asset}, which is not among the assets`);
    const yaw = twistYaw(site.r);
    const [fx0, fz0] = a.footprint.min;
    const [fx1, fz1] = a.footprint.max;
    const [ox, oz] = rotate(((fx0 + fx1) / 2) * site.s, ((fz0 + fz1) / 2) * site.s, yaw);
    return { cx: site.t[0] + ox, cz: site.t[2] + oz, hx: ((fx1 - fx0) / 2) * site.s, hz: ((fz1 - fz0) / 2) * site.s, yaw, bottom: b.min[1], top: b.max[1], entity: b.entity };
  });
}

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

/** A layout site's own placement: its transform and, when it has them, its tint and light sample (the room built inside it takes neither). */
export function sitePlacement(site: Site, asset: CookedAsset, lod: number): LayerDraft['placements'][number] {
  const p = placement(site, asset, lod);
  if (site.tint !== undefined) p.tint = site.tint;
  if (site.light !== undefined) p.light = site.light;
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
      const far = farSet(c.layout);
      for (const site of c.sitesByCell.get(cellIndex(g, q.x, q.z)) ?? []) {
        const asset = c.assets.get(site.asset);
        if (!asset) throw new Error(`site ${site.entity} places ${site.asset}, which was not cooked`);
        cell.detail.placements.push(sitePlacement(site, asset, 0));
        if (far.has(site.entity)) cell.coarse.placements.push(sitePlacement(site, asset, asset.lastLod));
      }
      const w = c.water?.get(cellIndex(g, q.x, q.z));
      if (w !== undefined) {
        // The river surface: one mesh with one LOD, the same in the detail and the coarse layer, under one entity.
        const p = { entity: waterEntity(g, q.x, q.z), mesh: w.asset.mesh, lod: 0, materials: w.asset.materials, t: w.t, r: [0, 0, 0, 1] as [number, number, number, number], s: 1 };
        cell.detail.placements.push(p);
        cell.coarse.placements.push({ ...p });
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
