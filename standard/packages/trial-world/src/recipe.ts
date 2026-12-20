/**
 * The recipe: the generator's private input. It has no `pof.*` format id and is not a wire format of
 * `@pof-std/contracts`; it reuses that package's grid schema, slug and parse-result shape.
 */
import { Slug, WorldGridSchema, runParse, type ParseResult } from '@pof-std/contracts';
import type { Grid } from '@pof-std/engine-world';
import { z } from 'zod';

export interface Recipe {
  id: string;
  seed: number;
  grid: Grid;
  /**
   * The cells to cook: one inclusive rectangle or a list of them (a cell in any rectangle is cooked, once);
   * absent = all. `cellSelected` is the one test of it.
   */
  cells?: CellRect | CellRect[];
  /** Metres between heightfield samples (0.5). */
  heightSpacing: number;
  detailTexels: number;
  coarseTexels: number;
  shardTexels: number;
  rootTexels: number;
  gutter: number;
  /** Kit textures are resized to at most this side. */
  assetTexelsMax: number;
  supercompression: 'none' | 'zstd';
  jobs: number;
  /**
   * `buildings`: min, max count. `plan` present: the street town of world revision 2 (a square, streets
   * leaving it, a ring lane, lots that share frontage, a landmark on the square). Absent: revision 1's paved
   * disc, so the control world's recipe keeps giving the control world.
   */
  town: { centre: [number, number]; radius: number; buildings: [number, number]; plan?: TownPlanRecipe };
  /** Present: rock clusters, each rock grounded on a plane fitted under it (world revision 2). Absent: revision 1's even scatter. */
  rocks?: RockRecipe;
  /**
   * Present: the river has a surface, the light map is the two-channel softened one and every placement carries a
   * light sample (world revision 2, water.ts, softSun.ts, placementLight.ts). Absent: revision 1's dry bed, hard
   * one-channel light map and no samples, so a recipe without it gives exactly the old world.
   */
  water?: WaterRecipe;
  /**
   * Present (with a town plan): the mill worker stands in the town, once on the square and once beside doorway-1
   * (figures.ts), wearing the costume `costume` (the doorway's figure `doorwayCostume` when given): the name of a
   * versioned costume under `standard/trials/phase3/mannequin/costumes/`. Absent: no figure, so a recipe without it
   * gives exactly the old world.
   */
  figure?: FigureRecipe;
  bridge: { a: [number, number]; b: [number, number] };
  /**
   * `ruralMetres`: min, max length. `orbitRadius` is the radius of revision 1's `town-orbit` circle; it is unused
   * when the town has a plan (`town-orbit` then walks the streets and the square, routes.ts).
   */
  routes: { ruralMetres: [number, number]; margin: number; approachMetres: number; orbitRadius: number };
}

/** The street town's parameters (metres unless said). The generator may read more from its own constants. */
export interface TownPlanRecipe {
  /** Side of the square. */
  squareSide: number;
  /** Streets leaving the square. */
  streets: number;
  streetWidth: number;
  ringLane: boolean;
  /** The most a building's front may stand back from its street. */
  setbackMax: number;
  /** The asset on the square and its uniform scale. */
  landmark: { asset: string; scale: number };
  /** The least share of the square's edge that is built. */
  enclosureMin: number;
}

/** An inclusive rectangle of cells. */
export interface CellRect { x0: number; z0: number; x1: number; z1: number }

/** The mill worker's costumes (figures.ts). */
export interface FigureRecipe {
  costume: string;
  doorwayCostume?: string;
}

/** The river surface's parameters (metres). */
export interface WaterRecipe {
  /** The cell meshes' lattice step, about (each cell is cut into round(cellSize / cellStep) steps a side). */
  cellStep: number;
  /** The root fallback's lattice step, about (round(grid extent / fallbackStep) steps a side). */
  fallbackStep: number;
  /** How far the surface reaches past the water's edge into the bank, at least. */
  bankReach: number;
  /** `uv0` is metres over this; it divides the cell size and the grid origin, so the waves tile across cells. */
  tileMetres: number;
}

