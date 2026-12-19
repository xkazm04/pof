import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCatalog, parseCatalogShard, parseWorld, type CatalogShard } from '@pof-std/contracts';
import { verifyWorld, writeFakeKtxTool, type KtxTool } from '@pof-std/engine-cook';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GROUND_MATERIALS, createWorldFn, generateWorld, parseRecipe, planLayout, planRoutes, buildInterior, rng, runCli, type GenerateResult, type Recipe } from '../src/index.ts';
import { syntheticAssets } from '../src/syntheticAssets.ts';

const RECIPES = fileURLToPath(new URL('../recipes/', import.meta.url));
const recipeFile = (name: string): unknown => JSON.parse(readFileSync(join(RECIPES, `${name}.json`), 'utf8'));
const recipe = (name: string): Recipe => {
  const r = parseRecipe(recipeFile(name));
  if (!r.ok) throw new Error(`${name}: ${JSON.stringify(r.issues)}`);
  return r.value;
};
const MINUTE = 60_000;

const spawns = async (dir: string): Promise<number> => {
  try {
    return (await readFile(join(dir, 'spawns.log'), 'utf8')).split('\n').filter(Boolean).length;
  } catch {
    return 0;
  }
};
const shardFiles = async (root: string): Promise<Map<string, Buffer>> => {
  const out = new Map<string, Buffer>();
  for (const f of (await readdir(join(root, 'shards'))).sort()) out.set(f, await readFile(join(root, 'shards', f)));
  return out;
};
const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

describe('the packaged recipes', () => {
  it('mini and pilot parse', () => {
    for (const name of ['mini', 'pilot']) expect(parseRecipe(recipeFile(name)).ok, name).toBe(true);
    expect(recipe('mini').id).toBe('mini');
    expect(recipe('pilot').cells).toEqual({ x0: 11, z0: 21, x1: 14, z1: 24 });
  });

  it('on the pilot world every ground material weighs above 0.5 somewhere', () => {
    const r = recipe('pilot');
    const fn = createWorldFn(r);
    const g = r.grid;
    const L = g.cellsX * g.cellSize;
    const best = new Float32Array(GROUND_MATERIALS.length);
    const w = new Float32Array(GROUND_MATERIALS.length);
    const jitter = rng(r.seed, 900);
    const N = 160;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        fn.weights(g.originX + ((i + jitter()) * L) / N, g.originZ + ((j + jitter()) * L) / N, w);
        for (let k = 0; k < w.length; k++) best[k] = Math.max(best[k], w[k]);
      }
    }
    for (const [k, name] of GROUND_MATERIALS.entries()) expect(best[k], name).toBeGreaterThan(0.5);
  });

  it('the pilot world plans its layout, interior and routes', () => {
    const r = recipe('pilot');
    const fn = createWorldFn(r);
    const assets = syntheticAssets();
    const layout = planLayout(r, fn, assets);
    const interior = buildInterior(r, layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!, assets);
    const plan = planRoutes(r, fn, layout, interior);
    expect(plan.routes.map((q) => q.id)).toEqual(['rural-fast', 'town-approach', 'town-orbit']);
    // The block holds the town centre.
    const c = r.cells!;
    const centre = r.town.centre.map((v, a) => Math.floor((v - (a === 0 ? r.grid.originX : r.grid.originZ)) / r.grid.cellSize));
    expect(centre[0]).toBeGreaterThanOrEqual(c.x0);
    expect(centre[0]).toBeLessThanOrEqual(c.x1);
    expect(centre[1]).toBeGreaterThanOrEqual(c.z0);
    expect(centre[1]).toBeLessThanOrEqual(c.z1);
  }, MINUTE);
});

