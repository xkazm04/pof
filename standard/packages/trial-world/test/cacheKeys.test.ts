import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalJson, ktxArgs, meshCodeDigest, sourceDigest, type MeshRecipe } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import { BAKE_CODE_FILES, BAKE_VERSION, bakeCacheKey, bakeCodeDigest, createTerrainCooker, terrainBakeJob, type TerrainCookerOptions } from '../src/cookTerrain.ts';
import { defaultRelief } from '../src/relief.ts';
import { meshCacheKey } from '../src/cookAssets.ts';
import { MINI } from './testRecipes.ts';

/** The version in the package.json of the installed package `name`, reached through a file it exports. */
function installedVersion(name: string, entry: string): string {
  for (let dir = dirname(createRequire(import.meta.url).resolve(entry)); dir !== dirname(dir); dir = dirname(dir)) {
    const file = resolve(dir, 'package.json');
    const pkg = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { name?: string; version?: string }) : {};
    if (pkg.name === name && pkg.version) return pkg.version;
  }
  throw new Error(`${name} is not installed`);
}

/** Relative imports that bring code (not `import type`) into `file`, followed transitively. */
function codeClosure(file: string): string[] {
  const seen = new Set<string>();
  const stack = [file];
  while (stack.length > 0) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    for (const m of readFileSync(f, 'utf8').matchAll(/^(?:import|export)\s+(?!type\b)[^'"]*?['"](\.[^'"]+)['"]/gm)) stack.push(resolve(dirname(f), m[1]));
  }
  return [...seen];
}

describe('the bake cache key', () => {
  const recipe = MINI;
  const job = { minX: 0, minZ: 0, size: 64, texels: 256, gutter: 4, occluders: [], lightTexels: 64 };

  it('hashes every file the bake worker runs: the bake, the world function (with the street town it reads), the ground sets, the occluder index, the relief, the rng', () => {
    const names = BAKE_CODE_FILES.map((u) => fileURLToPath(u)).sort();
    const closure = codeClosure(fileURLToPath(new URL('../src/bakeWorkerMain.ts', import.meta.url))).sort();
    expect(names).toEqual(closure);
    expect(names.map((f) => f.split(/[\\/]/).pop())).toEqual(['bake.ts', 'bakeWorkerMain.ts', 'groundSets.ts', 'occluderIndex.ts', 'relief.ts', 'rng.ts', 'softSun.ts', 'streets.ts', 'townGrid.ts', 'worldFn.ts']);
    expect(bakeCodeDigest()).toBe(sourceDigest(BAKE_CODE_FILES));
  });

  it('carries the painted relief in a revision 2 job only (a recipe with rocks), so the key tells the two apart; version 4', () => {
    const region = { minX: 0, minZ: 0, size: 32, texels: 64 };
    const r2 = { ...recipe, rocks: { clusterSpacing: 18, clusterRocks: [3, 9] as [number, number], dominantScaleMax: 3, tiltMaxDegrees: 25, burial: [0.1, 0.25] as [number, number] } };
    expect(terrainBakeJob(recipe, region, []).relief).toBeUndefined();
    expect(terrainBakeJob(r2, region, []).relief).toEqual(defaultRelief(recipe.seed));
    const key = (r: typeof recipe) => canonicalJson(bakeCacheKey(r, 'g'.repeat(64), terrainBakeJob(r, region, []), 't'.repeat(64)));
    expect(key(r2)).not.toBe(key(recipe));
    expect(BAKE_VERSION).toBe(4);
  });

  it('carries the turned far occluders in a job of a recipe with water: g reads them in a cell or shard region, none in the root; the sky reads them everywhere', () => {
    const region = { minX: 0, minZ: 0, size: 32, texels: 64 };
    const far = [{ cx: 1.5, cz: 1.5, hx: 0.5, hz: 0.5, yaw: 0.3, bottom: 0, top: 3 }];
    const rest = [{ min: [5, 0, 5] as [number, number, number], max: [6, 1.5, 6] as [number, number, number] }];
    const wet = { ...recipe, water: { cellStep: 1.5, fallbackStep: 8, bankReach: 1, tileMetres: 8 } };
    expect('lightOccluders' in terrainBakeJob(recipe, region, rest, far)).toBe(false);
    expect('skyOccluders' in terrainBakeJob(recipe, region, rest, far)).toBe(false);
    expect(terrainBakeJob(wet, region, rest, far).lightOccluders).toEqual(far);
    expect(terrainBakeJob(wet, region, rest, far).skyOccluders).toEqual(far);
    expect(terrainBakeJob(wet, region, rest, far).occluders).toEqual(rest);
    expect(terrainBakeJob(wet, { ...region, root: true }, rest, far).lightOccluders).toEqual([]);
    expect(terrainBakeJob(wet, { ...region, root: true }, rest, far).skyOccluders).toEqual(far);
    const key = (r: typeof recipe) => canonicalJson(bakeCacheKey(r, 'g'.repeat(64), terrainBakeJob(r, region, rest, far), 't'.repeat(64)));
    expect(key(wet)).not.toBe(key(recipe));
  });

  it('refuses a terrain cooker for a recipe with water that is given no far occluders (g would silently equal r)', () => {
    const wet = { ...recipe, water: { cellStep: 1.5, fallbackStep: 8, bankReach: 1, tileMetres: 8 } };
    const o = { store: {}, cache: {}, textures: {}, tool: { sha256: 't' }, source: { synthetic: true }, groundKey: 'g', occluders: [] } as unknown as Omit<TerrainCookerOptions, 'recipe'>;
    expect(() => createTerrainCooker({ ...o, recipe: wet })).toThrow(/far occluders/);
    expect(() => createTerrainCooker({ ...o, recipe })).not.toThrow();
  });

  it('changes with the encoder\'s arguments: the entry holds the maps already encoded', () => {
    const key = (args?: typeof ktxArgs) => canonicalJson(bakeCacheKey(recipe, 'g'.repeat(64), job, 't'.repeat(64), undefined, args));
    expect(key()).toBe(key(ktxArgs));
    expect(key((...a) => ktxArgs(...a).map((x) => (x === '2' ? '3' : x)))).not.toBe(key());
  });

  it('changes when the code digest changes, and only then for the same inputs', () => {
    const key = (code?: string) => canonicalJson(bakeCacheKey(recipe, 'g'.repeat(64), job, 't'.repeat(64), code));
    expect(key()).toBe(key(bakeCodeDigest()));
    expect(key('0'.repeat(64))).not.toBe(key());
    expect(key('0'.repeat(64))).toBe(key('0'.repeat(64)));
  });
});

describe('the mesh cache key', () => {
  const recipe: MeshRecipe = { lodErrorsMetres: [0, 0.05, 0.25], maxEdgeMetres: 64, wantTangents: true, keepColor: false };

  it('holds the mesh code digest and changes when it changes', () => {
    const key = (code?: string) => canonicalJson(meshCacheKey(recipe, 's'.repeat(64), code));
    expect(key()).toBe(key(meshCodeDigest()));
    expect(key('0'.repeat(64))).not.toBe(key());
  });

  it('holds the version of the mesh library that is installed', () => {
    // Found the way Node finds it: a worktree has no node_modules of its own and uses the main checkout's.
    const installed = installedVersion('meshoptimizer', 'meshoptimizer/encoder');
    const key = (library?: string) => canonicalJson(meshCacheKey(recipe, 's'.repeat(64), undefined, library));
    expect(key()).toContain(`"library":"${installed}"`);
    expect(key('0.0.1')).not.toBe(key());
  });
});
