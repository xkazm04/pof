import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalJson, meshCodeDigest, sourceDigest, type MeshRecipe } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import { BAKE_CODE_FILES, BAKE_VERSION, bakeCacheKey, bakeCodeDigest, terrainBakeJob } from '../src/cookTerrain.ts';
import { defaultRelief } from '../src/relief.ts';
import { meshCacheKey } from '../src/cookAssets.ts';
import { MINI } from './testRecipes.ts';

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

  it('carries the painted relief in a revision 2 job only (a recipe with rocks), so the key tells the two apart; version 3', () => {
    const region = { minX: 0, minZ: 0, size: 32, texels: 64 };
    const r2 = { ...recipe, rocks: { clusterSpacing: 18, clusterRocks: [3, 9] as [number, number], dominantScaleMax: 3, tiltMaxDegrees: 25, burial: [0.1, 0.25] as [number, number] } };
    expect(terrainBakeJob(recipe, region, []).relief).toBeUndefined();
    expect(terrainBakeJob(r2, region, []).relief).toEqual(defaultRelief(recipe.seed));
    const key = (r: typeof recipe) => canonicalJson(bakeCacheKey(r, 'g'.repeat(64), terrainBakeJob(r, region, []), 't'.repeat(64)));
    expect(key(r2)).not.toBe(key(recipe));
    expect(BAKE_VERSION).toBe(3);
  });

  it('carries the light occluders in a job of a recipe with water: the far set in a cell or shard region, none in the root', () => {
    const region = { minX: 0, minZ: 0, size: 32, texels: 64 };
    const far = [{ min: [1, 0, 1] as [number, number, number], max: [2, 3, 2] as [number, number, number] }];
    const all = [...far, { min: [5, 0, 5] as [number, number, number], max: [6, 1.5, 6] as [number, number, number] }];
    const wet = { ...recipe, water: { cellStep: 1.5, fallbackStep: 8, bankReach: 1, tileMetres: 8 } };
    expect('lightOccluders' in terrainBakeJob(recipe, region, all, far)).toBe(false);
    expect(terrainBakeJob(wet, region, all, far).lightOccluders).toEqual(far);
    expect(terrainBakeJob(wet, region, all, far).occluders).toEqual(all);
    expect(terrainBakeJob(wet, { ...region, root: true }, all, far).lightOccluders).toEqual([]);
    const key = (r: typeof recipe) => canonicalJson(bakeCacheKey(r, 'g'.repeat(64), terrainBakeJob(r, region, all, far), 't'.repeat(64)));
    expect(key(wet)).not.toBe(key(recipe));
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
});
