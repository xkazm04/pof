import type { MeshResource } from '@pof-std/contracts';
import { decodePms1, PMS1_FLAGS, pms1Stride, type DecodedMesh } from '@pof-std/engine-world';
import { describe, expect, it } from 'vitest';
import { createGateLog, encodePms1, PMS1_CODEC_VERSION, prepareMesh, type PreparedMesh } from '../src/index.ts';

/** A deterministic mesh of `n` vertices (n >= 3): scattered positions, one triangle per three vertices plus a closing one. */
function sample(n: number, opts: { uvs?: [number, number]; colors?: boolean; tangents?: boolean } = {}): PreparedMesh {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const positions = new Float32Array(n * 3).map((_, i) => (i % 3 === 0 ? -3 + rnd() * 10 : i % 3 === 1 ? 0.25 + rnd() * 2 : -40 + rnd() * 80));
  const normals = new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0));
  const indices: number[] = [];
  for (let t = 0; t + 2 < n; t += 3) indices.push(t, t + 1, t + 2);
  indices.push(n - 3, n - 2, n - 1);
  let flags = PMS1_FLAGS.normal;
  const m: PreparedMesh = {
    name: 's', slots: ['a'], flags, vertexCount: n, positions, normals,
    lods: [{ errorMetres: 0, indices: new Uint32Array(indices), ranges: [{ first: 0, count: indices.length }] }],
    min: [0, 0, 0], max: [0, 0, 0],
  };
  for (let a = 0; a < 3; a++) {
    m.min[a] = positions.filter((_, i) => i % 3 === a).reduce((x, y) => Math.min(x, y), Infinity);
    m.max[a] = positions.filter((_, i) => i % 3 === a).reduce((x, y) => Math.max(x, y), -Infinity);
  }
  if (opts.tangents) {
    m.tangents = new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : i % 4 === 3 ? (Math.floor(i / 4) % 2 ? -1 : 1) : 0));
    flags |= PMS1_FLAGS.tangent;
  }
  if (opts.uvs) {
    const [lo, hi] = opts.uvs;
    m.uvs = new Float32Array(n * 2).map((_, i) => (i < 2 ? (i === 0 ? lo : hi) : i < 4 ? (i === 2 ? hi : lo) : lo + rnd() * (hi - lo)));
    flags |= PMS1_FLAGS.uv0;
  }
  if (opts.colors) {
    m.colors = new Uint8Array(n * 4).map((_, i) => [255, 128, 0, 255][i % 4]);
    flags |= PMS1_FLAGS.color0;
  }
  m.flags = flags;
  return m;
}

async function decoded(m: PreparedMesh): Promise<{ d: DecodedMesh; descriptor: Omit<MeshResource, 'sha256' | 'bytes'>; bytes: Uint8Array }> {
  const { bytes, descriptor } = await encodePms1(m);
  const r = await decodePms1(bytes);
  if (!r.ok) throw new Error(`${r.reason}: ${r.detail}`);
  return { d: r.value, descriptor, bytes };
}

const dvOf = (d: DecodedMesh) => new DataView(d.vertices.buffer, d.vertices.byteOffset, d.vertices.byteLength);

