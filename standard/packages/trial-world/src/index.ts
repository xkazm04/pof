/**
 * `@pof-std/trial-world` - the generator of the 3D trial's world. Node only.
 *
 * The recipe (its private input), a deterministic random source, the pure world function that
 * defines the terrain, the river, the town, the roads and the ground materials, and the per-cell
 * heightfields sampled on the global lattice; the tiling ground sets from the showcase kits and the
 * terrain bake (base colour, world normal, occlusion/roughness, sun visibility), direct or on a pool
 * of worker threads; the kit adapters that turn the showcase games' buildings, rocks, bridge pieces and
 * furniture, with their in-game material logic, into plain renderer-neutral assets; and the planners:
 * the layout of the town, the rocks and the bridge site, one walkable interior, and the routes,
 * teleports and spawn; and the generator that joins them into a cooked world, shard by shard
 * (`generateWorld`, the `trial:world` command line, the packaged recipes in `recipes/`).
 */
export { MAX_MAP_SIDE, lightGutterFor, lightTexelsFor, parseRecipe, type Recipe } from './recipe.ts';
export { rng } from './rng.ts';
export { GROUND_MATERIALS, createWorldFn, type GroundMaterial, type RoadPolyline, type WorldFn } from './worldFn.ts';
export { cellHeightfield } from './terrain.ts';
export { DEFAULT_KITS_ROOT, loadGroundSets, syntheticGroundSets, type GroundSet } from './groundSets.ts';
export { SUN_DIRECTION, bakeRegion, type BakeJob, type Occluder, type TerrainMaps } from './bake.ts';
export { createBakePool, type BakePool } from './bakePool.ts';
export type { KitAsset, KitKind, KitMaterial } from './kits/kitTypes.ts';
export { loadStrategyTown } from './kits/strategyTown.ts';
export { loadVale } from './kits/vale.ts';
export { loadFallout } from './kits/fallout.ts';
export { KIT_MATERIAL_FAMILIES, NO_FAMILY, kitMaterialFamily } from './kits/families.ts';
export { planLayout, type Box, type Layout, type Site } from './layout.ts';
export { buildInterior, type Interior } from './interior.ts';
export { planRoutes } from './routes.ts';
export { RURAL_COVERAGE, routeCoverage } from './sweep.ts';
export { syntheticAssets } from './syntheticAssets.ts';
export { RSS_LIMIT_BYTES, generateWorld, type GenerateOptions, type GenerateResult } from './generate.ts';
export { runCli, type CliOut } from './main.ts';