/** The rock clusters' parameters. */
export interface RockRecipe {
  /** Metres between cluster centres (a Poisson radius). */
  clusterSpacing: number;
  /** Rocks in a cluster: min, max. */
  clusterRocks: [number, number];
  /** The largest scale of a cluster's dominant rock. */
  dominantScaleMax: number;
  /** The most a rock tilts to follow the ground under it. */
  tiltMaxDegrees: number;
  /** How far a rock sinks, as a share of its height: min, max. */
  burial: [number, number];
}

/** The most buildings a town can hold: building n takes entity ids base + 64 n .. + 63, and base + 4096 is the first abutment. */
export const MAX_BUILDINGS = 63;

/** A cell's coarse layer draws the cell's heightfield at this stride (cookShard.ts). */
export const CELL_COARSE_STRIDE = 4;

/** Coarse heightfields (shard and root) sample the world every 2 m, on the lattice through the world's 0. */
export const COARSE_SPACING = 2;

/**
 * The most shards a grid may have: shard terrain takes entity ids `reservedEntityBase + 8192 + shardIndex` and the
 * root `reservedEntityBase + 16383` (cookShard.ts), so shard index 8191 would be the root's.
 */
export const MAX_SHARDS = 8191;

/** The largest side of any map the recipe can ask for. */
export const MAX_MAP_SIDE = 8192;

/** The side of a terrain map's light map: a quarter of the map's, at least 16. */
export function lightTexelsFor(texels: number): number {
  return Math.max(16, texels / 4);
}

/**
 * The light map's gutter: the map's gutter scaled with the side, so one UV transform addresses all
 * four maps of a terrain (with gutter 8: 1024 -> 256 with gutter 2; 16 -> 16 with gutter 8).
 */
export function lightGutterFor(texels: number, gutter: number): number {
  return (gutter * lightTexelsFor(texels)) / texels;
}

const U32_MAX = 4_294_967_295;
const Num = z.number();
const Point = z.tuple([Num, Num]);
const CellIndex = z.number().int().min(0);
const Texels = z.number().int().min(16);
const TEXEL_KEYS = ['detailTexels', 'coarseTexels', 'shardTexels', 'rootTexels'] as const;
const Rect = z.strictObject({ x0: CellIndex, z0: CellIndex, x1: CellIndex, z1: CellIndex });

