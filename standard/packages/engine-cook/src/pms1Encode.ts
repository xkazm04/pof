import type { MeshResource } from '@pof-std/contracts';
import { PMS1_FLAGS, PMS1_MAGIC, pms1Stride } from '@pof-std/engine-world';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import type { PreparedMesh } from './meshStages.ts';

export const PMS1_CODEC_VERSION = 1;

export type MeshDescriptor = Omit<MeshResource, 'sha256' | 'bytes'>;

const HEADER_BYTES = 68;
const LOD_FIXED_BYTES = 16;
const MAX_VERTICES = 16_777_216;

const f32 = new Float32Array(1);
const f32Bits = new Uint32Array(f32.buffer);

/** The float32 next to `f` (itself a float32) in direction `dir`. */
function f32Step(f: number, dir: 1 | -1): number {
  if (f === 0) { f32Bits[0] = dir > 0 ? 1 : 0x80000001; return f32[0]; }
  f32[0] = f;
  f32Bits[0] += (f > 0) === (dir > 0) ? 1 : -1;
  return f32[0];
}
const f32Down = (x: number): number => { const f = Math.fround(x); return f > x ? f32Step(f, -1) : f; };
const f32Up = (x: number): number => { const f = Math.fround(x); return f < x ? f32Step(f, 1) : f; };

/**
 * The float32 offset and scale that bracket [min, max]: offset <= min and offset + scale >= max, so every
 * value quantises without clamping. Decoding is `offset + q / 65535 * scale`. Scale is 0 for zero extent.
 */
