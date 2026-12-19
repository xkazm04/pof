/**
 * The verifier's per-blob checks: decode the cooked bytes with the runtime decoders and compare what they hold
 * with the catalog descriptor. Each check returns the mismatches as sentences and a decoded-content fingerprint.
 */
import { createHash } from 'node:crypto';
import { zstdDecompressSync } from 'node:zlib';
import type { HeightfieldResource, MeshResource, TextureResource } from '@pof-std/contracts';
import { decodePhf1, decodePms1, PMS1_FLAGS, readKtx2Info, uastcLevelBytes } from '@pof-std/engine-world';

export interface BlobCheck {
  mismatches: string[];
  /** sha256 of the decoded content; absent when the blob does not decode. */
  fingerprint?: string;
}

/** sha256 (hex) of the parts, in order. */
export function sha256Of(...parts: Uint8Array[]): string {
  const h = createHash('sha256');
  for (const p of parts) h.update(p);
  return h.digest('hex');
}
const bytesOf = (a: ArrayBufferView): Uint8Array => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

function compare(out: string[], what: string, descriptor: unknown, blob: unknown): void {
  if (descriptor !== blob) out.push(`${what}: the descriptor says ${String(descriptor)}, the blob holds ${String(blob)}`);
}

export function checkHeightfield(bytes: Uint8Array, d: HeightfieldResource): BlobCheck {
  const r = decodePhf1(bytes);
  if (!r.ok) return { mismatches: [`does not decode as PHF1 (${r.reason}): ${r.detail}`] };
  const h = r.value;
  const mismatches: string[] = [];
  compare(mismatches, 'samples', d.samples, h.samples);
  compare(mismatches, 'spacing', Math.fround(d.spacing), h.spacing);
  const head = new Float64Array([h.samples, h.spacing, h.heightMin, h.heightMax]);
  const fingerprint = createHash('sha256').update(bytesOf(head)).update(bytesOf(h.heights)).digest('hex');
  return { mismatches, fingerprint };
}

const ATTRIBUTE_FLAGS = [
  ['normal', PMS1_FLAGS.normal],
  ['tangent', PMS1_FLAGS.tangent],
  ['uv0', PMS1_FLAGS.uv0],
  ['color0', PMS1_FLAGS.color0],
] as const;

export async function checkMesh(bytes: Uint8Array, d: MeshResource): Promise<BlobCheck> {
  const r = await decodePms1(bytes);
  if (!r.ok) return { mismatches: [`does not decode as PMS1 (${r.reason}): ${r.detail}`] };
  const { header: h, vertices, indices } = r.value;
  const out: string[] = [];
  compare(out, 'vertexCount', d.vertexCount, h.vertexCount);
  compare(out, 'vertexStride', d.vertexStride, h.vertexStride);
  const attributes = ATTRIBUTE_FLAGS.filter(([, f]) => (h.flags & f) !== 0).map(([n]) => n);
  compare(out, 'attributes', [...d.attributes].sort().join(','), [...attributes].sort().join(','));
  compare(out, 'indexWidth', d.indexWidth, h.flags & PMS1_FLAGS.index32 ? 32 : 16);
  compare(out, 'slot count', d.slots.length, h.slotCount);
  compare(out, 'LOD count', d.lods.length, h.lodCount);
  d.lods.forEach((l, k) => {
    const got = h.lods[k];
    if (!got) return;
    compare(out, `LOD ${k} indexCount`, l.indexCount, got.indexCount);
    compare(out, `LOD ${k} errorMetres`, Math.fround(l.errorMetres), got.errorMetres);
  });
  // Bounds: decoded positions against the descriptor, within one quantisation step per axis.
  const dv = new DataView(vertices.buffer, vertices.byteOffset, vertices.byteLength);
  for (let a = 0; a < 3; a++) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let v = 0; v < h.vertexCount; v++) {
      const p = h.positionOffset[a] + (dv.getUint16(v * h.vertexStride + a * 2, true) / 65535) * h.positionScale[a];
      if (p < lo) lo = p;
      if (p > hi) hi = p;
    }
    const step = h.positionScale[a] / 65535;
    const near = (x: number, y: number) => Math.abs(x - y) <= step + 1e-5 * Math.max(1, Math.abs(y));
    if (!near(lo, d.min[a]) || !near(hi, d.max[a])) {
      out.push(`bounds on axis ${'xyz'[a]}: the descriptor says ${d.min[a]}..${d.max[a]}, the blob holds ${lo}..${hi}`);
    }
  }
  const fingerprint = createHash('sha256').update(vertices).update(bytesOf(indices[0])).digest('hex');
  return { mismatches: out, fingerprint };
}

