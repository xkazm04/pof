import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodePms1, decodePms1Lod, PMS1_FLAGS, PMS1_MAGIC, pms1Stride, readPms1Header } from '../src/index.ts';

const pad4 = (n: number) => (n + 3) & ~3;

interface Build {
  flags?: number;
  vertexCount?: number;
  indices: number[][]; // per LOD
  ranges?: { first: number; count: number }[][];
  slots?: number;
}

/** A PMS1 blob built straight from MeshoptEncoder: vertex level 2 version 0, index codec. */
function build(b: Build): { bytes: Uint8Array; vertices: Uint8Array } {
  const flags = b.flags ?? PMS1_FLAGS.normal;
  const vc = b.vertexCount ?? 4;
  const stride = pms1Stride(flags);
  const slots = b.slots ?? 2;
  const vertices = new Uint8Array(vc * stride).map((_, i) => (i * 37 + 11) & 255);
  const vstream = MeshoptEncoder.encodeVertexBufferLevel(vertices, vc, stride, 2, 0);
  const width = flags & PMS1_FLAGS.index32 ? 4 : 2;
  const streams = b.indices.map((ix) => MeshoptEncoder.encodeIndexBuffer(new Uint8Array((width === 2 ? new Uint16Array(ix) : new Uint32Array(ix)).buffer), ix.length, width));
  const lodBytes = 16 + slots * 8;
  const total = 68 + lodBytes * b.indices.length + pad4(vstream.length) + streams.reduce((n, s) => n + pad4(s.length), 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, PMS1_MAGIC, true);
  dv.setUint32(4, flags, true);
  dv.setUint32(8, vc, true);
  dv.setUint32(12, b.indices.length, true);
  dv.setUint32(16, slots, true);
  dv.setUint32(20, vstream.length, true);
  [1, 2, 3, 4, 5, 6, 0.5, 0.25, 8, 9].forEach((v, i) => dv.setFloat32(24 + i * 4, v, true));
  let at = 68;
  b.indices.forEach((ix, l) => {
    dv.setUint32(at, ix.length, true);
    dv.setUint32(at + 4, streams[l].length, true);
    dv.setFloat32(at + 8, l * 0.5, true);
    const ranges = b.ranges?.[l] ?? [{ first: 0, count: 3 }, { first: 3, count: ix.length - 3 }];
    ranges.forEach((r, s) => { dv.setUint32(at + 16 + s * 8, r.first, true); dv.setUint32(at + 20 + s * 8, r.count, true); });
    at += lodBytes;
  });
  out.set(vstream, at);
  at += pad4(vstream.length);
  for (const s of streams) { out.set(s, at); at += pad4(s.length); }
  return { bytes: out, vertices };
}

const QUAD = [[0, 1, 2, 0, 2, 3], [0, 1, 2]];
const reason = async (b: Uint8Array, limits?: Parameters<typeof decodePms1>[1]) => { const r = await decodePms1(b, limits); return r.ok ? 'ok' : r.reason; };

beforeAll(async () => { await MeshoptEncoder.ready; });

