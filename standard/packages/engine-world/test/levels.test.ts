import { describe, expect, it } from 'vitest';
import type { CatalogShard, TextureResource } from '@pof-std/contracts';
import {
  LEVELS_V1, activeLevels, baseLevelFor, cellIndex, wantedLevels, wantedResources,
  type Grid, type LevelPolicy, type PlacementState, type Readiness, type ShardState,
} from '../src/index.ts';
import { catalog, shard, world } from './fixtureWorld.ts';

const grid: Grid = { cellSize: 32, cellsX: 32, cellsZ: 32, shardCells: 4, originX: 0, originZ: 0, heightMin: -16, heightMax: 48 };
const count = <T,>(a: readonly T[], v: T): number => a.filter((x) => x === v).length;

describe('wantedLevels', () => {
  it('camera in the middle', () => {
    const l = wantedLevels(grid, { x: 16, z: 16 }, LEVELS_V1);
    expect(l.detail.filter(Boolean).length).toBe(25);
    expect([count(l.shards, 'cells'), count(l.shards, 'shard'), count(l.shards, 'root')]).toEqual([9, 40, 15]);
    expect(l.placements.length - count(l.placements, 'none')).toBe(784);
    expect(count(l.placements, 'detail')).toBe(25);
  });

  it('camera in a corner', () => {
    const l = wantedLevels(grid, { x: 0, z: 0 }, LEVELS_V1);
    expect(l.detail.filter(Boolean).length).toBe(9);
    expect([count(l.shards, 'cells'), count(l.shards, 'shard'), count(l.shards, 'root')]).toEqual([4, 12, 48]);
  });

  it('never names a cell outside the grid', () => {
    for (let z = 0; z < 32; z++) {
      for (let x = 0; x < 32; x++) {
        const l = wantedLevels(grid, { x, z }, LEVELS_V1);
        expect(l.shards.length).toBe(64);
        expect(l.detail.length).toBe(1024);
        expect(l.placements.length).toBe(1024);
      }
    }
  });
});

/** Readiness with everything ready except what the overrides say. */
function ready(over: Partial<Readiness> = {}): Readiness {
  return {
    shardCoarse: () => true, cellCoarseTerrain: () => true, cellDetail: () => true, cellPlacements: () => 'detail', ...over,
  };
}
const want = wantedLevels(grid, { x: 16, z: 16 }, LEVELS_V1);
const shardIdx = (sx: number, sz: number): number => sz * 8 + sx;