/**
 * Inflates one stored level (zstd, or as stored for `none`) and holds it to the length a UASTC level of that size
 * is. Returns the inflated bytes, or undefined after pushing why not.
 */
function inflateLevel(out: string[], stored: Uint8Array, d: TextureResource, i: number): Uint8Array | undefined {
  const expected = uastcLevelBytes(d.width, d.height, i);
  const size = `a ${d.width}x${d.height} UASTC level ${i}`;
  let level = stored;
  if (d.supercompression === 'zstd') {
    try {
      // One byte of room past the expected length tells "too long" from "exact" without inflating a bomb.
      const b = zstdDecompressSync(stored, { maxOutputLength: expected + 1 });
      level = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    } catch (e) {
      const tooLarge = (e as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE';
      out.push(tooLarge ? `level ${i} inflates to more than the ${expected} bytes ${size} is` : `level ${i} does not inflate: ${e instanceof Error ? e.message : String(e)}`);
      return undefined;
    }
  }
  if (level.length > expected) {
    out.push(`level ${i} inflates to more than the ${expected} bytes ${size} is`);
    return undefined;
  }
  if (level.length !== expected) {
    out.push(`level ${i} inflates to ${level.length} bytes, ${size} is ${expected}`);
    return undefined;
  }
  return level;
}

/**
 * Header and level index against the descriptor, every level's sha256, and every level inflated (zstd, or as stored
 * for `none`) to exactly the length a UASTC level of the descriptor's size is. The fingerprint is the sha256 of the
 * container's width, height and inflated level 0: equal pixels in different containers (another supercompression,
 * another key-value block) fingerprint alike. Only the fingerprint outlives the call.
 */
export function checkTextureContainer(bytes: Uint8Array, d: TextureResource): BlobCheck {
  const r = readKtx2Info(bytes);
  if (!r.ok) return { mismatches: [`is not a readable KTX2 container (${r.reason}): ${r.detail}`] };
  const k = r.value;
  const out: string[] = [];
  compare(out, 'vkFormat (0 for Basis UASTC)', 0, k.vkFormat);
  compare(out, 'width', d.width, k.width);
  compare(out, 'height', d.height, k.height);
  compare(out, 'supercompression', d.supercompression, k.supercompression);
  compare(out, 'level count', d.levels.length, k.levelCount);
  d.levels.forEach((l, i) => {
    const got = k.levels[i];
    if (!got) return;
    compare(out, `level ${i} offset`, l.offset, got.offset);
    compare(out, `level ${i} stored length`, l.bytes, got.bytes);
    if (got.offset === l.offset && got.bytes === l.bytes) compare(out, `level ${i} sha256`, l.sha256, sha256Of(bytes.subarray(got.offset, got.offset + got.bytes)));
  });
  let fingerprint: string | undefined;
  k.levels.forEach((got, i) => {
    compare(out, `level ${i} uncompressed length`, uastcLevelBytes(d.width, d.height, i), got.uncompressedBytes);
    const level = inflateLevel(out, bytes.subarray(got.offset, got.offset + got.bytes), d, i);
    if (i === 0 && level) fingerprint = sha256Of(new Uint8Array(new Uint32Array([k.width, k.height]).buffer), level);
  });
  return fingerprint === undefined ? { mismatches: out } : { mismatches: out, fingerprint };
}