describe('encodePms1', () => {
  it('round trips positions within half a quantisation step', async () => {
    const m = sample(999);
    const { d } = await decoded(m);
    const { positionOffset: off, positionScale: scale, vertexStride: stride } = d.header;
    const dv = dvOf(d);
    for (let v = 0; v < m.vertexCount; v++) {
      for (let a = 0; a < 3; a++) {
        const p = off[a] + (dv.getUint16(v * stride + a * 2, true) / 65535) * scale[a];
        expect(Math.abs(p - m.positions[v * 3 + a])).toBeLessThanOrEqual(scale[a] / 65535 / 2 + 1e-9);
      }
      expect(dv.getUint16(v * stride + 6, true)).toBe(0);
    }
    expect([...d.indices[0]]).toEqual([...m.lods[0].indices]);
  });

  it('writes scale 0 for an axis of zero extent', async () => {
    const m = sample(30);
    for (let v = 0; v < 30; v++) m.positions[v * 3 + 1] = 2.5;
    m.min[1] = m.max[1] = 2.5;
    const { d } = await decoded(m);
    expect(d.header.positionScale[1]).toBe(0);
    expect(d.header.positionOffset[1]).toBe(2.5);
  });

  it('keeps UVs outside 0..1 within 4 / 65535', async () => {
    const m = sample(300, { uvs: [-1.5, 2.5] });
    const { d } = await decoded(m);
    const { uvOffset, uvScale, vertexStride: stride } = d.header;
    expect(uvOffset[0]).toBeCloseTo(-1.5, 6);
    expect(uvScale[0]).toBeCloseTo(4, 6);
    const dv = dvOf(d);
    let outside = 0;
    for (let v = 0; v < m.vertexCount; v++) {
      for (let a = 0; a < 2; a++) {
        const uv = uvOffset[a] + (dv.getUint16(v * stride + 12 + a * 2, true) / 65535) * uvScale[a];
        expect(Math.abs(uv - m.uvs![v * 2 + a])).toBeLessThanOrEqual(4 / 65535);
        if (uv < 0 || uv > 1) outside++;
      }
    }
    expect(outside).toBeGreaterThan(100);
  });

  it('keeps a vertex colour exactly, and normals and tangents as snorm8', async () => {
    const m = sample(30, { colors: true, tangents: true, uvs: [0, 1] });
    const { d } = await decoded(m);
    const stride = d.header.vertexStride;
    expect(stride).toBe(24);
    for (let v = 0; v < 30; v++) {
      expect([...d.vertices.subarray(v * stride + 20, v * stride + 24)]).toEqual([255, 128, 0, 255]);
      const s = new Int8Array(d.vertices.buffer, d.vertices.byteOffset + v * stride + 8, 8);
      expect([...s]).toEqual([0, 127, 0, 0, 127, 0, 0, v % 2 ? -127 : 127]);
    }
  });

  it('sets index32 above 65,535 vertices only', async () => {
    const big = await decoded(sample(70_000));
    expect(big.d.header.flags & PMS1_FLAGS.index32).toBe(PMS1_FLAGS.index32);
    expect(big.d.indices[0]).toBeInstanceOf(Uint32Array);
    expect(big.descriptor.indexWidth).toBe(32);
    expect([...big.d.indices[0]].reduce((x, y) => Math.max(x, y), 0)).toBe(69_999);
    const edge = await decoded(sample(65_535));
    expect(edge.d.header.flags & PMS1_FLAGS.index32).toBe(0);
    expect(edge.d.indices[0]).toBeInstanceOf(Uint16Array);
    expect(edge.descriptor.indexWidth).toBe(16);
  });

  it('describes what it wrote', async () => {
    const m = await prepareMesh(
      { name: 'q', primitives: [
        { slot: 'wall', positions: new Float32Array([0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0]), uvs: new Float32Array([0, 0, 0, 1, 1, 1, 1, 0]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) },
        { slot: 'roof', positions: new Float32Array([0, 1, 0, 0, 1, 1, 1, 1, 1]), indices: new Uint32Array([0, 1, 2]), colors: new Float32Array(12).fill(1) },
      ] },
      { lodErrorsMetres: [0], maxEdgeMetres: 10, wantTangents: true, keepColor: true }, createGateLog(),
    );
    const { d, descriptor, bytes } = await decoded(m!);
    const h = d.header;
    expect(descriptor.kind).toBe('mesh');
    expect(descriptor.codec).toBe('pms1');
    expect(descriptor.codecVersion).toBe(PMS1_CODEC_VERSION);
    expect(descriptor.vertexCount).toBe(h.vertexCount);
    expect(descriptor.vertexStride).toBe(pms1Stride(h.flags));
    expect(descriptor.vertexStride).toBe(h.vertexStride);
    expect(descriptor.attributes).toEqual(['normal', 'tangent', 'uv0', 'color0']);
    expect(descriptor.indexWidth).toBe(16);
    expect(descriptor.slots).toEqual(['wall', 'roof']);
    expect(descriptor.slots.length).toBe(h.slotCount);
    expect(descriptor.lods.map((l) => l.indexCount)).toEqual(h.lods.map((l) => l.indexCount));
    expect(descriptor.lods.map((l) => Math.fround(l.errorMetres))).toEqual(h.lods.map((l) => l.errorMetres));
    expect(descriptor.min).toEqual(m!.min);
    expect(descriptor.max).toEqual(m!.max);
    expect(descriptor.min).toEqual([0, 0, 0]);
    expect(descriptor.max).toEqual([1, 1, 1]);
    expect(bytes.length % 4).toBe(0);
    expect(Object.keys(descriptor).sort()).toEqual(['attributes', 'codec', 'codecVersion', 'indexWidth', 'kind', 'lods', 'max', 'min', 'slots', 'vertexCount', 'vertexStride']);
  });

  it('lists only the attributes present', async () => {
    const { descriptor } = await decoded(sample(9));
    expect(descriptor.attributes).toEqual(['normal']);
    expect(descriptor.vertexStride).toBe(12);
  });

  it('gives identical bytes for the same mesh', async () => {
    const m = sample(5000, { uvs: [0, 1], colors: true });
    const a = await encodePms1(m);
    const b = await encodePms1(m);
    expect(Buffer.from(a.bytes).equals(Buffer.from(b.bytes))).toBe(true);
  });
});