describe('activeLevels', () => {
  it('a shard refines only when all sixteen cells are ready', () => {
    const lastCell = (x: number, z: number): boolean => !(x === 15 && z === 15);
    const fifteen = activeLevels(grid, want, ready({ cellCoarseTerrain: lastCell }), undefined);
    expect(fifteen.shards[shardIdx(3, 3)]).toBe('shard');
    const none = activeLevels(grid, want, ready({ cellCoarseTerrain: lastCell, shardCoarse: (sx, sz) => !(sx === 3 && sz === 3) }), undefined);
    expect(none.shards[shardIdx(3, 3)]).toBe('root');
    expect(fifteen.shards[shardIdx(4, 4)]).toBe('cells');
  });

  it('holds the previous level until the wanted one is ready', () => {
    const before = activeLevels(grid, want, ready(), undefined);
    expect(before.shards[shardIdx(3, 3)]).toBe('cells');
    const moved = wantedLevels(grid, { x: 24, z: 24 }, LEVELS_V1);
    expect(moved.shards[shardIdx(3, 3)]).toBe('shard');
    const stuck = activeLevels(grid, moved, ready({ shardCoarse: (sx, sz) => !(sx === 3 && sz === 3) }), before);
    expect(stuck.shards[shardIdx(3, 3)]).toBe('cells');
    const stuckGone = activeLevels(grid, moved, ready({ shardCoarse: (sx, sz) => !(sx === 3 && sz === 3), cellCoarseTerrain: (x, z) => !(x === 12 && z === 12) }), before);
    expect(stuckGone.shards[shardIdx(3, 3)]).toBe('root');
  });

  it('a shard that wants cells shows its coarse layer, not the root, after a jump', () => {
    const root = { ...want, shards: want.shards.map(() => 'root' as const) };
    const notAll = ready({ cellCoarseTerrain: (x, z) => !(x === 16 && z === 16) });
    expect(activeLevels(grid, want, notAll, root).shards[shardIdx(4, 4)]).toBe('shard');
    expect(activeLevels(grid, want, ready({ ...notAll, shardCoarse: () => false }), root).shards[shardIdx(4, 4)]).toBe('root');
  });

  it('a shard that wants cells from shard stays on shard until all sixteen cells are ready', () => {
    const prev = { ...want, shards: want.shards.map(() => 'shard' as const) };
    const notAll = ready({ cellCoarseTerrain: (x, z) => !(x === 16 && z === 16) });
    expect(activeLevels(grid, want, notAll, prev).shards[shardIdx(4, 4)]).toBe('shard');
    expect(activeLevels(grid, want, ready({ ...notAll, shardCoarse: () => false }), prev).shards[shardIdx(4, 4)]).toBe('root');
  });

  it('a shard that wants the root takes it at once, with no hold', () => {
    const far = wantedLevels(grid, { x: 0, z: 0 }, LEVELS_V1);
    const i = shardIdx(7, 7);
    expect(far.shards[i]).toBe('root');
    for (const was of ['cells', 'shard'] as const) {
      const prev = { ...far, shards: far.shards.map(() => was) };
      expect(activeLevels(grid, far, ready(), prev).shards[i]).toBe('root');
    }
  });

  it('placements are the wanted state if ready, else coarse if ready, else none, whatever was previous', () => {
    const c = cellIndex(grid, 16, 16);
    const coarseWant = { ...want, placements: want.placements.map(() => 'coarse' as const) };
    expect(activeLevels(grid, coarseWant, ready({ cellPlacements: () => 'detail' }), undefined).placements[c]).toBe('coarse');
    expect(activeLevels(grid, want, ready({ cellPlacements: () => 'coarse' }), undefined).placements[c]).toBe('coarse');
    const prev = activeLevels(grid, want, ready(), undefined);
    expect(activeLevels(grid, want, ready({ cellPlacements: () => 'none' }), prev).placements[c]).toBe('none');
  });

  it('a cell refines to detail alone inside a refined shard', () => {
    const only = (x: number, z: number): boolean => x === 16 && z === 16;
    const a = activeLevels(grid, want, ready({ cellDetail: only }), undefined);
    expect(a.detail.filter(Boolean).length).toBe(1);
    expect(a.detail[cellIndex(grid, 16, 16)]).toBe(true);
    const b = activeLevels(grid, want, ready({ cellCoarseTerrain: (x, z) => !(x === 16 && z === 16) }), undefined);
    expect(b.shards[shardIdx(4, 4)]).toBe('shard');
    expect(b.detail[cellIndex(grid, 16, 16)]).toBe(false);
  });

  it('placements fall back to coarse, then to none', () => {
    const c = cellIndex(grid, 16, 16);
    const at = (s: PlacementState) => ready({ cellPlacements: () => s });
    expect(activeLevels(grid, want, at('detail'), undefined).placements[c]).toBe('detail');
    expect(activeLevels(grid, want, at('coarse'), undefined).placements[c]).toBe('coarse');
    expect(activeLevels(grid, want, at('none'), undefined).placements[c]).toBe('none');
    const prev = activeLevels(grid, want, at('detail'), undefined);
    expect(activeLevels(grid, want, at('none'), prev).placements[c]).toBe('none');
    const states: ShardState[] = activeLevels(grid, want, at('coarse'), undefined).shards;
    expect(states.length).toBe(64);
  });
});

const noMissing = { get: (sx: number, sz: number): CatalogShard | undefined => (sx === 0 && sz === 0 ? shard : undefined) };
const pol = (over: Partial<LevelPolicy>): LevelPolicy => ({ ...LEVELS_V1, ...over });

