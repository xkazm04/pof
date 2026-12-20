/**
 * The control world's pins tied to the world that was actually cooked (phase 3, Task 5 ruling 10), only with
 * `POF_TRIAL_WORLD=1`: for the `trial-1km` recipe on the real kits, the regenerated layout (every site's entity,
 * asset, position, rotation and scale) and the routes, teleports and spawn equal what the cooked control world's
 * documents hold (`world.json` and the detail placements of every shard document). A cooked placement names a mesh,
 * not an asset, so the asset is checked as a one-to-one match: every site of one asset draws the same mesh blob, and
 * two assets never share one. `controlWorld.test.ts` pins hashes of the same values; this test says those values are
 * the cooked world's.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CatalogShard, World } from '@pof-std/contracts';
import { createGateLog } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import { loadKits } from '../src/generate.ts';
import { DEFAULT_KITS_ROOT } from '../src/groundSets.ts';
import { buildInterior } from '../src/interior.ts';
import { planLayout } from '../src/layout.ts';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import { planRoutes } from '../src/routes.ts';
import { createWorldFn } from '../src/worldFn.ts';

const ENABLED = process.env.POF_TRIAL_WORLD === '1';
const WORLD_DIR = join(process.env.POOF_TRIAL_WORLD_DIR || 'C:/Users/kazda/kiro/poof-trial-world', 'trial-1km');

describe('the trial-1km recipe regenerates the cooked control world', () => {
  it('has the cooked layout, routes, teleports and spawn', async (ctx) => {
    if (!ENABLED) ctx.skip('reads the cooked 1 km world: set POF_TRIAL_WORLD=1 to run it');
    const parsed = parseRecipe(JSON.parse(await readFile(fileURLToPath(new URL('../recipes/trial-1km.json', import.meta.url)), 'utf8')));
    if (!parsed.ok) throw new Error('trial-1km.json does not parse');
    const recipe: Recipe = parsed.value;
    const world = JSON.parse(await readFile(join(WORLD_DIR, 'world.json'), 'utf8')) as World;
    expect(world.id).toBe('trial-1km');

    const kit = await loadKits(DEFAULT_KITS_ROOT, createGateLog());
    const fn = createWorldFn(recipe);
    const layout = planLayout(recipe, fn, kit);
    const site = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!;
    const plan = planRoutes(recipe, fn, layout, buildInterior(recipe, site, kit));
    expect(plan.routes).toEqual(world.routes);
    expect(plan.teleports).toEqual(world.teleports);
    expect(plan.spawn).toEqual(world.spawn);

    // Every detail placement of every cell, by entity, with its mesh blob.
    const cooked = new Map<number, { mesh: string; t: number[]; r: number[]; s: number }>();
    const g = recipe.grid;
    for (let sz = 0; sz < g.cellsZ / g.shardCells; sz++) {
      for (let sx = 0; sx < g.cellsX / g.shardCells; sx++) {
        const shard = JSON.parse(await readFile(join(WORLD_DIR, 'shards', `${sx}_${sz}.json`), 'utf8')) as CatalogShard;
        for (const c of shard.cells) {
          for (const p of c.detail.placements) {
            expect(cooked.has(p.entity), `entity ${p.entity} placed twice`).toBe(false);
            cooked.set(p.entity, { mesh: shard.resources[p.mesh].sha256, t: p.t, r: p.r, s: p.s });
          }
        }
      }
    }
    expect(cooked.size).toBe(layout.sites.length);
    const meshOf = new Map<string, string>();
    const assetOf = new Map<string, string>();
    for (const s of layout.sites) {
      const c = cooked.get(s.entity);
      expect(c, `site ${s.entity} (${s.asset}) is not in the cooked world`).toBeDefined();
      expect({ entity: s.entity, t: c!.t, r: c!.r, s: c!.s }).toEqual({ entity: s.entity, t: s.t, r: s.r, s: s.s });
      expect(meshOf.get(s.asset) ?? c!.mesh, `asset ${s.asset} draws two meshes`).toBe(c!.mesh);
      expect(assetOf.get(c!.mesh) ?? s.asset, `mesh ${c!.mesh} is drawn for two assets`).toBe(s.asset);
      meshOf.set(s.asset, c!.mesh);
      assetOf.set(c!.mesh, s.asset);
    }
  }, 600_000);
});
