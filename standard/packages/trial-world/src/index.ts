/**
 * `@pof-std/trial-world` - the generator of the 3D trial's world. Node only.
 *
 * The recipe (its private input), a deterministic random source, the pure world function that
 * defines the terrain, the river, the town, the roads and the ground materials, and the per-cell
 * heightfields sampled on the global lattice; the tiling ground sets from the showcase kits and the
 * terrain bake (base colour, world normal, occlusion/roughness, sun visibility, with water softened in two channels), direct or on a pool
 * of worker threads; the kit adapters that turn the showcase games' buildings, rocks, bridge pieces and
 * furniture, with their in-game material logic, into plain renderer-neutral assets; and the planners:
 * the layout of the town (with a town plan the street town of world revision 2: square, streets, ring lane,
 * lots that share frontage, the landmark, tints and props, its three properties and a top-down drawing), the
 * rocks and the bridge site, the river surface and the placements' light samples, one walkable interior, the routes, teleports and spawn, and the review set's
 * camera anchors; the mill worker (a figure of rigid segments built by code, its two poses, its paintable costume
 * template, the placeholder costume and the costume stage of the cook); and the generator that joins them into a cooked world, shard by shard
 * (`generateWorld`, the `trial:world` command line, the packaged recipes in `recipes/`).
 */
export { MAX_MAP_SIDE, cellSelected, lightGutterFor, lightTexelsFor, parseRecipe, selectedCells, type CellRect, type FigureRecipe, type Recipe, type WaterRecipe } from './recipe.ts';
export { rng } from './rng.ts';
export { GROUND_MATERIALS, PAVING_FEATHER, createWorldFn, roadHalfWidth, type GroundMaterial, type RiverFrame, type RoadPolyline, type WorldFn } from './worldFn.ts';
export { cellHeightfield } from './terrain.ts';
export { DEFAULT_KITS_ROOT, loadGroundSets, syntheticGroundSets, type GroundSet } from './groundSets.ts';
export { SUN_DIRECTION, bakeRegion, type BakeJob, type Occluder, type TerrainMaps } from './bake.ts';
export { SUN_CONE_DEGREES, SUN_PATTERN, SUN_RAYS, softLightMap } from './softSun.ts';
export { rayHitsTurnedBox, turnedBounds, turnedHorizon, type TurnedBox } from './occluderIndex.ts';
export { WATER_FALLBACK_DROP, WATER_FALLBACK_OFFSET, WATER_LOCAL, preparedWater, waterCellMesh, waterEntity, waterFallbackMesh, waterImages, waveNormalImage, type WaterMesh } from './water.ts';
export { lightSites, placementLight, samplePoints, skyAt } from './placementLight.ts';
export { createBakePool, type BakePool } from './bakePool.ts';
export type { KitAsset, KitKind, KitMaterial } from './kits/kitTypes.ts';
export { loadStrategyTown } from './kits/strategyTown.ts';
export { loadVale } from './kits/vale.ts';
export { loadFallout } from './kits/fallout.ts';
export { KIT_MATERIAL_FAMILIES, NO_FAMILY, kitMaterialFamily } from './kits/families.ts';
export { planLayout, type Box, type Layout, type Site } from './layout.ts';
export { CLUSTER_ROCKS_PER_CELL, ROCK_OVERLAP_MAX, clusterDensity, footprintOverlap, rockFamily, type RockFamily, placeRockClusters, planRockClusters, stonyWeight, type PlacedClusters, type PlannedRock, type RockCluster } from './rockClusters.ts';
export { BURIAL_MAX, GAP_MAX, groundRock, rockBox, rockGround, type GroundedRock, type RockGround, type RockSpot } from './grounding.ts';
export { defaultRelief, reliefProfile, reliefSample, type ReliefParams, type ReliefSample } from './relief.ts';
export { farOccluders, farSet, farTurnedOccluders } from './cookShard.ts';
export { buildInterior, type Interior } from './interior.ts';
export { ROUTE_SPEEDS, planRoutes } from './routes.ts';
export { CORNER_GAP, LANDMARK_SIDE, planTownGrid, type Street, type TownGrid } from './townGrid.ts';
export { MAX_PROPS, PROP_OFFSET, TINT_PALETTE, YARD_PROP_KIT, planTown, type Frontage, type TownLot, type TownPlan, type TownProp } from './townPlan.ts';
export { enclosure, frontage, sightline } from './townProperties.ts';
export { ANCHOR_RESOLVERS, anchorTeleports, resolveAnchors, worldTeleports, type AnchorSource, type AnchorWorld, type Pose } from './anchors.ts';
export { drawTownPlan, type TownDrawing } from './townDrawing.ts';
export { RURAL_COVERAGE, routeCoverage } from './sweep.ts';
export { syntheticAssets } from './syntheticAssets.ts';
export { SMOOTH_DEGREES, loft, type FlatIsland, type LoftBand, type LoftIsland, type LoftMesh, type LoftRing, type LoftSpec } from './loft.ts';
export { COSTUME_SIZE, COSTUME_SLOT, FIGURE_TRIANGLES_MAX, ISLAND_GAP, ISLAND_MARGIN, SEGMENTS, mannequin, mannequinSourceMesh, type Mannequin, type MannequinIsland, type MannequinSegment, type Segment } from './mannequin.ts';
export { POSES, SKELETON, posedSegments, quatMul, type Pose as FigurePose, type PoseName, type SegmentTransform } from './mannequinPoses.ts';
export { COSTUMES_DIR, MANNEQUIN_ASSET, MANNEQUIN_DIR, PLACEHOLDER_COLOURS, drawTurnaround, mannequinPaintAsset, placeholderCostume, writeCostume, type CostumeMeta } from './mannequinTemplate.ts';
export { DOOR_AHEAD, DOOR_ASIDE, FIGURE_OFFSET, FIGURE_STRIDE, MAX_FIGURES, SIGHT_CLEAR, SQUARE_OFFSET, figureAssetId, figureKitAssets, figureSites, planFigures, type Figure, type FigureId } from './figures.ts';
export { loadCostume, type LoadedCostume } from './costumes.ts';
export { FIGURE_LOD_ERRORS, RSS_LIMIT_BYTES, generateWorld, type GenerateOptions, type GenerateResult } from './generate.ts';
export { runCli, type CliOut } from './main.ts';
