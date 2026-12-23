import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseCatalog, parseCatalogShard, parseWorld } from '@pof-std/contracts';
import type { ResourceDescriptor, World } from '@pof-std/contracts';
import { openBlobStore, openCatalogWriter } from '../src/index.ts';
import type { CatalogWriter, CellProducts, LayerDraft, MaterialDraft } from '../src/index.ts';

type Grid = World['grid'];
const grid = (cells = 1, shardCells = 1): Grid => ({
  originX: 0, originZ: 0, cellSize: 16, cellsX: cells, cellsZ: cells, shardCells, heightMin: -10, heightMax: 100,
});

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'catalog-writer-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

interface Fx { tex: ResourceDescriptor; mesh: ResourceDescriptor; hf: ResourceDescriptor }
async function blobs(root = dir): Promise<Fx> {
  const store = openBlobStore(root);
  const put = async (s: string) => (await store.put(new TextEncoder().encode(s))).sha256;
  const tex = await put('texture');
  const mesh = await put('mesh');
  const hf = await put('heightfield');
  return {
    tex: {
      kind: 'texture', sha256: tex, bytes: 100, codec: 'ktx2-uastc', codecVersion: 1, width: 4, height: 4,
      supercompression: 'none', channels: 'rgba', transfer: 'srgb', role: 'baseColor', gutter: 0,
      levels: [{ offset: 0, bytes: 100, sha256: tex }],
    },
    mesh: {
      kind: 'mesh', sha256: mesh, bytes: 50, codec: 'pms1', codecVersion: 1, vertexCount: 3, vertexStride: 8,
      attributes: [], indexWidth: 16, slots: ['default'], lods: [{ indexCount: 3, errorMetres: 0 }],
      min: [0, 0, 0], max: [1, 1, 0],
    },
    hf: { kind: 'heightfield', sha256: hf, bytes: 60, codec: 'phf1', codecVersion: 1, samples: 3, spacing: 1 },
  };
}

const mat = (f: Fx, extra: Partial<MaterialDraft> = {}): MaterialDraft => ({
  kind: 'standard', baseColor: f.tex, normalSpace: 'none', vertexColor: 'none', alpha: 'opaque', wrap: 'repeat',
  uvScale: [1, 1], uvOffset: [0, 0], ...extra,
});
const place = (f: Fx, entity: number, m: MaterialDraft = mat(f)): LayerDraft['placements'][number] => ({
  entity, mesh: f.mesh, lod: 0, materials: [m], t: [0, 0, 0], r: [0, 0, 0, 1], s: 1,
});
const empty = (): LayerDraft => ({ resources: [], placements: [] });
const cell = (f: Fx, x: number, z: number, detail: LayerDraft, coarse: LayerDraft = empty()): CellProducts => ({
  x, z, sim: { heightfield: f.hf, boxes: [], interactables: [] }, coarse, detail,
});
const worldDraft = (g: Grid): Omit<World, 'catalog' | 'format'> => ({
  id: 'trial-world', revision: 1, seed: 1, grid: g,
  profile: { id: 'web-v1', capabilities: ['webgl2-v1'], textureCodec: 'ktx2-uastc', meshCodec: 'pms1', heightCodec: 'phf1' },
  bootstrap: [], spawn: { x: 1, y: 1, z: 1, yaw: 0 },
  routes: [{ id: 'walk-a', speed: 5, points: [[0, 0], [1, 1]] }], teleports: [], mutationSites: [],
  toolchain: { node: '24', ktx: '4', meshoptimizer: '1', sharp: '0.35' },
});
const read = async (rel: string) => JSON.parse(await readFile(join(dir, rel), 'utf8'));

async function oneShard(w: CatalogWriter, f: Fx, detail: LayerDraft): Promise<void> {
  await w.addShard(0, 0, empty(), [cell(f, 0, 0, detail)]);
}

