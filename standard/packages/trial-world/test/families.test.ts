/**
 * The cook's material families (phase 3, Task 2, ruling 4): one table from the kits' own material (slot) names to a
 * family, and an explicit list of the names that have none, each with its reason. Every material the kits, the interior,
 * the synthetic stand-ins and the committed miniature world produce is covered by one or the other.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MATERIAL_FAMILIES, parseCatalog, parseCatalogShard, type MaterialEntry } from '@pof-std/contracts';
import { createGateLog } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import { DEFAULT_KITS_ROOT } from '../src/groundSets.ts';
import { KIT_MATERIAL_FAMILIES, NO_FAMILY, buildInterior, kitMaterialFamily, loadFallout, loadStrategyTown, loadVale, planLayout, createWorldFn, type KitAsset } from '../src/index.ts';
import { syntheticAssets } from '../src/syntheticAssets.ts';
import { MINI } from './testRecipes.ts';

const KITS = process.env.POOF_KITS_ROOT ?? DEFAULT_KITS_ROOT;
const KITS_PRESENT = existsSync(KITS);
const FIXTURE = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));

const slotsOf = (assets: { materials: Record<string, unknown> }[]): string[] => [...new Set(assets.flatMap((a) => Object.keys(a.materials)))].sort();

describe('the family table', () => {
  it('names only families of the contract, never a name twice, and a reason for every name without one', () => {
    for (const [slot, family] of Object.entries(KIT_MATERIAL_FAMILIES)) expect(MATERIAL_FAMILIES, slot).toContain(family);
    for (const slot of Object.keys(NO_FAMILY)) expect(slot in KIT_MATERIAL_FAMILIES, slot).toBe(false);
    for (const [slot, reason] of Object.entries(NO_FAMILY)) expect(reason.length, slot).toBeGreaterThan(20);
  });

  it('kitMaterialFamily answers the family, an empty answer for a listed name without one, and undefined for an unknown name', () => {
    expect(kitMaterialFamily('granite')).toEqual({ family: 'stone' });
    expect(kitMaterialFamily('body')).toEqual({});
    expect(kitMaterialFamily('unheard-of')).toBeUndefined();
  });

  it('covers the synthetic stand-ins and the interior room shell', () => {
    const recipe = MINI;
    const assets = syntheticAssets();
    const layout = planLayout(recipe, createWorldFn(recipe), assets);
    const room = buildInterior(recipe, layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!, assets);
    for (const slot of [...slotsOf(assets), ...Object.keys(room.materials)]) expect(kitMaterialFamily(slot), slot).toBeDefined();
  });
});

describe.skipIf(!KITS_PRESENT)(`the family table on the showcase kits${KITS_PRESENT ? '' : ` (skipped: the kits root ${KITS} is absent)`}`, () => {
  it('every slot of every kit asset has a family or a listed reason', async () => {
    const log = createGateLog();
    const assets: KitAsset[] = [...(await loadStrategyTown(KITS, log)), ...(await loadVale(KITS, log)), ...(await loadFallout(KITS, log))];
    const slots = slotsOf(assets);
    expect(slots.length).toBeGreaterThan(5);
    for (const slot of slots) expect(kitMaterialFamily(slot), slot).toBeDefined();
  }, 120_000);
});

describe('the committed miniature world', () => {
  const json = (rel: string): unknown => JSON.parse(readFileSync(join(FIXTURE, rel), 'utf8'));
  const ok = <T,>(r: { ok: true; value: T } | { ok: false; issues: unknown }): T => {
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    return r.value;
  };

  it('is revision 2, and every material it holds has a family (it is cooked from the real kits, which all have one)', () => {
    const catalog = ok(parseCatalog(json('catalog.json')));
    const shards = catalog.shards.map((s) => ok(parseCatalogShard(json(s.path))));
    expect(catalog.format).toBe('pof.catalog/2');
    const materials: MaterialEntry[] = [...catalog.materials, ...shards.flatMap((s) => s.materials)];
    expect(materials.length).toBeGreaterThan(5);
    for (const [i, m] of materials.entries()) expect(m.family, `material ${i}`).toBeDefined();
    const terrain = [catalog.materials[catalog.root.terrain!.material]];
    for (const s of shards) {
      for (const l of [s.coarse, ...s.cells.flatMap((c) => [c.coarse, c.detail])]) if (l.terrain) terrain.push(s.materials[l.terrain.material]);
    }
    expect(terrain.length).toBeGreaterThan(1);
    for (const m of terrain) expect(m.family).toBe('ground');
  });
});
