import { MeshoptDecoder } from 'meshoptimizer/decoder';
import type { BlobReason, BlobResult, DecodeLimits } from './blob.ts';
import { DEFAULT_LIMITS } from './blob.ts';
import { checkedAdd, checkedMul } from './checked.ts';

export const PMS1_MAGIC = 0x31534d50; // 'PMS1'
export const PMS1_FLAGS = { normal: 1, tangent: 2, uv0: 4, color0: 8, index32: 16 } as const;
const KNOWN_FLAGS = 31;
const HEADER_BYTES = 68;
const LOD_FIXED_BYTES = 16;
const VERTEX_CODEC_FIRST_BYTE = 0xa0; // meshopt vertex codec, version 0
const INDEX_CODEC_FIRST_BYTE = 0xe1; // meshopt index codec, version 1

export interface Pms1Header {
  flags: number;
  vertexCount: number;
  /** Derived from the flags with pms1Stride; not stored in the file. */
  vertexStride: number;
  lodCount: number;
  slotCount: number;
  positionOffset: [number, number, number];
  positionScale: [number, number, number];
  uvOffset: [number, number];
  uvScale: [number, number];
  lods: { indexCount: number; errorMetres: number; ranges: { first: number; count: number }[] }[];
}

export interface DecodedMesh {
  header: Pms1Header;
  /** Canonical interleaved vertices, uploaded as they are. */
  vertices: Uint8Array;
  indices: (Uint16Array | Uint32Array)[];
}

/** Bytes per vertex: position u16x4 (8), normal i8x4 (4), tangent i8x4 (4), uv0 u16x2 (4), color0 u8x4 (4). */
export function pms1Stride(flags: number): number {
  return 8 + (flags & PMS1_FLAGS.normal ? 4 : 0) + (flags & PMS1_FLAGS.tangent ? 4 : 0) + (flags & PMS1_FLAGS.uv0 ? 4 : 0) + (flags & PMS1_FLAGS.color0 ? 4 : 0);
}

/** Layout of the streams, as stored. A stream's declared length is unpadded; it occupies the next multiple of 4 bytes. */
interface Layout {
  header: Pms1Header;
  vertexStart: number;
  vertexBytes: number;
  indexStarts: number[];
  indexBytes: number[];
  indexWidth: 2 | 4;
}

type Fail = { ok: false; reason: BlobReason; detail: string };
const fail = (reason: BlobReason, detail: string): Fail => ({ ok: false, reason, detail });
/** Rounds up to a multiple of 4 without 32-bit wraparound; undefined when not a safe integer. */
const pad4 = (n: number): number | undefined => { const p = checkedAdd(n, 3); return p === undefined ? undefined : p - (p % 4); };

