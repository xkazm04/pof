import { describe, expect, it } from 'vitest';
import { parseCatalog, parseCatalogShard, parseWorld } from '@pof-std/contracts';
import type { Catalog, CatalogShard, ResourceDescriptor, World } from '@pof-std/contracts';
import { residentBytes, routeDemand, uastcLevelBytes, type DemandPolicy } from '../src/index.ts';

const sha = (n: number): string => n.toString(16).padStart(64, '0');

/** A 1024x1024 texture descriptor with its full 11-level chain. */
function texture(n: number): ResourceDescriptor {
  const levels: { offset: number; bytes: number; sha256: string }[] = [];
  let at = 256;
  for (let i = 0; i < 11; i++) {
    const bytes = uastcLevelBytes(1024, 1024, i);
    levels.push({ offset: at, bytes, sha256: sha(10_000 + n * 100 + i) });
    at += bytes;
  }
  return {
    kind: 'texture', sha256: sha(n), bytes: at, codec: 'ktx2-uastc', codecVersion: 1, width: 1024, height: 1024,
    supercompression: 'none', channels: 'rgb', transfer: 'srgb', role: 'baseColor', gutter: 0, levels,
  };
}
const heightfield = (n: number): ResourceDescriptor => ({
  kind: 'heightfield', sha256: sha(n), bytes: 24 + 17 * 17 * 2 + 2, codec: 'phf1', codecVersion: 1, samples: 17, spacing: 1,
});
const mesh = (n: number): ResourceDescriptor => ({
  kind: 'mesh', sha256: sha(n), bytes: 400, codec: 'pms1', codecVersion: 1, vertexCount: 100, vertexStride: 16,
  attributes: ['normal', 'uv0'], indexWidth: 16, slots: ['default'],
  lods: [{ indexCount: 300, errorMetres: 0 }, { indexCount: 30, errorMetres: 0.5 }], min: [0, 0, 0], max: [1, 1, 1],
});

const empty = () => ({ resources: [] as number[], placements: [] });

const GRID: World['grid'] = { originX: 0, originZ: 0, cellSize: 16, cellsX: 4, cellsZ: 1, shardCells: 1, heightMin: 0, heightMax: 10 };

/** A 4x1-cell world (one cell per shard) whose cell i holds `detail[i]` in its detail layer and heightfield `100 + i` as its sim. */
function build(detail: ResourceDescriptor[], points: [number, number][], o: { root?: ResourceDescriptor; coarse?: ResourceDescriptor[] } = {}) {
  const shards: CatalogShard[] = detail.map((tex, i) => {
    const resources: ResourceDescriptor[] = [tex, heightfield(100 + i)];
    const coarse = o.coarse ? (resources.push(o.coarse[i]), { resources: [2], placements: [] }) : empty();
    return {
      format: 'pof.catalog-shard/1', world: 'row-world', revision: 1, x: i, z: 0, resources, materials: [], coarse,
      cells: [{ x: i, z: 0, sim: { heightfield: 1, boxes: [], interactables: [] }, coarse: empty(), detail: { resources: [0], placements: [] } }],
    };
  });
  const catalog: Catalog = {
    format: 'pof.catalog/1', world: 'row-world', revision: 1,
    shards: shards.map((s) => ({ x: s.x, z: s.z, path: `shards/${s.x}_${s.z}.json`, sha256: sha(9000 + s.x), bytes: 1 })),
    root: o.root ? { resources: [0], placements: [] } : empty(),
    resources: o.root ? [o.root] : [],
    materials: [],
  };
  const world: World = {
    format: 'pof.world/1', id: 'row-world', revision: 1, seed: 1, grid: GRID,
    profile: { id: 'web-v1', capabilities: ['webgl2-v1'], textureCodec: 'ktx2-uastc', meshCodec: 'pms1', heightCodec: 'phf1' },
    catalog: { path: 'catalog.json', sha256: sha(8000), bytes: 1 }, bootstrap: [], spawn: { x: 1, y: 0, z: 1, yaw: 0 },
    routes: [{ id: 'row', speed: 5, points }], teleports: [], mutationSites: [],
    toolchain: { node: '24', ktx: '4', meshoptimizer: '1', sharp: '0.35' },
  };
  // The fixtures are real documents: every one passes its contract.
  expect(parseWorld(world).ok).toBe(true);
  expect(parseCatalog(catalog).ok).toBe(true);
  for (const s of shards) expect(parseCatalogShard(s).ok).toBe(true);
  return { world, catalog, shards };
}

