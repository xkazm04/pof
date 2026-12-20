/**
 * The mill worker cooked (phase 3, Task 11 rulings 5, 9 to 13) on a synthetic street-town world restricted to the
 * figures' cells: every segment is a detail placement with one LOD and the costume's one material (standard, fabric,
 * opaque, a base colour and nothing else), never coarse, never a collision box, with light samples; the anchors are
 * teleports; the verifier passes; the provenance names the costume. Swapping the costume changes only the costume
 * texture's descriptor and what hashes over it. A costume that fails its hash, its template or the validator is
 * refused before anything is written.
 */
import { copyFileSync, readFileSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CatalogShard, World } from '@pof-std/contracts';
import { encodePng, templateImages, verifyWorld, writeFakeKtxTool, type KtxTool } from '@pof-std/engine-cook';
import { cellAt, cellIndex, reservedEntityBase } from '@pof-std/engine-world';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIGURE_OFFSET, FIGURE_STRIDE, MAX_FIGURES } from '../src/figures.ts';
import { generateWorld, type GenerateResult } from '../src/generate.ts';
import { planLayout } from '../src/layout.ts';
import { SEGMENTS } from '../src/mannequin.ts';
import { COSTUMES_DIR, MANNEQUIN_DIR, mannequinPaintAsset, PLACEHOLDER_COLOURS, placeholderCostume, sha256Hex, templatePixelsSha256, writeCostume } from '../src/mannequinTemplate.ts';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import { syntheticAssets } from '../src/syntheticAssets.ts';
import { createWorldFn } from '../src/worldFn.ts';

const MINUTE = 60_000;
const r2 = ((): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL('../recipes/pilot-r2.json', import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error('pilot-r2 does not parse');
  return r.value;
})();
/** pilot-r2 on the synthetic boxes, with small maps, cooking only the cells the figures stand in. */
const RECIPE: Recipe = (() => {
  const base: Recipe = {
    // The placeholder, committed and small, on both figures: this world is about the cook, not the real artwork.
    ...r2, id: 'test-figure', figure: { costume: 'placeholder' }, detailTexels: 64, coarseTexels: 16, shardTexels: 32, rootTexels: 64, supercompression: 'none',
    town: { ...r2.town, buildings: [12, 20], plan: { ...r2.town.plan!, landmark: { asset: 'mill', scale: 1 } } },
  };
  const layout = planLayout(base, createWorldFn(base), syntheticAssets());
  const cells = layout.figures!.map((f) => cellAt(base.grid, f.at[0], f.at[1])!);
  return { ...base, cells: cells.map((c) => ({ x0: c.x, z0: c.z, x1: c.x, z1: c.z })) };
})();
const json = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