function parse(bytes: Uint8Array, limits: DecodeLimits): { ok: true; value: Layout } | Fail {
  if (bytes.length < HEADER_BYTES) return fail('truncated', `${bytes.length} bytes is shorter than the ${HEADER_BYTES}-byte header`);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (at: number): number => dv.getUint32(at, true);
  const f32 = (at: number): number => dv.getFloat32(at, true);
  if (u32(0) !== PMS1_MAGIC) return fail('bad-magic', 'not a PMS1 blob');
  if (u32(64) !== 0) return fail('bad-reserved', 'header reserved word is not 0');
  const flags = u32(4);
  if ((flags & ~KNOWN_FLAGS) !== 0) return fail('bad-flags', `flags 0x${flags.toString(16)} set unknown bits`);
  const vertexCount = u32(8);
  const lodCount = u32(12);
  const slotCount = u32(16);
  const vertexBytes = u32(20);
  if (vertexCount === 0) return fail('bad-value', 'vertexCount is 0');
  if (lodCount === 0) return fail('bad-value', 'lodCount is 0');
  if (slotCount === 0) return fail('bad-value', 'slotCount is 0');
  const vec = (at: number, n: number): number[] => Array.from({ length: n }, (_, i) => f32(at + i * 4));
  const positionOffset = vec(24, 3) as [number, number, number];
  const positionScale = vec(36, 3) as [number, number, number];
  const uvOffset = vec(48, 2) as [number, number];
  const uvScale = vec(56, 2) as [number, number];
  for (const v of [...positionOffset, ...positionScale, ...uvOffset, ...uvScale]) {
    if (!Number.isFinite(v)) return fail('bad-value', 'a position or UV offset or scale is not finite');
  }
  if (bytes.length > limits.maxBytes) return fail('too-large', `${bytes.length} bytes exceeds the limit ${limits.maxBytes}`);
  if (vertexCount > limits.maxVertices) return fail('too-large', `vertexCount ${vertexCount} exceeds the limit ${limits.maxVertices}`);
  const vertexStride = pms1Stride(flags);
  const decodedVertexBytes = checkedMul(vertexCount, vertexStride);
  if (decodedVertexBytes === undefined || decodedVertexBytes > limits.maxBytes) {
    return fail('too-large', `decoded vertices exceed the ${limits.maxBytes}-byte limit`);
  }
  const slotBytes = checkedMul(slotCount, 8);
  const lodBytes = slotBytes === undefined ? undefined : checkedAdd(LOD_FIXED_BYTES, slotBytes);
  const tableBytes = lodBytes === undefined ? undefined : checkedMul(lodCount, lodBytes);
  const tableEnd = tableBytes === undefined ? undefined : checkedAdd(HEADER_BYTES, tableBytes);
  if (lodBytes === undefined || tableEnd === undefined || tableEnd > bytes.length) {
    return fail('truncated', `the LOD table of ${lodCount} LODs x ${slotCount} slots does not fit in ${bytes.length} bytes`);
  }
  const indexWidth: 2 | 4 = flags & PMS1_FLAGS.index32 ? 4 : 2;
  const lodAt = (l: number): number => HEADER_BYTES + l * lodBytes;
  for (let l = 0; l < lodCount; l++) {
    if (u32(lodAt(l) + 12) !== 0) return fail('bad-reserved', `LOD ${l} reserved word is not 0`);
  }
  for (let l = 0; l < lodCount; l++) {
    const errorMetres = f32(lodAt(l) + 8);
    if (!Number.isFinite(errorMetres) || errorMetres < 0) return fail('bad-value', `LOD ${l} errorMetres ${errorMetres} is not a finite non-negative number`);
  }
  for (let l = 0; l < lodCount; l++) {
    const indexCount = u32(lodAt(l));
    if (indexCount > limits.maxIndices) return fail('too-large', `LOD ${l} indexCount ${indexCount} exceeds the limit ${limits.maxIndices}`);
    const decoded = checkedMul(indexCount, indexWidth);
    if (decoded === undefined || decoded > limits.maxBytes) return fail('too-large', `LOD ${l} decoded indices exceed the ${limits.maxBytes}-byte limit`);
  }
  const lods: Pms1Header['lods'] = [];
  const indexBytes: number[] = [];
  for (let l = 0; l < lodCount; l++) {
    const at = lodAt(l);
    const indexCount = u32(at);
    indexBytes.push(u32(at + 4));
    const ranges: { first: number; count: number }[] = [];
    let next = 0;
    for (let s = 0; s < slotCount; s++) {
      const first = u32(at + LOD_FIXED_BYTES + s * 8);
      const count = u32(at + LOD_FIXED_BYTES + s * 8 + 4);
      if (first !== next || count % 3 !== 0) return fail('bad-length', `LOD ${l} slot ${s} range ${first}+${count} is not contiguous or not whole triangles`);
      next += count;
      ranges.push({ first, count });
    }
    if (next !== indexCount) return fail('bad-length', `LOD ${l} slot ranges cover ${next} indices, indexCount is ${indexCount}`);
    lods.push({ indexCount, errorMetres: f32(at + 8), ranges });
  }
  let cursor = tableEnd;
  const vertexStart = cursor;
  const streamLengths = [vertexBytes, ...indexBytes];
  const indexStarts: number[] = [];
  const paddedEnds: number[] = [];
  for (let i = 0; i < streamLengths.length; i++) {
    if (i > 0) indexStarts.push(cursor);
    const padded = pad4(streamLengths[i]);
    const next = padded === undefined ? undefined : checkedAdd(cursor, padded);
    if (next === undefined) return fail('bad-length', 'stream lengths overflow');
    paddedEnds.push(next);
    cursor = next;
  }
  if (bytes.length < cursor) return fail('truncated', `${bytes.length} bytes, the header accounts for ${cursor}`);
  if (bytes.length > cursor) return fail('bad-length', `${bytes.length} bytes, the header accounts for ${cursor}`);
  const starts = [vertexStart, ...indexStarts];
  for (let i = 0; i < streamLengths.length; i++) {
    for (let p = starts[i] + streamLengths[i]; p < paddedEnds[i]; p++) {
      if (bytes[p] !== 0) return fail('bad-reserved', 'stream padding byte is not 0');
    }
  }
  const header: Pms1Header = { flags, vertexCount, vertexStride, lodCount, slotCount, positionOffset, positionScale, uvOffset, uvScale, lods };
  return { ok: true, value: { header, vertexStart, vertexBytes, indexStarts, indexBytes, indexWidth } };
}

