/**
 * A recipe with `water` cooked (phase 3, Task 5): on the synthetic miniature world with a water block, every cell the
 * river crosses places its surface in its detail and coarse layers under its own entity, the root places the fallback,
 * the water material is kind `water` with a base colour and a normal texture and no ORM, placed sites carry their
 * light samples, the verifier passes and a second run bakes nothing and gives the same catalog. The same recipe
 * without the block gives no water and no light sample.
 */
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCatalog, type CatalogShard } from '@pof-std/contracts';
import { loadTranscoder, openBlobStore, verifyWorld, writeFakeKtxTool, type KtxTool } from '@pof-std/engine-cook';
import { cellEntityId, reservedEntityBase } from '@pof-std/engine-world';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateWorld, type GenerateResult } from '../src/generate.ts';
import { rockGround } from '../src/grounding.ts';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import { WATER_FALLBACK_OFFSET, WATER_LOCAL, waterCellMesh } from '../src/water.ts';
import { createWorldFn } from '../src/worldFn.ts';

const MINUTE = 60_000;
const mini = ((): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL('../recipes/mini.json', import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error('mini does not parse');
  return { ...r.value, jobs: 8 };
})();
const wet: Recipe = { ...mini, water: { cellStep: 1.5, fallbackStep: 4, bankReach: 1, tileMetres: 8 } };
const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

describe('generateWorld with a water block (synthetic miniature world)', () => {
  let tmp: string;
  let tool: KtxTool;
  let out: string;
  let first: GenerateResult;

  beforeAll(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'pof-water-'));
    tool = await writeFakeKtxTool(join(tmp, 'ktx'));
    out = join(tmp, 'w');
    first = await generateWorld({ recipe: wet, out, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool });
  }, 2 * MINUTE);
  afterAll(async () => {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('cooks a world the verifier passes', async () => {
    expect(first.gates.filter((f) => f.state === 'refuse')).toEqual([]);
    const report = await verifyWorld({ root: out, transcodeSample: 2, views: false });
    expect(report.problems).toEqual([]);
    expect(report.ok).toBe(true);
  }, MINUTE);

  it('places each water cell\'s surface in its detail and coarse layers, and the fallback in the root', () => {
    const g = wet.grid;
    const fn = createWorldFn(wet);
    const ground = rockGround(fn, wet);
    const catalog = parseCatalog(json(join(out, 'catalog.json')));
    if (!catalog.ok) throw new Error(JSON.stringify(catalog.issues));
    const c = catalog.value;
    expect(c.root.placements.map((p) => p.entity)).toEqual([reservedEntityBase(g) + WATER_FALLBACK_OFFSET]);
    const fb = c.root.placements[0];
    expect(fb.t[1]).toBeCloseTo(fn.waterline - 0.03, 9);
    const m = c.materials[fb.materials[0]];
    expect(m).toMatchObject({ kind: 'water', alpha: 'opaque', normalSpace: 'tangent' });
    expect('family' in m || 'orm' in m).toBe(false);
    expect(c.resources[m.baseColor!]).toMatchObject({ role: 'baseColor' });
    expect(c.resources[m.normal!]).toMatchObject({ role: 'normal' });
    expect(c.resources[fb.mesh]).toMatchObject({ kind: 'mesh', attributes: ['normal', 'tangent', 'uv0', 'color0'] });
    const shard = json(join(out, 'shards', '0_0.json')) as CatalogShard;
    let water = 0;
    for (const cell of shard.cells) {
      const expected = waterCellMesh(wet, fn, ground, cell.x, cell.z) !== undefined;
      const id = cellEntityId(g, cell.x, cell.z, WATER_LOCAL);
      for (const layer of [cell.detail, cell.coarse]) {
        const p = layer.placements.filter((q) => q.entity === id);
        expect(p.length, `${cell.x},${cell.z}`).toBe(expected ? 1 : 0);
        if (expected) {
          expect(p[0].lod).toBe(0);
          expect(shard.materials[p[0].materials[0]].kind).toBe('water');
        }
      }
      if (expected) water++;
    }
    expect(water).toBeGreaterThan(0);
  });

  it('writes light samples on the placed sites', () => {
    const shard = json(join(out, 'shards', '0_0.json')) as CatalogShard;
    const lights = shard.cells.flatMap((c) => c.detail.placements).filter((p) => p.light !== undefined);
    expect(lights.length).toBeGreaterThan(0);
    for (const p of lights) expect(p.light!.sun < 255 || p.light!.sky < 255).toBe(true);
  });

  it('bakes the far set into g: a building cell\'s cooked light map has texels with g below r', async () => {
    const base = reservedEntityBase(wet.grid);
    const shard = json(join(out, 'shards', '0_0.json')) as CatalogShard;
    const town = shard.cells.filter((c) => c.detail.placements.some((p) => p.entity >= base && p.entity < base + 4096));
    expect(town.length).toBeGreaterThan(0);
    const t = await loadTranscoder();
    const store = openBlobStore(out);
    let below = 0;
    for (const c of town) {
      const light = shard.resources[shard.materials[c.detail.terrain!.material].light!];
      const r = t.transcode(await store.get(light.sha256), 0, 'rgba32');
      if (!r.ok) throw new Error(r.detail);
      for (let i = 0; i < r.data.length; i += 4) if (r.data[i + 1] + 8 < r.data[i]) below++;
    }
    expect(below).toBeGreaterThan(0);
  }, MINUTE);

  it('a second run bakes nothing and gives the same catalog', async () => {
    const again = await generateWorld({ recipe: wet, out, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool });
    expect(again.bakes.baked).toBe(0);
    expect(again.catalogSha256).toBe(first.catalogSha256);
  }, MINUTE);

  it('without the block gives no water and no light sample', async () => {
    const dry = join(tmp, 'd');
    const r = await generateWorld({ recipe: mini, out: dry, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool });
    expect(r.gates.filter((f) => f.state === 'refuse')).toEqual([]);
    const c = json(join(dry, 'catalog.json')) as { root: { placements: unknown[] }; materials: { kind: string }[] };
    expect(c.root.placements).toEqual([]);
    const shard = json(join(dry, 'shards', '0_0.json')) as CatalogShard;
    for (const m of shard.materials) expect(m.kind).toBe('standard');
    for (const cell of shard.cells) for (const p of [...cell.detail.placements, ...cell.coarse.placements]) expect('light' in p).toBe(false);
  }, 2 * MINUTE);
});
