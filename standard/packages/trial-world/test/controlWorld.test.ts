/**
 * The control world's recipe keeps giving the control world (phase 3, Task 3, ruling 1): the street town of
 * world revision 2 exists only when `recipe.town.plan` is present, so for the r1 recipe the layout, the routes,
 * the road network and the ground are exactly what they were before the plan town was written. The hashes
 * below were computed on the code as it stood at commit f271235d3, before any change for the plan town.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildInterior } from '../src/interior.ts';
import { planLayout } from '../src/layout.ts';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import { planRoutes } from '../src/routes.ts';
import { createWorldFn, GROUND_MATERIALS } from '../src/worldFn.ts';
import { syntheticAssets } from './syntheticAssets.ts';

const r1 = ((): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL('../recipes/trial-1km.json', import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error('trial-1km.json does not parse');
  return r.value;
})();

const sha = (v: unknown): string => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');

/** height, weights and roadMask on a 2 m grid over the town and its surroundings and a 16 m grid over the whole world. */
function groundHash(recipe: Recipe): string {
  const fn = createWorldFn(recipe);
  const g = recipe.grid;
  const L = g.cellsX * g.cellSize;
  const out: number[] = [];
  const w = new Float32Array(GROUND_MATERIALS.length);
  const sample = (x: number, z: number): void => {
    out.push(fn.height(x, z), fn.roadMask(x, z), fn.townMask(x, z));
    fn.weights(x, z, w);
    out.push(...w);
  };
  for (let z = g.originZ + 3; z < g.originZ + L; z += 16) for (let x = g.originX + 5; x < g.originX + L; x += 16) sample(x, z);
  const [tx, tz] = recipe.town.centre;
  const R = recipe.town.radius + 20;
  for (let z = tz - R + 0.3; z < tz + R; z += 2) for (let x = tx - R + 0.7; x < tx + R; x += 2) sample(x, z);
  return sha(Buffer.from(new Float64Array(out).buffer).toString('base64'));
}

describe('the control recipe (trial-1km, no town plan) gives the control world', () => {
  const fn = createWorldFn(r1);
  const assets = syntheticAssets();
  const layout = planLayout(r1, fn, assets);

  it('the road network is unchanged', () => {
    expect(sha(fn.roads)).toBe('3880daa95be913b9d545898ca61a135c7c207603e83f9e778e2ab0dcc55e78d1');
  });

  it('the ground (height, roadMask, townMask, weights) is unchanged', () => {
    expect(groundHash(r1)).toBe('aade308e6ce909f696d84ac3ec6328fca1fc9e570bc361a4da62d6ea3c1c2080');
  });

  it("planLayout's sites, town and boxes are unchanged", () => {
    expect(sha({ sites: layout.sites, town: layout.town, bridge: layout.bridge, boxes: [...layout.boxes] })).toBe('1ea3ff473c6662cf983a51aebf326746e6b5c9ac674e1e187fef35f530005311');
  });

  it('the routes, teleports and spawn are unchanged', () => {
    const building = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf);
    if (building === undefined) throw new Error('no interior building');
    const interior = buildInterior(r1, building, assets);
    expect(sha(planRoutes(r1, fn, layout, interior))).toBe('17f13e800dc7ce6bf147147ccf0fe653218b7b0860a291bc20c5d4c979ca08f0');
  }, 60_000);
});