function frame(values: ArrayLike<number>, comps: number, axis: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (let i = axis; i < values.length; i += comps) { const v = values[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const offset = f32Down(lo);
  return [offset, hi > offset ? f32Up(hi - offset) : 0];
}
const unorm16 = (v: number, offset: number, scale: number): number => (scale > 0 ? Math.min(65535, Math.max(0, Math.round(((v - offset) / scale) * 65535))) : 0);
const snorm8 = (v: number): number => Math.min(127, Math.max(-127, Math.round(v * 127)));
const pad4 = (n: number): number => n + ((4 - (n % 4)) % 4);

function validate(m: PreparedMesh): void {
  const n = m.vertexCount;
  const bad = (what: string): never => { throw new RangeError(`encodePms1 ${m.name}: ${what}`); };
  if (!Number.isInteger(n) || n < 1 || n > MAX_VERTICES) bad(`vertexCount ${n} is outside 1..${MAX_VERTICES}`);
  if (m.positions.length !== n * 3) bad('positions length does not match vertexCount');
  const has = (flag: number, a: ArrayLike<number> | undefined, comps: number, name: string): void => {
    if (((m.flags & flag) !== 0) !== (a !== undefined)) bad(`flag ${name} disagrees with the ${name} array`);
    if (a !== undefined && a.length !== n * comps) bad(`${name} length does not match vertexCount`);
  };
  has(PMS1_FLAGS.normal, m.normals, 3, 'normal');
  has(PMS1_FLAGS.tangent, m.tangents, 4, 'tangent');
  has(PMS1_FLAGS.uv0, m.uvs, 2, 'uv0');
  has(PMS1_FLAGS.color0, m.colors, 4, 'color0');
  if (m.slots.length === 0) bad('no slots');
  if (m.lods.length === 0) bad('no LODs');
  m.lods.forEach((l, k) => {
    if (l.ranges.length !== m.slots.length) bad(`LOD ${k} has ${l.ranges.length} ranges for ${m.slots.length} slots`);
    let next = 0;
    for (const r of l.ranges) {
      if (r.first !== next || r.count % 3 !== 0) bad(`LOD ${k} ranges are not contiguous whole triangles`);
      next += r.count;
    }
    if (next !== l.indices.length || next === 0) bad(`LOD ${k} ranges cover ${next} of ${l.indices.length} indices`);
    if (!Number.isFinite(l.errorMetres) || l.errorMetres < 0) bad(`LOD ${k} errorMetres ${l.errorMetres}`);
    for (const i of l.indices) if (i >= n) bad(`LOD ${k} index ${i} is not below vertexCount ${n}`);
  });
}

/** Encodes a prepared mesh as a PMS1 blob (the layout `decodePms1` reads) and the catalog descriptor of it. */
export async function encodePms1(m: PreparedMesh): Promise<{ bytes: Uint8Array; descriptor: MeshDescriptor }> {
  validate(m);
  await MeshoptEncoder.ready;
  const n = m.vertexCount;
  const flags = (m.flags & ~PMS1_FLAGS.index32) | (n > 65535 ? PMS1_FLAGS.index32 : 0);
  const stride = pms1Stride(flags);
  const pos = [0, 1, 2].map((a) => frame(m.positions, 3, a));
  const uv = m.uvs ? [0, 1].map((a) => frame(m.uvs!, 2, a)) : [[0, 0], [0, 0]];

  const vertices = new Uint8Array(n * stride);
  const dv = new DataView(vertices.buffer);
  for (let v = 0; v < n; v++) {
    let o = v * stride;
    for (let a = 0; a < 3; a++) dv.setUint16(o + a * 2, unorm16(m.positions[v * 3 + a], pos[a][0], pos[a][1]), true);
    o += 8; // the fourth u16 stays 0
    if (m.normals) { for (let a = 0; a < 3; a++) dv.setInt8(o + a, snorm8(m.normals[v * 3 + a])); o += 4; }
    if (m.tangents) {
      for (let a = 0; a < 3; a++) dv.setInt8(o + a, snorm8(m.tangents[v * 4 + a]));
      dv.setInt8(o + 3, m.tangents[v * 4 + 3] < 0 ? -127 : 127);
      o += 4;
    }
    if (m.uvs) { for (let a = 0; a < 2; a++) dv.setUint16(o + a * 2, unorm16(m.uvs[v * 2 + a], uv[a][0], uv[a][1]), true); o += 4; }
    if (m.colors) vertices.set(m.colors.subarray(v * 4, v * 4 + 4), o);
  }
  const vstream = MeshoptEncoder.encodeVertexBufferLevel(vertices, n, stride, 2, 0);
  const width = n > 65535 ? 4 : 2;
  const istreams = m.lods.map((l) => {
    const typed = width === 4 ? new Uint32Array(l.indices) : new Uint16Array(l.indices);
    return MeshoptEncoder.encodeIndexBuffer(new Uint8Array(typed.buffer), l.indices.length, width);
  });

  const lodBytes = LOD_FIXED_BYTES + m.slots.length * 8;
  const total = HEADER_BYTES + lodBytes * m.lods.length + pad4(vstream.length) + istreams.reduce((s, b) => s + pad4(b.length), 0);
  const bytes = new Uint8Array(total);
  const out = new DataView(bytes.buffer);
  out.setUint32(0, PMS1_MAGIC, true);
  out.setUint32(4, flags, true);
  out.setUint32(8, n, true);
  out.setUint32(12, m.lods.length, true);
  out.setUint32(16, m.slots.length, true);
  out.setUint32(20, vstream.length, true);
  [pos[0][0], pos[1][0], pos[2][0], pos[0][1], pos[1][1], pos[2][1], uv[0][0], uv[1][0], uv[0][1], uv[1][1]].forEach((x, i) => out.setFloat32(24 + i * 4, x, true));
  // 64: reserved, 0
  let at = HEADER_BYTES;
  m.lods.forEach((l, k) => {
    out.setUint32(at, l.indices.length, true);
    out.setUint32(at + 4, istreams[k].length, true);
    out.setFloat32(at + 8, l.errorMetres, true);
    l.ranges.forEach((r, s) => { out.setUint32(at + LOD_FIXED_BYTES + s * 8, r.first, true); out.setUint32(at + LOD_FIXED_BYTES + s * 8 + 4, r.count, true); });
    at += lodBytes;
  });
  bytes.set(vstream, at);
  at += pad4(vstream.length);
  for (const s of istreams) { bytes.set(s, at); at += pad4(s.length); }

  const attributes: MeshDescriptor['attributes'] = [];
  if (m.normals) attributes.push('normal');
  if (m.tangents) attributes.push('tangent');
  if (m.uvs) attributes.push('uv0');
  if (m.colors) attributes.push('color0');
  const descriptor: MeshDescriptor = {
    kind: 'mesh',
    codec: 'pms1',
    codecVersion: PMS1_CODEC_VERSION,
    vertexCount: n,
    vertexStride: stride,
    attributes,
    indexWidth: width === 4 ? 32 : 16,
    slots: [...m.slots],
    // the float32 the blob stores, so the descriptor and the decoded header agree exactly
    lods: m.lods.map((l) => ({ indexCount: l.indices.length, errorMetres: Math.fround(l.errorMetres) })),
    min: [...m.min],
    max: [...m.max],
  };
  return { bytes, descriptor };
}
