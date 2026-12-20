import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ROOT_TERRAIN_OFFSET, SHARD_TERRAIN_OFFSET } from '../src/cookShard.ts';
import { cellSelected, lightGutterFor, lightTexelsFor, MAX_SHARDS, parseRecipe, selectedCells, type Recipe } from '../src/recipe.ts';
import { KM, MINI } from './testRecipes.ts';

/** A deep copy of `base` with `patch` applied by the caller. */
function variant(base: Recipe, patch: (r: Record<string, any>) => void): unknown {
  const copy = structuredClone(base) as unknown as Record<string, any>;
  patch(copy);
  return copy;
}

function refusal(input: unknown): string {
  const r = parseRecipe(input);
  expect(r.ok).toBe(false);
  return r.ok ? '' : r.issues.map((i) => `${i.path}: ${i.message}`).join('\n');
}

describe('light-map helpers', () => {
  it('quarter the side with a floor of 16 and scale the gutter in proportion', () => {
    expect(lightTexelsFor(1024)).toBe(256);
    expect(lightTexelsFor(16)).toBe(16);
    expect(lightTexelsFor(32)).toBe(16);
    expect(lightGutterFor(1024, 8)).toBe(2);
    expect(lightGutterFor(16, 8)).toBe(8);
  });
});

describe('parseRecipe', () => {
  it('accepts the 1 km and the miniature recipes', () => {
    expect(parseRecipe(KM)).toEqual({ ok: true, value: KM });
    expect(parseRecipe(MINI)).toEqual({ ok: true, value: MINI });
    const withCells = variant(KM, (r) => { r.cells = { x0: 14, z0: 14, x1: 17, z1: 17 }; });
    expect(parseRecipe(withCells).ok).toBe(true);
  });

  it('refuses unknown keys and wrong types', () => {
    expect(refusal(variant(KM, (r) => { r.extra = 1; }))).toMatch(/extra/);
    expect(refusal(variant(KM, (r) => { r.supercompression = 'lz4'; }))).toMatch(/supercompression/);
    expect(refusal(variant(KM, (r) => { r.id = 'Not A Slug'; }))).toMatch(/^id:/m);
    expect(refusal(variant(KM, (r) => { r.seed = -1; }))).toMatch(/^seed:/m);
    expect(refusal(null)).not.toBe('');
  });

  it('refuses a building range outside 1..63 (building 64 would take the abutments\' ids)', () => {
    expect(refusal(variant(KM, (r) => { r.town.buildings = [0, 30]; }))).toMatch(/^town\.buildings/m);
    expect(refusal(variant(KM, (r) => { r.town.buildings = [20, 64]; }))).toMatch(/^town\.buildings/m);
    expect(parseRecipe(variant(KM, (r) => { r.town.buildings = [1, 63]; })).ok).toBe(true);
  });

  it('accepts the committed revision 2 recipes, with the street town and the rock clusters, and r1 without them', () => {
    const file = (name: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(`../recipes/${name}.json`, import.meta.url)), 'utf8'));
    const r1 = parseRecipe(file('trial-1km'));
    const r2 = parseRecipe(file('trial-1km-r2'));
    const pilot = parseRecipe(file('pilot-r2'));
    if (!r1.ok || !r2.ok || !pilot.ok) throw new Error('a committed recipe does not parse');
    expect(r1.value.town.plan).toBeUndefined();
    expect(r1.value.rocks).toBeUndefined();
    expect(r2.value.town.plan).toEqual({ squareSide: 28, streets: 4, streetWidth: 6, ringLane: true, setbackMax: 1.5, landmark: { asset: 'Stone_mill', scale: 1.5 }, enclosureMin: 0.6 });
    expect(r2.value.rocks).toEqual({ clusterSpacing: 12, clusterRocks: [3, 9], dominantScaleMax: 3, tiltMaxDegrees: 25, burial: [0.1, 0.25] });
    expect(r2.value.town.buildings).toEqual([40, 60]);
    expect(r1.value.water).toBeUndefined();
    expect(r2.value.water).toEqual({ cellStep: 0.5, fallbackStep: 8, bankReach: 1, tileMetres: 8 });
    // The pilot is the same world restricted to a rectangle of cells: every other key equals r2's, so its blobs
    // are the full cook's and the cook cache reuses them.
    const { id: _a, cells, ...pilotRest } = pilot.value;
    const { id: _b, ...r2Rest } = r2.value;
    expect(pilotRest).toEqual(r2Rest);
    expect(cells).toBeDefined();
    // r2 is r1 plus the three blocks and the building range: same grid, seed and texel sizes.
    expect(r2.value.figure).toEqual({ costume: 'miller-linen', doorwayCostume: 'miller-indigo' });
    const { id: _c, town: t1, ...r1Rest } = r1.value;
    const { id: _d, town: t2, rocks: _r, water: _w, figure: _f, ...r2Same } = r2.value;
    expect(r2Same).toEqual(r1Rest);
    expect({ centre: t2.centre, radius: t2.radius }).toEqual({ centre: t1.centre, radius: t1.radius });
  });

  it('refuses a square that does not fit the town, and inverted rock ranges', () => {
    const plan = { squareSide: 28, streets: 4, streetWidth: 6, ringLane: true, setbackMax: 1.5, landmark: { asset: 'Stone_mill', scale: 1.5 }, enclosureMin: 0.6 };
    const rocks = { clusterSpacing: 18, clusterRocks: [3, 9] as [number, number], dominantScaleMax: 3, tiltMaxDegrees: 25, burial: [0.1, 0.25] as [number, number] };
    expect(parseRecipe(variant(KM, (r) => { r.town.plan = plan; r.rocks = rocks; })).ok).toBe(true);
    expect(refusal(variant(KM, (r) => { r.town.plan = { ...plan, squareSide: 180 }; }))).toMatch(/^town\.plan\.squareSide/m);
    expect(refusal(variant(KM, (r) => { r.town.plan = { ...plan, streets: 1 }; }))).toMatch(/^town\.plan\.streets/m);
    expect(refusal(variant(KM, (r) => { r.town.plan = { ...plan, extra: 1 }; }))).toMatch(/extra/);
    expect(refusal(variant(KM, (r) => { r.rocks = { ...rocks, clusterRocks: [9, 3] }; }))).toMatch(/^rocks\.clusterRocks/m);
    expect(refusal(variant(KM, (r) => { r.rocks = { ...rocks, burial: [0.3, 0.1] }; }))).toMatch(/^rocks\.burial/m);
    expect(refusal(variant(KM, (r) => { r.rocks = { ...rocks, tiltMaxDegrees: 90 }; }))).toMatch(/^rocks\.tiltMaxDegrees/m);
  });

  it('refuses a non-square grid', () => {
    expect(refusal(variant(KM, (r) => { r.grid.cellsZ = 16; }))).toMatch(/square/);
  });

  it('refuses a grid whose height range is empty or whose shards do not divide it', () => {
    expect(refusal(variant(KM, (r) => { r.grid.heightMax = -64; }))).toMatch(/heightMax/);
    expect(refusal(variant(KM, (r) => { r.grid.shardCells = 5; }))).toMatch(/shardCells/);
  });

  it('refuses a cells block outside the grid or inverted', () => {
    expect(refusal(variant(KM, (r) => { r.cells = { x0: 30, z0: 0, x1: 32, z1: 3 }; }))).toMatch(/cells/);
    expect(refusal(variant(KM, (r) => { r.cells = { x0: 5, z0: 0, x1: 4, z1: 3 }; }))).toMatch(/cells/);
    expect(refusal(variant(KM, (r) => { r.cells = { x0: 0, z0: 3, x1: 4, z1: 2 }; }))).toMatch(/cells/);
  });

  it('accepts cells as one rectangle or a list of rectangles, and selects a cell in any of them', () => {
    const list = variant(KM, (r) => { r.cells = [{ x0: 1, z0: 1, x1: 2, z1: 2 }, { x0: 2, z0: 2, x1: 3, z1: 4 }]; });
    const p = parseRecipe(list);
    if (!p.ok) throw new Error(JSON.stringify(p.issues));
    expect(cellSelected(p.value, 1, 1)).toBe(true);
    expect(cellSelected(p.value, 3, 4)).toBe(true);
    expect(cellSelected(p.value, 3, 1)).toBe(false);
    expect(cellSelected(p.value, 0, 0)).toBe(false);
    // The overlap (2, 2) counts once: 4 + 6 - 1.
    expect(selectedCells(p.value)).toHaveLength(9);
    expect(selectedCells(KM)).toHaveLength(32 * 32);
    expect(cellSelected(KM, 31, 31)).toBe(true);
    const one = variant(KM, (r) => { r.cells = { x0: 14, z0: 14, x1: 17, z1: 17 }; }) as Recipe;
    expect(selectedCells(one)).toHaveLength(16);
    expect(refusal(variant(KM, (r) => { r.cells = []; }))).toMatch(/^cells/m);
    expect(refusal(variant(KM, (r) => { r.cells = [{ x0: 1, z0: 1, x1: 2, z1: 2 }, { x0: 5, z0: 0, x1: 4, z1: 3 }]; }))).toMatch(/^cells\.1/m);
    expect(refusal(variant(KM, (r) => { r.cells = [{ x0: 30, z0: 0, x1: 32, z1: 3 }]; }))).toMatch(/^cells\.0/m);
  });

  it('accepts a water block and refuses one whose tile does not divide the cell and the origin', () => {
    const water = { cellStep: 1.5, fallbackStep: 8, bankReach: 1, tileMetres: 8 };
    expect(parseRecipe(variant(KM, (r) => { r.water = water; })).ok).toBe(true);
    expect(refusal(variant(KM, (r) => { r.water = { ...water, tileMetres: 7 }; }))).toMatch(/^water\.tileMetres/m);
    expect(refusal(variant(KM, (r) => { r.water = { ...water, cellStep: 0 }; }))).toMatch(/^water\.cellStep/m);
    expect(refusal(variant(KM, (r) => { r.water = { ...water, extra: 1 }; }))).toMatch(/extra/);
  });

  it('refuses a grid origin or a shard size off the 2 m coarse lattice', () => {
    expect(refusal(variant(KM, (r) => { r.grid.originX = -511; }))).toMatch(/^grid\.originX: .*2 m/m);
    expect(refusal(variant(KM, (r) => { r.grid.originZ = -512.5; }))).toMatch(/^grid\.originZ: .*2 m/m);
    // 33 m cells (66 samples apart at 0.5 m) make 33 m shards at shardCells 1, 99 m at 3.
    expect(refusal(variant(KM, (r) => { r.grid.cellSize = 33; r.grid.shardCells = 1; }))).toMatch(/^grid\.shardCells: .*shard size 33 m.*2 m/m);
    expect(parseRecipe(variant(KM, (r) => { r.grid.cellSize = 33; r.grid.shardCells = 2; })).ok).toBe(true);
    expect(parseRecipe(variant(KM, (r) => { r.grid.originX = -510; })).ok).toBe(true);
  });

  it('refuses a grid of more than 8,191 shards (the reserved shard terrain entity range)', () => {
    const grid = (cells: number) => variant(KM, (r) => { r.grid.cellsX = cells; r.grid.cellsZ = cells; r.grid.shardCells = 1; });
    expect(MAX_SHARDS).toBe(ROOT_TERRAIN_OFFSET - SHARD_TERRAIN_OFFSET);
    expect(parseRecipe(grid(90)).ok).toBe(true); // 8,100 shards
    expect(refusal(grid(91))).toMatch(/^grid\.shardCells: .*8281 shards.*8191/m);
  });

  it('refuses a height spacing that does not divide the cell', () => {
    expect(refusal(variant(KM, (r) => { r.heightSpacing = 0.3; }))).toMatch(/heightSpacing/);
  });

  it('refuses texel counts that are not multiples of 16', () => {
    for (const key of ['detailTexels', 'coarseTexels', 'shardTexels', 'rootTexels']) {
      expect(refusal(variant(KM, (r) => { r[key] = 1000; }))).toMatch(new RegExp(key));
    }
  });

  it('refuses a gutter that breaks the four-texel alignment of a map or its light map', () => {
    // 1024 + 2 * 1 is not a multiple of 4.
    expect(refusal(variant(KM, (r) => { r.gutter = 1; }))).toMatch(/gutter/);
    // gutter 4: 1024 -> light 256 with gutter 1, and 256 + 2 is not a multiple of 4.
    expect(refusal(variant(KM, (r) => { r.gutter = 4; }))).toMatch(/gutter/);
    // gutter 6: 1024 -> light gutter 1.5, not an integer.
    expect(refusal(variant(KM, (r) => { r.gutter = 6; }))).toMatch(/gutter/);
  });

  it('refuses a map side above 8192', () => {
    expect(refusal(variant(KM, (r) => { r.detailTexels = 8192; }))).toMatch(/8192/);
    expect(refusal(variant(KM, (r) => { r.assetTexelsMax = 8193; }))).toMatch(/assetTexelsMax/);
  });

  it('refuses a town or a bridge outside the grid', () => {
    expect(refusal(variant(KM, (r) => { r.town.centre = [-450, 0]; }))).toMatch(/town/);
    expect(refusal(variant(KM, (r) => { r.town.radius = 600; }))).toMatch(/town/);
    expect(refusal(variant(KM, (r) => { r.bridge.a = [600, 0]; }))).toMatch(/bridge/);
    expect(refusal(variant(KM, (r) => { r.bridge.b = [0, -513]; }))).toMatch(/bridge/);
    expect(refusal(variant(KM, (r) => { r.bridge.b = r.bridge.a; }))).toMatch(/bridge/);
  });

  it('refuses inverted building and route-length ranges', () => {
    expect(refusal(variant(KM, (r) => { r.town.buildings = [30, 20]; }))).toMatch(/buildings/);
    expect(refusal(variant(KM, (r) => { r.routes.ruralMetres = [8000, 6000]; }))).toMatch(/ruralMetres/);
  });
});
