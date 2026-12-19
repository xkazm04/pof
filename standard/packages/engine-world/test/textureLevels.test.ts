import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ResourceDescriptor, TextureResource } from '@pof-std/contracts';
import { describe, expect, it } from 'vitest';
import { baseLevelFor, decodePms1, DEFAULT_LIMITS, levelSize, limitsFor, residentTextureBytes, suffixRange } from '../src/index.ts';
import { blob, shard } from './fixtureWorld.ts';

const quad16 = (JSON.parse(readFileSync(fileURLToPath(new URL('../../engine-stream/test/fixtures/textures/fixtures.json', import.meta.url)), 'utf8')) as { quad16: { descriptor: TextureResource } }).quad16.descriptor;

function tex(width: number, height: number, levels = 11): TextureResource {
  return { ...quad16, width, height, levels: Array.from({ length: levels }, (_, i) => ({ offset: i, bytes: 1, sha256: quad16.levels[0].sha256 })) };
}

describe('texture levels', () => {
  it('levelSize halves down to 1', () => {
    expect(levelSize(1296, 1296, 5)).toEqual({ width: 40, height: 40 });
    expect(levelSize(4, 4, 3)).toEqual({ width: 1, height: 1 });
  });

  it('baseLevelFor', () => {
    expect(baseLevelFor(tex(1296, 1296), 256, true)).toBe(5);
    expect(baseLevelFor(tex(1296, 1296), 256, false)).toBe(3);
    expect(baseLevelFor(tex(1024, 1024), 256, true)).toBe(2);
    expect(baseLevelFor(tex(1040, 1040), 260, true)).toBe(2);
    expect(baseLevelFor(tex(1040, 1040), 256, true)).toBe(5);
    expect(baseLevelFor(tex(36, 36, 6), 32, true)).toBe(3);
    expect(baseLevelFor(tex(1296, 1296), undefined, true)).toBe(0);
  });

  it('falls back to the coarsest legal level when nothing fits the cap', () => {
    expect(baseLevelFor(quad16, 1, true)).toBe(2);
    expect(baseLevelFor(quad16, 1, false)).toBe(4);
  });

  it('suffixRange covers levels base..last as one range', () => {
    expect(suffixRange(quad16, 1)).toEqual({ offset: 356, bytes: 148 });
    expect(suffixRange(quad16, 0)).toEqual({ offset: 356, bytes: 217 });
  });

  it('suffixRange answers undefined when another level or a gap is in the way', () => {
    const l = quad16.levels;
    const inside = { ...quad16, levels: [{ ...l[0], offset: 400, bytes: 10 }, l[1], l[2], l[3], l[4]] };
    expect(suffixRange(inside, 1)).toBeUndefined();
    const gap = { ...quad16, levels: [l[0], l[1], l[2], l[3], { ...l[4], offset: 300 }] };
    expect(suffixRange(gap, 1)).toBeUndefined();
    const padded = { ...quad16, levels: [l[0], l[1], l[2], l[3], { ...l[4], offset: 350 }] };
    expect(suffixRange(padded, 3)).toEqual({ offset: 350, bytes: 56 });
  });

  it('residentTextureBytes', () => {
    let expected = 0;
    for (let i = 0; i < 11; i++) {
      const s = levelSize(1296, 1296, i);
      expected += Math.ceil(s.width / 4) * Math.ceil(s.height / 4) * 16;
    }
    expect(residentTextureBytes(tex(1296, 1296), 0, true)).toBe(expected);
    expect(residentTextureBytes(tex(16, 16, 5), 3, false)).toBe(2 * 2 * 4 + 1 * 4);
  });
});

describe('limitsFor', () => {
  const byKind = (k: ResourceDescriptor['kind']): ResourceDescriptor => shard.resources.find((r) => r.kind === k) as ResourceDescriptor;
  it('a mesh descriptor', () => {
    const d = shard.resources.find((r) => r.kind === 'mesh' && r.lods.length >= 2);
    if (d?.kind !== 'mesh') throw new Error('no mesh with two LODs');
    const maxBytes = Math.max(d.bytes, d.vertexCount * d.vertexStride, Math.max(...d.lods.map((x) => x.indexCount)) * (d.indexWidth / 8));
    expect(limitsFor(d)).toEqual({ ...DEFAULT_LIMITS, maxVertices: d.vertexCount, maxIndices: d.lods.reduce((n, x) => n + x.indexCount, 0), maxBytes });
  });
  it('lets every mesh of the miniature world decode, the building among them, whose vertices decode larger than its blob', async () => {
    const meshes = shard.resources.filter((r) => r.kind === 'mesh');
    const building = meshes.reduce((a, b) => (b.max[0] - b.min[0] > a.max[0] - a.min[0] ? b : a));
    expect(building.vertexCount * building.vertexStride).toBeGreaterThan(building.bytes);
    for (const d of meshes) {
      const r = await decodePms1(blob(d), limitsFor(d));
      expect(r.ok, r.ok ? '' : `${d.sha256}: ${r.reason} ${r.detail}`).toBe(true);
    }
  });
  it('a heightfield and a texture descriptor', () => {
    const h = byKind('heightfield');
    if (h.kind !== 'heightfield') throw new Error('unreachable');
    expect(limitsFor(h)).toEqual({ ...DEFAULT_LIMITS, maxSamples: h.samples, maxBytes: h.bytes });
    const t = byKind('texture');
    expect(limitsFor(t)).toEqual({ ...DEFAULT_LIMITS, maxBytes: t.bytes });
  });
});