describe('wantedResources', () => {
  it('a texture wanted by a coarse and a detail placement is wanted at level 0', () => {
    // detail radius 0 at cell (0,0), coarse placements capped at 32 texels (level 2 for the 128 px textures)
    const p = pol({ detailRadiusCells: 0, cellRadiusShards: 0, coarseRadiusShards: 0, coarseAssetTexels: 32 });
    const { resources, missingShards } = wantedResources(world, catalog, noMissing, { x: 0, z: 0 }, p, true);
    expect(missingShards).toEqual([]);
    const cell = (x: number, z: number) => shard.cells.find((c) => c.x === x && c.z === z)!;
    const texturesOf = (layer: (typeof shard.cells)[number]['detail']): string[] =>
      layer.placements.flatMap((pl) => pl.materials.flatMap((m) => {
        const mat = shard.materials[m];
        return [mat.baseColor, mat.normal, mat.orm, mat.emissive, mat.light].filter((i): i is number => i !== undefined).map((i) => shard.resources[i].sha256);
      }));
    const inDetail = new Set(texturesOf(cell(0, 0).detail));
    const coarseOnly = [...new Set(texturesOf(cell(0, 1).coarse))].filter((s) => !inDetail.has(s));
    expect(inDetail.size).toBeGreaterThan(0);
    for (const s of inDetail) expect(resources.get(s)?.baseLevel).toBe(0);
    expect(coarseOnly.length).toBeGreaterThan(0);
    for (const s of coarseOnly) {
      const w = resources.get(s)!;
      expect(w.baseLevel).toBe(baseLevelFor(w.descriptor as TextureResource, 32, true));
      expect(w.baseLevel).toBe(2);
    }
  });

  it('caps coarse asset textures', () => {
    const levels = Array.from({ length: 11 }, (_, i) => ({ offset: 256 + i, bytes: 1, sha256: `${i}`.padStart(64, '0') }));
    const tex = {
      kind: 'texture', sha256: 'a'.repeat(64), bytes: 1, codec: 'ktx2-uastc', codecVersion: 1, width: 1024, height: 1024,
      supercompression: 'none', channels: 'rgb', transfer: 'srgb', role: 'baseColor', gutter: 0, levels,
    };
    const mesh = { kind: 'mesh', sha256: 'b'.repeat(64), bytes: 1, vertexCount: 1, vertexStride: 16, indexWidth: 16, lods: [{ indexCount: 3, errorMetres: 0 }] };
    const layer = { resources: [], placements: [{ entity: 1, mesh: 1, lod: 0, materials: [0], t: [0, 0, 0], r: [0, 0, 0, 1], s: 1 }] };
    const empty = { resources: [], placements: [] };
    const synth = {
      x: 0, z: 0, resources: [tex, mesh], materials: [{ baseColor: 0 }],
      coarse: empty, cells: [{ x: 0, z: 0, sim: { heightfield: 0 }, coarse: layer, detail: empty }],
    } as unknown as CatalogShard;
    const cat = { ...catalog, root: { resources: [], placements: [] } };
    const src = { get: () => synth };
    const far = wantedResources(world, cat, src, { x: 0, z: 0 }, pol({ detailRadiusCells: -1, cellRadiusShards: 0, coarseRadiusShards: 0 }), false);
    expect(far.resources.get(tex.sha256)?.baseLevel).toBe(2);
    const near = wantedResources(world, cat, src, { x: 0, z: 0 }, pol({ detailRadiusCells: 0, cellRadiusShards: 0, coarseRadiusShards: 0 }), false);
    expect(near.resources.get(tex.sha256)?.baseLevel).toBe(0);
  });

  it('lists a wanted shard the source does not hold', () => {
    const none = { get: () => undefined };
    const r = wantedResources(world, catalog, none, { x: 0, z: 0 }, LEVELS_V1, true);
    expect(r.missingShards).toEqual([{ x: 0, z: 0 }]);
  });

  it('terrain of a shard outside cellRadiusShards is not wanted, its coarse placements are', () => {
    // one-shard world: put the camera shard out of reach with a negative cell radius
    const p = pol({ detailRadiusCells: -1, cellRadiusShards: -1, coarseRadiusShards: 0 });
    const { resources } = wantedResources(world, catalog, noMissing, { x: 0, z: 0 }, p, true);
    const cellTerrain = shard.cells.map((c) => shard.resources[c.coarse.terrain!.heightfield].sha256);
    for (const s of cellTerrain) expect(resources.has(s)).toBe(false);
    const hasMesh = [...resources.values()].some((w) => w.descriptor.kind === 'mesh');
    expect(hasMesh).toBe(true);
  });
});