const RecipeSchema = z
  .strictObject({
    id: Slug,
    seed: z.number().int().min(0).max(U32_MAX),
    grid: WorldGridSchema,
    cells: z.union([Rect, z.array(Rect).min(1)]).optional(),
    heightSpacing: z.number().gt(0),
    detailTexels: Texels,
    coarseTexels: Texels,
    shardTexels: Texels,
    rootTexels: Texels,
    gutter: z.number().int().min(0),
    assetTexelsMax: z.number().int().min(1),
    supercompression: z.enum(['none', 'zstd']),
    jobs: z.number().int().min(1).max(256),
    town: z.strictObject({
      centre: Point,
      radius: z.number().gt(0),
      // Building n is entity reservedEntityBase + 64 n; from n = 64 on that reaches the abutments' ids.
      buildings: z.tuple([z.number().int().min(1).max(MAX_BUILDINGS), z.number().int().min(1).max(MAX_BUILDINGS)]),
      plan: z
        .strictObject({
          squareSide: z.number().gt(0),
          streets: z.number().int().min(2).max(8),
          streetWidth: z.number().gt(0),
          ringLane: z.boolean(),
          setbackMax: z.number().min(0),
          landmark: z.strictObject({ asset: z.string().min(1), scale: z.number().gt(0) }),
          enclosureMin: z.number().gt(0).max(1),
        })
        .optional(),
    }),
    rocks: z
      .strictObject({
        clusterSpacing: z.number().gt(0),
        clusterRocks: z.tuple([z.number().int().min(1).max(32), z.number().int().min(1).max(32)]),
        dominantScaleMax: z.number().min(1),
        tiltMaxDegrees: z.number().min(0).lt(90),
        burial: z.tuple([z.number().min(0).lt(1), z.number().min(0).lt(1)]),
      })
      .optional(),
    water: z
      .strictObject({ cellStep: z.number().gt(0), fallbackStep: z.number().gt(0), bankReach: z.number().min(0), tileMetres: z.number().gt(0) })
      .optional(),
    figure: z.strictObject({ costume: Slug, doorwayCostume: Slug.optional() }).optional(),
    bridge: z.strictObject({ a: Point, b: Point }),
    routes: z.strictObject({
      ruralMetres: z.tuple([z.number().gt(0), z.number().gt(0)]),
      margin: z.number().min(0),
      approachMetres: z.number().gt(0),
      orbitRadius: z.number().gt(0),
    }),
  })
  .superRefine((r, ctx) => {
    const issue = (path: (string | number)[], message: string): void => ctx.addIssue({ code: 'custom', path, message });
    const g = r.grid;
    if (g.cellsX !== g.cellsZ) issue(['grid', 'cellsZ'], `the grid must be square: cellsX ${g.cellsX} != cellsZ ${g.cellsZ}`);
    if (!(g.heightMax > g.heightMin)) issue(['grid', 'heightMax'], 'heightMax must be greater than heightMin');
    if (g.cellsX % g.shardCells !== 0 || g.cellsZ % g.shardCells !== 0) {
      issue(['grid', 'shardCells'], `shardCells ${g.shardCells} must divide cellsX ${g.cellsX} and cellsZ ${g.cellsZ}`);
    }
    if (r.cells !== undefined) {
      const list = Array.isArray(r.cells);
      (list ? r.cells as CellRect[] : [r.cells as CellRect]).forEach((c, k) => {
        const at = list ? ['cells', k] : ['cells'];
        if (c.x1 < c.x0 || c.z1 < c.z0) issue(at, `cells ${c.x0},${c.z0}..${c.x1},${c.z1} is inverted`);
        if (c.x1 >= g.cellsX || c.z1 >= g.cellsZ) {
          issue(at, `cells ${c.x0},${c.z0}..${c.x1},${c.z1} is outside the ${g.cellsX} x ${g.cellsZ} grid`);
        }
      });
    }
    if (r.water !== undefined) {
      const t = r.water.tileMetres;
      const divides = (v: number): boolean => Number.isInteger(v / t);
      if (!divides(g.cellSize) || !divides(g.originX) || !divides(g.originZ)) {
        issue(['water', 'tileMetres'], `tileMetres ${t} must divide the cell size ${g.cellSize} and the grid origin ${g.originX}, ${g.originZ}`);
      }
    }
    const shards = (g.cellsX / g.shardCells) * (g.cellsZ / g.shardCells);
    if (shards > MAX_SHARDS) issue(['grid', 'shardCells'], `the grid has ${shards} shards, more than the ${MAX_SHARDS} the reserved shard terrain entity range holds`);
    // The shard coarse and root heightfields sample the 2 m lattice from each region's minimum corner.
    const onLattice = (v: number) => Number.isInteger(v / COARSE_SPACING);
    if (!onLattice(g.originX)) issue(['grid', 'originX'], `originX ${g.originX} is off the ${COARSE_SPACING} m coarse lattice`);
    if (!onLattice(g.originZ)) issue(['grid', 'originZ'], `originZ ${g.originZ} is off the ${COARSE_SPACING} m coarse lattice`);
    const shardSize = g.shardCells * g.cellSize;
    if (!onLattice(shardSize)) issue(['grid', 'shardCells'], `shard size ${shardSize} m (shardCells x cellSize) is off the ${COARSE_SPACING} m coarse lattice`);
    const perCell = g.cellSize / r.heightSpacing;
    if (!Number.isInteger(perCell)) issue(['heightSpacing'], `cellSize ${g.cellSize} / heightSpacing ${r.heightSpacing} must be an integer`);

    for (const key of TEXEL_KEYS) {
      const t = r[key];
      if (t % 16 !== 0) issue([key], `${key} ${t} must be a multiple of 16`);
      const side = t + 2 * r.gutter;
      if (side > MAX_MAP_SIDE) issue([key], `${key} ${t} with gutter ${r.gutter} makes a ${side} map, above ${MAX_MAP_SIDE}`);
      if (side % 4 !== 0) issue(['gutter'], `gutter ${r.gutter}: ${key} ${t} + 2 * gutter = ${side} is not a multiple of 4`);
      const lt = lightTexelsFor(t);
      const lg = lightGutterFor(t, r.gutter);
      if (!Number.isInteger(lg)) {
        issue(['gutter'], `gutter ${r.gutter}: the light map of ${key} ${t} (${lt}) would need gutter ${lg}, not an integer`);
      } else if ((lt + 2 * lg) % 4 !== 0) {
        issue(['gutter'], `gutter ${r.gutter}: the light map of ${key} ${t} is ${lt} + 2 * ${lg} = ${lt + 2 * lg}, not a multiple of 4`);
      }
    }
    if (r.assetTexelsMax > MAX_MAP_SIDE) issue(['assetTexelsMax'], `assetTexelsMax ${r.assetTexelsMax} is above ${MAX_MAP_SIDE}`);

    const minX = g.originX;
    const minZ = g.originZ;
    const maxX = g.originX + g.cellsX * g.cellSize;
    const maxZ = g.originZ + g.cellsZ * g.cellSize;
    const inside = ([x, z]: [number, number], pad = 0): boolean => x - pad >= minX && x + pad <= maxX && z - pad >= minZ && z + pad <= maxZ;
    if (!inside(r.town.centre, r.town.radius)) issue(['town'], `the town circle (centre ${r.town.centre.join(', ')}, radius ${r.town.radius}) is not inside the grid`);
    if (r.town.buildings[0] > r.town.buildings[1]) issue(['town', 'buildings'], `buildings ${r.town.buildings.join('..')} is inverted`);
    if (r.town.plan !== undefined && r.town.plan.squareSide >= 2 * r.town.radius) {
      issue(['town', 'plan', 'squareSide'], `the square (side ${r.town.plan.squareSide}) does not fit the town circle (radius ${r.town.radius})`);
    }
    if (r.figure !== undefined && r.town.plan === undefined) issue(['figure'], 'the figure stands in the street town: it needs town.plan');
    if (r.rocks !== undefined) {
      if (r.rocks.clusterRocks[0] > r.rocks.clusterRocks[1]) issue(['rocks', 'clusterRocks'], `clusterRocks ${r.rocks.clusterRocks.join('..')} is inverted`);
      if (r.rocks.burial[0] > r.rocks.burial[1]) issue(['rocks', 'burial'], `burial ${r.rocks.burial.join('..')} is inverted`);
    }
    if (!inside(r.bridge.a)) issue(['bridge', 'a'], `bridge point a ${r.bridge.a.join(', ')} is outside the grid`);
    if (!inside(r.bridge.b)) issue(['bridge', 'b'], `bridge point b ${r.bridge.b.join(', ')} is outside the grid`);
    if (r.bridge.a[0] === r.bridge.b[0] && r.bridge.a[1] === r.bridge.b[1]) issue(['bridge'], 'bridge points a and b coincide');
    if (r.routes.ruralMetres[0] > r.routes.ruralMetres[1]) issue(['routes', 'ruralMetres'], `ruralMetres ${r.routes.ruralMetres.join('..')} is inverted`);
  });

/** Whether the recipe cooks cell (x, z): it lies in one of the `cells` rectangles, or `cells` is absent. */
export function cellSelected(r: Pick<Recipe, 'cells'>, x: number, z: number): boolean {
  if (r.cells === undefined) return true;
  const rects = Array.isArray(r.cells) ? r.cells : [r.cells];
  return rects.some((c) => x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1);
}

/** Every cell the recipe cooks, each once, z then x. */
export function selectedCells(r: Pick<Recipe, 'cells' | 'grid'>): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let z = 0; z < r.grid.cellsZ; z++) for (let x = 0; x < r.grid.cellsX; x++) if (cellSelected(r, x, z)) out.push({ x, z });
  return out;
}

/** Parses a recipe without throwing. */
export function parseRecipe(input: unknown): ParseResult<Recipe> {
  return runParse<Recipe>(RecipeSchema, input);
}
