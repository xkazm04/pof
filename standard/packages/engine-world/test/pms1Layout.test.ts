import { describe, expect, it } from 'vitest';
import { canonicalVertices, PMS1_FLAGS, PMS1_OFFSETS, pms1OffsetsOf, pms1Stride } from '../src/index.ts';
import { meshOf, shard } from './fixtureWorld.ts';

const indexOfStride = (stride: number): number => shard.resources.findIndex((r) => r.kind === 'mesh' && r.vertexStride === stride);

describe('pms1 layout', () => {
  it('finds the offsets of the stored attributes', () => {
    expect(pms1OffsetsOf(PMS1_FLAGS.normal | PMS1_FLAGS.uv0)).toEqual({ normal: 8, tangent: -1, uv0: 12, color0: -1 });
    expect(pms1OffsetsOf(15)).toEqual({ normal: PMS1_OFFSETS.normal, tangent: PMS1_OFFSETS.tangent, uv0: PMS1_OFFSETS.uv0, color0: PMS1_OFFSETS.color0 });
  });

  it('expands a stride-16 mesh to 24 bytes with default tangent and colour', async () => {
    const m = await meshOf(indexOfStride(16));
    expect(pms1Stride(m.header.flags)).toBe(16);
    const src = pms1OffsetsOf(m.header.flags);
    const out = canonicalVertices(m);
    const n = m.header.vertexCount;
    expect(out.length).toBe(n * 24);
    for (let v = 0; v < n; v++) {
      const s = v * 16;
      const d = v * 24;
      expect([...out.subarray(d, d + 8)]).toEqual([...m.vertices.subarray(s, s + 8)]);
      expect([...out.subarray(d + 12, d + 16)]).toEqual([127, 0, 0, 127]);
      expect([...out.subarray(d + 20, d + 24)]).toEqual([255, 255, 255, 255]);
      if (src.normal >= 0) expect([...out.subarray(d + 8, d + 12)]).toEqual([...m.vertices.subarray(s + src.normal, s + src.normal + 4)]);
      if (src.uv0 >= 0) expect([...out.subarray(d + 16, d + 20)]).toEqual([...m.vertices.subarray(s + src.uv0, s + src.uv0 + 4)]);
    }
  });

  it('returns the same bytes for a full-stride mesh', async () => {
    const m = await meshOf(indexOfStride(24));
    expect(canonicalVertices(m)).toBe(m.vertices);
  });
});