describe('generateWorld on the synthetic miniature world', () => {
  let tmp: string;
  let tool: KtxTool;
  let toolDir: string;
  let out: string;
  let first: GenerateResult;

  beforeAll(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'pof-generate-'));
    toolDir = join(tmp, 'ktx');
    tool = await writeFakeKtxTool(toolDir);
    out = join(tmp, 'a');
    first = await generateWorld({ recipe: { ...recipe('mini'), jobs: 3 }, out, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool });
  }, 2 * MINUTE);
  afterAll(async () => {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('gives a world the verifier passes, with textures transcoded and views rendered', async () => {
    expect(first.gates.filter((f) => f.state === 'refuse')).toEqual([]);
    expect(first.catalogSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(first.cells).toBe(4);
    const views = join(tmp, 'views');
    const report = await verifyWorld({ root: out, transcodeSample: 4, views: true, viewsDir: views });
    expect(report.problems).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.catalogSha256).toBe(first.catalogSha256);
    expect(report.transcoded).toMatchObject({ sampled: 4, failed: 0 });
    for (const f of ['overview.png', 'town-centre-eye.png', 'interior-eye.png']) expect(existsSync(join(views, f)), f).toBe(true);
  }, MINUTE);

  it('writes the manifest, the layers and the provenance as the recipe says', async () => {
    const world = parseWorld(json(first.worldPath));
    if (!world.ok) throw new Error(JSON.stringify(world.issues));
    const w = world.value;
    expect(w.mutationSites.map((m) => m.id)).toEqual(['bridge']);
    expect(w.profile).toEqual({ id: 'trial', capabilities: ['webgl2-v1', 'webgpu-v1'], textureCodec: 'ktx2-uastc', meshCodec: 'pms1', heightCodec: 'phf1' });
    expect(w.toolchain.ktx).toBe(tool.version);
    const catalog = parseCatalog(json(join(out, 'catalog.json')));
    if (!catalog.ok) throw new Error(JSON.stringify(catalog.issues));
    const root = catalog.value.root;
    const rootHf = catalog.value.resources[root.terrain!.heightfield];
    expect(rootHf).toMatchObject({ kind: 'heightfield', samples: 33, spacing: 2 });
    // Root maps and heightfield, then the spawn cell's: all named in the bootstrap.
    for (const i of root.resources) expect(w.bootstrap).toContain(catalog.value.resources[i].sha256);
    const m = catalog.value.materials[root.terrain!.material];
    expect(m.uvScale[0]).toBeCloseTo(32 / 48, 12);
    expect(m.uvOffset[0]).toBeCloseTo(8 / 48, 12);
    const shard = json(join(out, 'shards', '0_0.json')) as CatalogShard;
    expect(parseCatalogShard(shard).ok).toBe(true);
    let rooms = 0;
    for (const c of shard.cells) {
      expect(c.detail.terrain!.stride).toBe(1);
      expect(c.coarse.terrain!.stride).toBe(4);
      expect(c.coarse.terrain!.heightfield).toBe(c.detail.terrain!.heightfield);
      expect(c.sim.heightfield).toBe(c.detail.terrain!.heightfield);
      expect(shard.resources[c.sim.heightfield]).toMatchObject({ samples: 65, spacing: 0.5 });
      for (const p of c.detail.placements) expect(p.lod).toBe(0);
      for (const p of c.coarse.placements) {
        const mesh = shard.resources[p.mesh];
        expect(p.lod).toBe(mesh.kind === 'mesh' ? mesh.lods.length - 1 : -1);
      }
      rooms += c.rooms?.length ?? 0;
    }
    expect(rooms).toBe(1);
    expect(shard.cells.flatMap((c) => c.sim.interactables)).toEqual([expect.objectContaining({ kind: 'door', target: 'interior' })]);
    const light = shard.resources[shard.materials[shard.coarse.terrain!.material].light!];
    // The shard's maps are 32 texels with gutter 8; its light map a quarter at least 16, gutter 8 * 16 / 32.
    expect(light).toMatchObject({ kind: 'texture', role: 'light', width: 16 + 2 * 4, gutter: 4 });
    const base = shard.resources[shard.materials[shard.coarse.terrain!.material].baseColor!];
    expect(base).toMatchObject({ kind: 'texture', role: 'baseColor', transfer: 'srgb', width: 32 + 2 * 8, gutter: 8 });
    const provenance = json(first.provenancePath) as { synthetic: boolean; files: unknown[]; generated: { assets: string[] } };
    expect(provenance.synthetic).toBe(true);
    expect(provenance.files).toEqual([]);
    expect(provenance.generated.assets.length).toBeGreaterThan(1);
    expect(readFileSync(first.worldPath, 'utf8')).not.toContain('\n');
  });

  it('a second run performs no bake or texture encode and gives the same catalog', async () => {
    const before = await spawns(toolDir);
    expect(before).toBeGreaterThan(0);
    const again = await generateWorld({ recipe: { ...recipe('mini'), jobs: 3 }, out, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool });
    expect(await spawns(toolDir)).toBe(before);
    expect(again.catalogSha256).toBe(first.catalogSha256);
    expect(again.seconds.encode).toBeLessThan(first.seconds.encode + 1);
  }, MINUTE);

  it('gives byte-identical files with one job and with three', async () => {
    const other = join(tmp, 'b');
    const one = await generateWorld({ recipe: { ...recipe('mini'), jobs: 1 }, out: other, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool });
    expect(one.catalogSha256).toBe(first.catalogSha256);
    expect(await shardFiles(other)).toEqual(await shardFiles(out));
    expect(await readFile(join(other, 'world.json'))).toEqual(await readFile(join(out, 'world.json')));
    expect(await readFile(join(other, 'provenance.json'))).toEqual(await readFile(join(out, 'provenance.json')));
  }, 2 * MINUTE);

  it('with cells covering one cell cooks detail for that cell only and sim layers for all four', async () => {
    const other = join(tmp, 'c');
    const r = await generateWorld({ recipe: { ...recipe('mini'), cells: { x0: 1, z0: 0, x1: 1, z1: 0 } }, out: other, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool });
    expect(r.gates.filter((f) => f.state === 'refuse')).toEqual([]);
    expect(r.cells).toBe(1);
    const shard = json(join(other, 'shards', '0_0.json')) as CatalogShard;
    expect(shard.cells).toHaveLength(4);
    for (const c of shard.cells) {
      expect(shard.resources[c.sim.heightfield].kind, `${c.x},${c.z}`).toBe('heightfield');
      const chosen = c.x === 1 && c.z === 0;
      expect(c.detail.terrain !== undefined, `${c.x},${c.z} detail`).toBe(chosen);
      expect(c.coarse.terrain !== undefined, `${c.x},${c.z} coarse`).toBe(chosen);
      if (!chosen) expect([c.detail.placements, c.coarse.placements, c.rooms ?? []]).toEqual([[], [], []]);
    }
    expect(shard.coarse.terrain).toBeDefined();
    expect((await verifyWorld({ root: other, transcodeSample: 0, views: false })).problems).toEqual([]);
  }, MINUTE);

  it('restores a deleted blob on the next run', async () => {
    const catalog = json(join(out, 'catalog.json')) as { resources: { kind: string; sha256: string }[] };
    const sha = catalog.resources.find((d) => d.kind === 'texture')!.sha256;
    const path = join(out, 'blobs', sha.slice(0, 2), sha);
    await unlink(path);
    const before = await spawns(toolDir);
    const again = await generateWorld({ recipe: recipe('mini'), out, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool });
    expect(existsSync(path)).toBe(true);
    expect(await spawns(toolDir)).toBe(before + 1);
    expect(again.catalogSha256).toBe(first.catalogSha256);
    expect((await verifyWorld({ root: out, transcodeSample: 0, views: false })).ok).toBe(true);
  }, MINUTE);

  it('without a usable ktx refuses once, encodes nothing and writes no world', async () => {
    const other = join(tmp, 'd');
    const before = await spawns(toolDir);
    const r = await generateWorld({ recipe: recipe('mini'), out: other, kitsRoot: join(tmp, 'no-kits'), synthetic: true, toolsJson: join(tmp, 'nowhere', 'tools.json') });
    expect(r.gates.map((f) => [f.gate, f.state])).toEqual([['ktx-tool', 'refuse']]);
    expect(r.gates[0].detail).toContain('4.4.2');
    expect(r.catalogSha256).toBe('');
    expect(await spawns(toolDir)).toBe(before);
    expect(existsSync(join(other, 'world.json'))).toBe(false);
  });
});

describe('the command line', () => {
  const run = async (argv: string[]) => {
    const lines: string[] = [];
    const errors: string[] = [];
    const code = await runCli(argv, { log: (s) => lines.push(s), error: (s) => errors.push(s) });
    return { code, lines, errors };
  };

  it('lists the packaged recipes', async () => {
    const r = await run(['recipes']);
    expect(r.code).toBe(0);
    expect(r.lines.map((l) => l.split(':')[0])).toEqual(['mini', 'pilot']);
  });

  it('exits 2 for bad arguments and for a recipe not packaged yet', async () => {
    expect((await run(['generate'])).code).toBe(2);
    expect((await run(['generate', '--recipe', 'mini', '--jobs', '0'])).code).toBe(2);
    expect((await run(['generate', '--recipe', 'mini', '--bogus'])).code).toBe(2);
    const later = await run(['generate', '--recipe', 'trial-1km']);
    expect(later.code).toBe(2);
    expect(later.errors.join('\n')).toContain('not packaged yet');
    expect((await run(['frobnicate'])).code).toBe(2);
  });
});