describe('PMS1', () => {
  it('derives the stride from the flags', () => {
    expect(pms1Stride(0)).toBe(8);
    expect(pms1Stride(15)).toBe(24);
  });

  it('round trips vertices and both LODs', async () => {
    const { bytes, vertices } = build({ indices: QUAD });
    const h = readPms1Header(bytes);
    expect(h.ok && h.value.vertexStride).toBe(12);
    const r = await decodePms1(bytes);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.vertices).toEqual(vertices);
    expect(r.value.indices.map((i) => [...i])).toEqual(QUAD);
    expect(r.value.header.lods[1].errorMetres).toBe(0.5);
    expect(r.value.header.positionScale).toEqual([4, 5, 6]);
  });

  it('round trips 32-bit indices and an empty slot range', async () => {
    const { bytes } = build({ flags: PMS1_FLAGS.index32 | 15, indices: [[0, 1, 2]], ranges: [[{ first: 0, count: 3 }, { first: 3, count: 0 }]] });
    const r = await decodePms1(bytes);
    expect(r.ok && r.value.indices[0] instanceof Uint32Array).toBe(true);
  });

  it('decodes one LOD', async () => {
    const { bytes, vertices } = build({ indices: QUAD });
    const r = await decodePms1Lod(bytes, 1);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.indices.length).toBe(1);
      expect([...r.value.indices[0]]).toEqual([0, 1, 2]);
      expect(r.value.vertices).toEqual(vertices);
    }
    await expect(decodePms1Lod(bytes, 2)).rejects.toBeInstanceOf(RangeError);
  });

  it('writes the codec first bytes the decoder requires', () => {
    const v = MeshoptEncoder.encodeVertexBufferLevel(new Uint8Array(32), 4, 8, 2, 0);
    expect(v[0]).toBe(0xa0);
  });

  it('refuses bad blobs with a named reason', async () => {
    const { bytes } = build({ indices: QUAD });
    const mut = (f: (dv: DataView) => void) => { const b = bytes.slice(); f(new DataView(b.buffer)); return b; };
    expect(await reason(bytes.subarray(0, 40))).toBe('truncated');
    expect(await reason(bytes.subarray(0, bytes.length - 4))).toBe('truncated');
    expect(await reason(mut((dv) => dv.setUint32(0, 1, true)))).toBe('bad-magic');
    expect(await reason(mut((dv) => dv.setUint32(64, 1, true)))).toBe('bad-reserved');
    expect(await reason(mut((dv) => dv.setUint32(4, 32, true)))).toBe('bad-flags');
    expect(await reason(mut((dv) => dv.setUint32(8, 0, true)))).toBe('bad-value');
    expect(await reason(mut((dv) => dv.setFloat32(24, Infinity, true)))).toBe('bad-value');
    expect(await reason(mut((dv) => dv.setFloat32(68 + 8, -1, true)))).toBe('bad-value');
    expect(await reason(new Uint8Array([...bytes, 0, 0, 0, 0]))).toBe('bad-length');
    const header = bytes.slice(0, 68);
    new DataView(header.buffer).setUint32(8, 16_777_217, true);
    expect(await reason(header)).toBe('too-large');
    expect(await reason(bytes, { maxVertices: 3, maxIndices: 100, maxSamples: 10, maxBytes: 1e6 })).toBe('too-large');
    expect(await reason(bytes, { maxVertices: 100, maxIndices: 4, maxSamples: 10, maxBytes: 1e6 })).toBe('too-large');
  });

  it('refuses a stream that is not the pinned codec', async () => {
    const { bytes } = build({ indices: QUAD });
    const vertexStart = 68 + 2 * 32;
    const v = bytes.slice(); v[vertexStart] = 0xa1;
    expect(await reason(v)).toBe('bad-codec');
    const i = bytes.slice(); i[vertexStart + pad4(new DataView(bytes.buffer).getUint32(20, true))] = 0xe0;
    expect(await reason(i)).toBe('bad-codec');
  });

  it('refuses slot ranges that do not cover indexCount', async () => {
    expect(await reason(build({ indices: QUAD, ranges: [[{ first: 0, count: 3 }, { first: 3, count: 0 }], [{ first: 0, count: 3 }, { first: 3, count: 0 }]] }).bytes)).toBe('bad-length');
    expect(await reason(build({ indices: QUAD, ranges: [[{ first: 0, count: 3 }, { first: 4, count: 2 }], [{ first: 0, count: 3 }, { first: 3, count: 0 }]] }).bytes)).toBe('bad-length');
  });

  it('refuses an index at or past vertexCount', async () => {
    const { bytes } = build({ indices: [[0, 1, 2, 0, 2, 4]] });
    expect(await reason(bytes)).toBe('bad-value');
  });
});

describe('PMS1 check order and checked lengths', () => {
  it('refuses a vertexBytes that wraps 32 bits as truncated', async () => {
    const { bytes } = build({ indices: [[0, 1, 2]], slots: 1, ranges: [[{ first: 0, count: 3 }]] });
    const b = bytes.slice();
    new DataView(b.buffer).setUint32(20, 0xffffffff, true);
    expect(await reason(b)).toBe('truncated');
  });

  it('reports a later LOD reserved word before an earlier LOD range error', async () => {
    const { bytes } = build({ indices: QUAD, ranges: [[{ first: 0, count: 3 }, { first: 3, count: 0 }], [{ first: 0, count: 3 }, { first: 3, count: 0 }]] });
    const b = bytes.slice();
    new DataView(b.buffer).setUint32(68 + 32 + 12, 1, true);
    expect(await reason(b)).toBe('bad-reserved');
  });
});