const POLICY: DemandPolicy = { detailRadiusCells: 0, coarseRadiusShards: 0, ceilingBytes: 1_000_000 };
const rb = (d: ResourceDescriptor): number => residentBytes(d)!;
const ALONG: [number, number][] = [[8, 8], [56, 8]];

describe('residentBytes', () => {
  it('is the UASTC level sum for a texture, vertices plus LOD 0 indices for a mesh, two bytes a sample for a heightfield', () => {
    let tex = 0;
    for (let i = 0; i < 11; i++) tex += uastcLevelBytes(1024, 1024, i);
    expect(rb(texture(1))).toBe(tex);
    expect(tex).toBe(1_398_128); // 16 x (65536 + 16384 + 4096 + 1024 + 256 + 64 + 16 + 4 + 1 + 1 + 1) blocks
    expect(rb(mesh(2))).toBe(100 * 16 + 300 * 2);
    expect(rb(heightfield(3))).toBe(17 * 17 * 2);
  });
});

describe('routeDemand', () => {
  it('admits each new cell once along a row; the first cell is the initial set', () => {
    const tex = [1, 2, 3, 4].map(texture);
    const { world, catalog, shards } = build(tex, ALONG);
    const cell = (i: number) => rb(tex[i]) + rb(heightfield(100 + i));
    const r = routeDemand(world, catalog, shards, 'row', POLICY);
    expect(r.routeMetres).toBe(48);
    expect(r.initialBytes).toBe(cell(0));
    expect(r.admittedBytes).toBe(cell(1) + cell(2) + cell(3));
    expect(r.distinctCells).toBe(4);
    expect(r.turnovers).toBe(r.admittedBytes / POLICY.ceilingBytes);
    expect(r.peakBytes).toBe(Math.max(cell(0), cell(1), cell(2), cell(3)));
  });

  it('admits nothing new on the way back', () => {
    const tex = [1, 2, 3, 4].map(texture);
    const one = build(tex, ALONG);
    const back = build(tex, [[8, 8], [56, 8], [8, 8]]);
    const a = routeDemand(one.world, one.catalog, one.shards, 'row', POLICY);
    const b = routeDemand(back.world, back.catalog, back.shards, 'row', POLICY);
    expect(b.routeMetres).toBe(96);
    expect(b.admittedBytes).toBe(a.admittedBytes);
    expect(b.distinctCells).toBe(4);
  });

  it('admits a resource shared by two cells once', () => {
    const shared = texture(7);
    const { world, catalog, shards } = build([texture(1), shared, shared, texture(4)], ALONG);
    const r = routeDemand(world, catalog, shards, 'row', POLICY);
    const hfs = rb(heightfield(101)) + rb(heightfield(102)) + rb(heightfield(103));
    expect(r.admittedBytes).toBe(rb(shared) + rb(texture(4)) + hfs);
  });

  it('counts the root in the initial set and never admits it; widens with the radii', () => {
    const root = mesh(50);
    const tex = [1, 2, 3, 4].map(texture);
    const coarse = [60, 61, 62, 63].map(heightfield);
    const { world, catalog, shards } = build(tex, ALONG, { root, coarse });
    const r = routeDemand(world, catalog, shards, 'row', { detailRadiusCells: 1, coarseRadiusShards: 1, ceilingBytes: 1 });
    const cell = (i: number) => rb(tex[i]) + rb(heightfield(100 + i));
    expect(r.initialBytes).toBe(rb(root) + cell(0) + cell(1) + rb(coarse[0]) + rb(coarse[1]));
    expect(r.admittedBytes).toBe(cell(2) + cell(3) + rb(coarse[2]) + rb(coarse[3]));
    expect(r.peakBytes).toBe(rb(root) + cell(0) + cell(1) + cell(2) + rb(coarse[0]) + rb(coarse[1]) + rb(coarse[2]));
  });

  it('throws RangeError for a route that does not exist', () => {
    const { world, catalog, shards } = build([1, 2, 3, 4].map(texture), ALONG);
    expect(() => routeDemand(world, catalog, shards, 'nope', POLICY)).toThrow(RangeError);
  });
});