describe('catalog writer', () => {
  it('writes a 1x1-shard world that the contract parsers accept', async () => {
    const f = await blobs();
    const g = grid();
    const w = openCatalogWriter(dir, 'trial-world', 1, g);
    await oneShard(w, f, {
      resources: [], terrain: { heightfield: f.hf, stride: 1, material: mat(f), entity: 1 }, placements: [place(f, 2)],
    });
    const { worldPath, catalogSha256 } = await w.finish({ world: worldDraft(g), root: empty() });
    expect(worldPath).toBe(join(dir, 'world.json'));
    const world = await read('world.json');
    expect(parseWorld(world).ok).toBe(true);
    expect(world.catalog.sha256).toBe(catalogSha256);
    expect(parseCatalog(await read('catalog.json')).ok).toBe(true);
    const shard = await read('shards/0_0.json');
    const p = parseCatalogShard(shard);
    expect(p.ok).toBe(true);
    const cat = await read('catalog.json');
    expect(cat.shards).toEqual([
      { x: 0, z: 0, path: 'shards/0_0.json', sha256: cat.shards[0].sha256, bytes: (await stat(join(dir, 'shards/0_0.json'))).size },
    ]);
  });

  it('interns descriptors and materials, and lists layer resources in first-use order', async () => {
    const f = await blobs();
    const w = openCatalogWriter(dir, 'trial-world', 1, grid());
    await oneShard(w, f, { resources: [], placements: [place(f, 1), place(f, 2, mat(f))] });
    const shard = await read('shards/0_0.json');
    expect(shard.resources.map((r: ResourceDescriptor) => r.kind)).toEqual(['heightfield', 'mesh', 'texture']);
    expect(shard.materials).toHaveLength(1);
    expect(shard.cells[0].detail.resources).toEqual([1, 2]);
    expect(shard.materials[0]).not.toHaveProperty('normal');
  });

  it('writes format revision 2: kind, family and cutoff on materials; tint and light only when not the default', async () => {
    const f = await blobs();
    const g = grid();
    const w = openCatalogWriter(dir, 'trial-world', 1, g);
    const masked = mat(f, { family: 'vegetation', alpha: 'mask', alphaCutoff: 0.4 });
    await oneShard(w, f, {
      resources: [],
      terrain: { heightfield: f.hf, stride: 1, material: mat(f, { family: 'ground' }), entity: 1 },
      placements: [
        { ...place(f, 2), tint: [255, 255, 255, 255], light: { sun: 255, sky: 255 } },
        { ...place(f, 3, masked), tint: [200, 100, 50, 255], light: { sun: 40, sky: 255 } },
        place(f, 4),
      ],
    });
    await w.finish({ world: worldDraft(g), root: empty() });
    const cat = await read('catalog.json');
    const shard = await read('shards/0_0.json');
    expect(cat.format).toBe('pof.catalog/2');
    expect(shard.format).toBe('pof.catalog-shard/2');
    expect(shard.materials).toEqual([
      expect.objectContaining({ kind: 'standard', family: 'ground', alpha: 'opaque' }),
      expect.objectContaining({ kind: 'standard', alpha: 'opaque' }),
      expect.objectContaining({ kind: 'standard', family: 'vegetation', alpha: 'mask', alphaCutoff: 0.4 }),
    ]);
    expect(shard.materials[0]).not.toHaveProperty('alphaCutoff');
    expect(shard.materials[1]).not.toHaveProperty('family');
    const [white, tinted, plain] = shard.cells[0].detail.placements;
    // Defaults are omitted, never written: there are thousands of placements.
    expect(white).not.toHaveProperty('tint');
    expect(white).not.toHaveProperty('light');
    expect(tinted.tint).toEqual([200, 100, 50, 255]);
    expect(tinted.light).toEqual({ sun: 40, sky: 255 });
    expect(plain).not.toHaveProperty('tint');
    expect(plain).not.toHaveProperty('light');
  });

  it('refuses a mask material without a cutoff, naming the revision 2 rule', async () => {
    const f = await blobs();
    const w = openCatalogWriter(dir, 'trial-world', 1, grid());
    await expect(oneShard(w, f, { resources: [], placements: [place(f, 2, mat(f, { alpha: 'mask' }))] })).rejects.toThrow(/pof\.catalog-shard\/2.*alphaCutoff/);
  });

  it('writes identical bytes for identical input', async () => {
    const run = async (root: string) => {
      const f = await blobs(root);
      const w = openCatalogWriter(root, 'trial-world', 1, grid());
      await w.addShard(0, 0, empty(), [cell(f, 0, 0, { resources: [], placements: [place(f, 1)] })]);
      return w.finish({ world: worldDraft(grid()), root: empty() });
    };
    const a = await run(join(dir, 'a'));
    const b = await run(join(dir, 'b'));
    expect(a.catalogSha256).toBe(b.catalogSha256);
    expect(await readFile(join(dir, 'a/catalog.json'))).toEqual(await readFile(join(dir, 'b/catalog.json')));
    expect(await readFile(join(dir, 'a/shards/0_0.json'))).toEqual(await readFile(join(dir, 'b/shards/0_0.json')));
  });

  it('rejects an entity used twice in the shard, naming the id', async () => {
    const f = await blobs();
    const g = grid(2, 2);
    const w = openCatalogWriter(dir, 'trial-world', 1, g);
    const cells = [
      cell(f, 0, 0, { resources: [], placements: [place(f, 4242)] }),
      cell(f, 1, 0, { resources: [], placements: [place(f, 4242)] }),
      cell(f, 0, 1, empty()),
      cell(f, 1, 1, empty()),
    ];
    await expect(w.addShard(0, 0, empty(), cells)).rejects.toThrow(/4242/);
  });

  it('lets one entity appear in a detail layer and a coarse layer', async () => {
    const f = await blobs();
    const w = openCatalogWriter(dir, 'trial-world', 1, grid());
    await w.addShard(0, 0, empty(), [
      cell(f, 0, 0, { resources: [], placements: [place(f, 7)] }, { resources: [], placements: [place(f, 7)] }),
    ]);
  });

  it('rejects a descriptor whose blob is not in the store, naming its sha256', async () => {
    const f = await blobs();
    const ghost = { ...f.mesh, sha256: 'e'.repeat(64) } as ResourceDescriptor;
    const w = openCatalogWriter(dir, 'trial-world', 1, grid());
    await expect(
      w.addShard(0, 0, empty(), [cell(f, 0, 0, { resources: [], placements: [{ ...place(f, 1), mesh: ghost }] })]),
    ).rejects.toThrow('e'.repeat(64));
  });

  it('rejects two different descriptors with one sha256', async () => {
    const f = await blobs();
    const other = { ...f.mesh, vertexCount: 9 } as ResourceDescriptor;
    const w = openCatalogWriter(dir, 'trial-world', 1, grid());
    await expect(
      w.addShard(0, 0, empty(), [
        cell(f, 0, 0, { resources: [], placements: [place(f, 1), { ...place(f, 2), mesh: other }] }),
      ]),
    ).rejects.toThrow(f.mesh.sha256);
  });

  it('rejects a shard twice, a cell outside the shard and a missing cell', async () => {
    const f = await blobs();
    const g = grid(2, 1);
    const w = openCatalogWriter(dir, 'trial-world', 1, g);
    await expect(w.addShard(0, 0, empty(), [cell(f, 1, 0, empty())])).rejects.toThrow(/cell/);
    await expect(w.addShard(0, 0, empty(), [])).rejects.toThrow(/cell/);
    await w.addShard(0, 0, empty(), [cell(f, 0, 0, empty())]);
    await expect(w.addShard(0, 0, empty(), [cell(f, 0, 0, empty())])).rejects.toThrow(/twice|already/);
    await expect(w.addShard(2, 0, empty(), [])).rejects.toThrow(/outside/);
  });

  it('takes the finished world away when a shard changes under it, and keeps it when none does', async () => {
    const f = await blobs();
    const g = grid();
    const detail = (entity: number): LayerDraft => ({ resources: [], placements: [place(f, entity)] });
    const first = openCatalogWriter(dir, 'trial-world', 1, g);
    await oneShard(first, f, detail(2));
    await first.finish({ world: worldDraft(g), root: empty() });
    // The same bytes again, and a cook that stops there: the world on disk is still whole.
    await oneShard(openCatalogWriter(dir, 'trial-world', 1, g), f, detail(2));
    expect(await read('world.json')).toMatchObject({ id: 'trial-world' });
    // Other bytes: its catalog no longer describes the shard, so it is not a world until the cook finishes.
    const next = openCatalogWriter(dir, 'trial-world', 1, g);
    await oneShard(next, f, detail(3));
    await expect(stat(join(dir, 'world.json'))).rejects.toThrow('ENOENT');
    await next.finish({ world: worldDraft(g), root: empty() });
    expect(await read('world.json')).toMatchObject({ id: 'trial-world' });
  });

  it('finish before every shard rejects naming the first missing shard', async () => {
    const f = await blobs();
    const g = grid(2, 1);
    const w = openCatalogWriter(dir, 'trial-world', 1, g);
    await w.addShard(0, 0, empty(), [cell(f, 0, 0, empty())]);
    await w.addShard(0, 1, empty(), [cell(f, 0, 1, empty())]);
    await expect(w.finish({ world: worldDraft(g), root: empty() })).rejects.toThrow(/\(1, 0\)/);
    await expect(stat(join(dir, 'world.json'))).rejects.toThrow();
  });

  it('lists shards sorted by z then x', async () => {
    const f = await blobs();
    const g = grid(2, 1);
    const w = openCatalogWriter(dir, 'trial-world', 1, g);
    for (const [x, z] of [[1, 1], [0, 1], [1, 0], [0, 0]]) await w.addShard(x, z, empty(), [cell(f, x, z, empty())]);
    await w.finish({ world: worldDraft(g), root: empty() });
    const cat = await read('catalog.json');
    expect(cat.shards.map((s: { x: number; z: number }) => [s.x, s.z])).toEqual([[0, 0], [1, 0], [0, 1], [1, 1]]);
  });
});