/** Every leaf path at which two JSON values differ. */
function diff(a: unknown, b: unknown, at = ''): string[] {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return Object.is(a, b) ? [] : [at];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].flatMap((k) => diff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}/${k}`));
}

describe('generateWorld with the figure (synthetic street town, the figures\' cells)', () => {
  let tmp: string;
  let tool: KtxTool;
  let out: string;
  let costumes: string;
  let first: GenerateResult;
  /** The first cook's documents, before the costume swap overwrites them. */
  const docs = new Map<string, unknown>();

  beforeAll(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'pof-figure-'));
    tool = await writeFakeKtxTool(join(tmp, 'ktx'));
    out = join(tmp, 'w');
    // A costume folder with the placeholder and a palette variation of it, painted against the same template.
    costumes = join(tmp, 'costumes');
    await mkdir(costumes, { recursive: true });
    for (const f of ['placeholder.png', 'placeholder.json']) copyFileSync(join(COSTUMES_DIR, f), join(costumes, f));
    const variant = Object.fromEntries(Object.entries(PLACEHOLDER_COLOURS).map(([k, c]) => [k, [c[2], c[0], c[1]] as [number, number, number]]));
    await writeCostume(costumes, 'variant', placeholderCostume(variant), {
      generatedBy: 'test', prompt: 'the placeholder with its channels turned', templateSha256: await templatePixelsSha256(MANNEQUIN_DIR), date: '2026-12-20',
    });
    first = await generateWorld({ recipe: RECIPE, out, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool, costumesRoot: costumes });
    for (const f of ['world.json', 'catalog.json', 'provenance.json', ...readdirSync(join(out, 'shards')).map((s) => `shards/${s}`)]) docs.set(f, json(join(out, f)));
  }, 3 * MINUTE);
  afterAll(async () => {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('cooks a world the verifier passes', async () => {
    expect(first.gates.filter((f) => f.state === 'refuse')).toEqual([]);
    const report = await verifyWorld({ root: out, transcodeSample: 2, views: false });
    expect(report.problems).toEqual([]);
    expect(report.ok).toBe(true);
  }, MINUTE);

  it('places every segment in its figure\'s cell\'s detail layer only: one LOD, the costume\'s one fabric material, light samples', () => {
    const g = RECIPE.grid;
    const base = reservedEntityBase(g);
    const isFigure = (e: number): boolean => e >= base + FIGURE_OFFSET && e < base + FIGURE_OFFSET + FIGURE_STRIDE * MAX_FIGURES;
    const placements: { p: CatalogShard['cells'][number]['detail']['placements'][number]; shard: CatalogShard }[] = [];
    for (const [name, doc] of docs) {
      if (!name.startsWith('shards/')) continue;
      const shard = doc as CatalogShard;
      for (const c of shard.cells) {
        for (const p of c.detail.placements) if (isFigure(p.entity)) placements.push({ p, shard });
        expect(c.coarse.placements.filter((p) => isFigure(p.entity))).toEqual([]);
        expect(c.sim.boxes.filter((b) => isFigure(b.entity))).toEqual([]);
      }
    }
    expect(placements.length).toBe(2 * SEGMENTS.length);
    for (const { p, shard } of placements) {
      expect(p.lod).toBe(0);
      expect(p.s).toBe(1);
      expect(p.materials.length).toBe(1);
      const mesh = shard.resources[p.mesh];
      expect(mesh).toMatchObject({ kind: 'mesh', attributes: ['normal', 'uv0'] });
      expect((mesh as { lods: unknown[] }).lods.length).toBe(1);
      const m = shard.materials[p.materials[0]];
      expect(m).toMatchObject({ kind: 'standard', family: 'fabric', alpha: 'opaque', normalSpace: 'none', vertexColor: 'none' });
      expect(Object.keys(m).filter((k) => ['normal', 'orm', 'emissive', 'light'].includes(k))).toEqual([]);
      expect(shard.resources[m.baseColor!]).toMatchObject({ kind: 'texture', role: 'baseColor', width: 1024, height: 1024 });
    }
    expect(placements.some(({ p }) => p.light !== undefined)).toBe(true);
    // Both figures wear the one costume texture.
    expect(new Set(placements.map(({ p, shard }) => shard.resources[shard.materials[p.materials[0]].baseColor!].sha256)).size).toBe(1);
  });

  it('writes the figure anchors as teleports and names the costume in the provenance', () => {
    const world = docs.get('world.json') as World;
    expect(world.teleports.map((t) => t.id)).toEqual(expect.arrayContaining(['mannequin-square', 'mannequin-doorway']));
    const prov = docs.get('provenance.json') as { costumes: { id: string; sha256: string; generatedBy: string }[]; generated: { assets: string[] } };
    const meta = json<{ sha256: string }>(join(COSTUMES_DIR, 'placeholder.json'));
    expect(prov.costumes).toEqual([expect.objectContaining({ id: 'placeholder', sha256: meta.sha256, generatedBy: 'placeholder' })]);
    expect(prov.generated.assets).toEqual(expect.arrayContaining(SEGMENTS.map((s) => `mannequin-${s}~placeholder`)));
  });

  it('swapping the costume changes only the costume texture\'s descriptor and what hashes over it', async () => {
    const again = await generateWorld({ recipe: { ...RECIPE, figure: { costume: 'variant' } }, out, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool, costumesRoot: costumes });
    expect(again.gates.filter((f) => f.state === 'refuse')).toEqual([]);
    expect(again.bakes.baked).toBe(0);
    const g = RECIPE.grid;
    const figureCells = new Set(planLayout(RECIPE, createWorldFn(RECIPE), syntheticAssets()).figures!.map((f) => cellIndex(g, f.sites[0].cell.x, f.sites[0].cell.z)));
    expect(figureCells.size).toBeGreaterThan(0);
    for (const [name, before] of docs) {
      const after = json<unknown>(join(out, name));
      const paths = diff(before, after);
      if (name.startsWith('shards/')) {
        const shard = before as CatalogShard;
        const costume = new Set(shard.cells.flatMap((c) => c.detail.placements).filter((p) => p.entity >= reservedEntityBase(g) + FIGURE_OFFSET && p.entity < reservedEntityBase(g) + FIGURE_OFFSET + FIGURE_STRIDE * MAX_FIGURES).map((p) => shard.materials[p.materials[0]].baseColor!));
        for (const p of paths) {
          const m = /^\/resources\/(\d+)\//.exec(p);
          expect(m !== null && costume.has(Number(m[1])), `${name} ${p}`).toBe(true);
        }
        expect(paths.length > 0).toBe(costume.size > 0);
      } else if (name === 'catalog.json') {
        for (const p of paths) expect(p, name).toMatch(/^\/shards\/\d+\/(sha256|bytes)$/);
      } else if (name === 'world.json') {
        for (const p of paths) expect(p, name).toMatch(/^\/catalog\/(sha256|bytes)$/);
      } else {
        for (const p of paths) expect(p, name).toMatch(/^\/costumes\/0\/|^\/generated\/assets\//);
      }
    }
  }, 2 * MINUTE);

  it('refuses a costume whose file does not match its hash, one painted against another template, and one that fails the validator', async () => {
    const bad = join(tmp, 'bad');
    await mkdir(bad, { recursive: true });
    const tSha = await templatePixelsSha256(MANNEQUIN_DIR);
    const cook = (costume: string) => generateWorld({ recipe: { ...RECIPE, figure: { costume } }, out: join(tmp, `o-${costume}`), kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool, costumesRoot: bad });
    // A hash that is not the file's.
    const meta = await writeCostume(bad, 'tampered', placeholderCostume(), { generatedBy: 'test', prompt: '', templateSha256: tSha, date: '2026-12-20' });
    await writeFile(join(bad, 'tampered.json'), JSON.stringify({ ...meta, sha256: '0'.repeat(64) }));
    // Painted against another template.
    await writeCostume(bad, 'stale', placeholderCostume(), { generatedBy: 'test', prompt: '', templateSha256: 'f'.repeat(64), date: '2026-12-20' });
    // The islands template itself: every island unpainted.
    await writeCostume(bad, 'blank', templateImages(mannequinPaintAsset()).images['template-islands'], { generatedBy: 'test', prompt: '', templateSha256: tSha, date: '2026-12-20' });
    // A JPEG under a .png name, with metadata that matches its bytes.
    const jpeg = await (await import('sharp')).default({ create: { width: 1024, height: 1024, channels: 3, background: { r: 200, g: 180, b: 150 } } }).jpeg().toBuffer();
    await writeFile(join(bad, 'jpeg.png'), jpeg);
    await writeFile(join(bad, 'jpeg.json'), JSON.stringify({ id: 'jpeg', sha256: sha256Hex(jpeg), generatedBy: 'test', prompt: '', templateSha256: tSha, date: '2026-12-20' }));
    for (const [id, why] of [['tampered', /sha256/], ['stale', /template/], ['blank', /unpainted: island/], ['missing', /cannot read/], ['jpeg', /not a PNG/]] as const) {
      const r = await cook(id);
      const refusals = r.gates.filter((f) => f.state === 'refuse');
      expect(refusals.map((f) => [f.gate, f.subject]), id).toEqual([['costume', id]]);
      expect(refusals[0].detail, id).toMatch(why);
      expect(r.catalogSha256, id).toBe('');
    }
    expect(Buffer.isBuffer(await encodePng(placeholderCostume()))).toBe(true);
  }, 2 * MINUTE);
});