export function readPms1Header(bytes: Uint8Array, limits: DecodeLimits = DEFAULT_LIMITS): BlobResult<Pms1Header> {
  const r = parse(bytes, limits);
  return r.ok ? { ok: true, value: r.value.header } : r;
}

function decodeVertices(bytes: Uint8Array, lay: Layout): BlobResult<Uint8Array> {
  const { vertexCount, vertexStride } = lay.header;
  const source = bytes.subarray(lay.vertexStart, lay.vertexStart + lay.vertexBytes);
  if (source.length === 0 || source[0] !== VERTEX_CODEC_FIRST_BYTE) return fail('bad-codec', 'vertex stream does not start with 0xA0 (meshopt vertex codec, version 0)');
  const out = new Uint8Array(vertexCount * vertexStride);
  try {
    MeshoptDecoder.decodeVertexBuffer(out, vertexCount, vertexStride, source);
  } catch (e) {
    return fail('bad-codec', `vertex stream does not decode: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { ok: true, value: out };
}

function decodeIndices(bytes: Uint8Array, lay: Layout, lod: number): BlobResult<Uint16Array | Uint32Array> {
  const { indexCount } = lay.header.lods[lod];
  const width = lay.indexWidth;
  const length = lay.indexBytes[lod];
  if (indexCount === 0) {
    if (length !== 0) return fail('bad-length', `LOD ${lod} has no indices but ${length} index bytes`);
    return { ok: true, value: width === 2 ? new Uint16Array(0) : new Uint32Array(0) };
  }
  const source = bytes.subarray(lay.indexStarts[lod], lay.indexStarts[lod] + length);
  if (source.length === 0 || source[0] !== INDEX_CODEC_FIRST_BYTE) return fail('bad-codec', `LOD ${lod} index stream does not start with 0xE1 (meshopt index codec)`);
  const raw = new Uint8Array(indexCount * width);
  try {
    MeshoptDecoder.decodeIndexBuffer(raw, indexCount, width, source);
  } catch (e) {
    return fail('bad-codec', `LOD ${lod} index stream does not decode: ${e instanceof Error ? e.message : String(e)}`);
  }
  const indices = width === 2 ? new Uint16Array(raw.buffer) : new Uint32Array(raw.buffer);
  const limit = lay.header.vertexCount;
  for (let i = 0; i < indices.length; i++) {
    if (indices[i] >= limit) return fail('bad-value', `LOD ${lod} index ${i} is ${indices[i]}, vertexCount is ${limit}`);
  }
  return { ok: true, value: indices };
}

async function decode(bytes: Uint8Array, limits: DecodeLimits, only: number | undefined): Promise<BlobResult<DecodedMesh>> {
  const parsed = parse(bytes, limits);
  if (!parsed.ok) return parsed;
  const lay = parsed.value;
  await MeshoptDecoder.ready;
  const vertices = decodeVertices(bytes, lay);
  if (!vertices.ok) return vertices;
  const indices: (Uint16Array | Uint32Array)[] = [];
  const lods = only === undefined ? lay.header.lods.map((_, i) => i) : [only];
  for (const l of lods) {
    const r = decodeIndices(bytes, lay, l);
    if (!r.ok) return r;
    indices.push(r.value);
  }
  return { ok: true, value: { header: lay.header, vertices: vertices.value, indices } };
}

/** Decodes the vertices and every LOD's indices. */
export function decodePms1(bytes: Uint8Array, limits: DecodeLimits = DEFAULT_LIMITS): Promise<BlobResult<DecodedMesh>> {
  return decode(bytes, limits, undefined);
}

/** Decodes the vertices and that one LOD; `indices` holds exactly one array. Throws RangeError for a `lod` outside the header's range. */
export async function decodePms1Lod(bytes: Uint8Array, lod: number, limits: DecodeLimits = DEFAULT_LIMITS): Promise<BlobResult<DecodedMesh>> {
  const parsed = parse(bytes, limits);
  if (!parsed.ok) return parsed;
  if (!Number.isInteger(lod) || lod < 0 || lod >= parsed.value.header.lodCount) {
    throw new RangeError(`lod ${lod} is outside 0..${parsed.value.header.lodCount - 1}`);
  }
  return decode(bytes, limits, lod);
}
