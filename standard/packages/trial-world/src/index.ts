/**
 * `@pof-std/trial-world` - the generator of the 3D trial's world. Node only.
 *
 * The recipe (its private input), a deterministic random source, the pure world function that
 * defines the terrain, the river, the town, the roads and the ground materials, and the per-cell
 * heightfields sampled on the global lattice.
 */
export { MAX_MAP_SIDE, lightGutterFor, lightTexelsFor, parseRecipe, type Recipe } from './recipe.ts';
export { rng } from './rng.ts';
export { GROUND_MATERIALS, createWorldFn, type GroundMaterial, type RoadPolyline, type WorldFn } from './worldFn.ts';
export { cellHeightfield } from './terrain.ts';
