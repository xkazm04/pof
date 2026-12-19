import type { BlobReason, BlobResult, DecodeLimits } from './blob.ts';
import { DEFAULT_LIMITS } from './blob.ts';
import { checkedAdd, checkedMul } from './checked.ts';

export const PHF1_MAGIC = 0x31464850; // 'PHF1'
const HEADER_BYTES = 24;

export interface Heightfield {
  samples: number;
  spacing: number;
  heightMin: number;
  heightMax: number;
  /** samples * samples values, rows of increasing z, each row in increasing x. */
  heights: Uint16Array;
}

function pad4(n: number): number | undefined {
  const p = checkedAdd(n, 3);
  return p === undefined ? undefined : p - (p % 4);
}

/** Writes the PHF1 blob. Throws RangeError when the field is not representable (a caller error). */
export function encodePhf1(h: Heightfield): Uint8Array {
  if (!Number.isInteger(h.samples) || h.samples < 2) throw new RangeError(`samples ${h.samples} must be an integer >= 2`);
  if (h.heights.length !== h.samples * h.samples) throw new RangeError(`heights has ${h.heights.length} values, expected ${h.samples * h.samples}`);
  const dataBytes = h.heights.length * 2 + ((4 - ((h.heights.length * 2) % 4)) % 4);
  const out = new Uint8Array(HEADER_BYTES + dataBytes);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, PHF1_MAGIC, true);
  dv.setUint32(4, h.samples, true);
  dv.setFloat32(8, h.spacing, true);
  dv.setFloat32(12, h.heightMin, true);
  dv.setFloat32(16, h.heightMax, true);
  for (let i = 0; i < h.heights.length; i++) dv.setUint16(HEADER_BYTES + i * 2, h.heights[i], true);
  return out;
}

export function decodePhf1(bytes: Uint8Array, limits: DecodeLimits = DEFAULT_LIMITS): BlobResult<Heightfield> {
  const fail = (reason: BlobReason, detail: string): BlobResult<Heightfield> => ({ ok: false, reason, detail });
  if (bytes.length < HEADER_BYTES) return fail('truncated', `${bytes.length} bytes is shorter than the ${HEADER_BYTES}-byte header`);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== PHF1_MAGIC) return fail('bad-magic', 'not a PHF1 blob');
  if (dv.getUint32(20, true) !== 0) return fail('bad-reserved', 'reserved word is not 0');
  const samples = dv.getUint32(4, true);
  const spacing = dv.getFloat32(8, true);
  const heightMin = dv.getFloat32(12, true);
  const heightMax = dv.getFloat32(16, true);
  if (samples < 2) return fail('bad-value', `samples ${samples} is below 2`);
  if (!Number.isFinite(spacing) || !(spacing > 0)) return fail('bad-value', `spacing ${spacing} is not a finite positive number`);
  if (!Number.isFinite(heightMin) || !Number.isFinite(heightMax) || !(heightMax > heightMin)) {
    return fail('bad-value', `height range ${heightMin}..${heightMax} is not finite and increasing`);
  }
  if (samples > limits.maxSamples) return fail('too-large', `samples ${samples} exceeds the limit ${limits.maxSamples}`);
  const count = checkedMul(samples, samples);
  const dataBytes = count === undefined ? undefined : checkedMul(count, 2);
  const padded = dataBytes === undefined ? undefined : pad4(dataBytes);
  const total = padded === undefined ? undefined : checkedAdd(HEADER_BYTES, padded);
  if (count === undefined || dataBytes === undefined || padded === undefined || total === undefined) return fail('too-large', 'size arithmetic overflows');
  if (total > limits.maxBytes) return fail('too-large', `${total} bytes exceeds the limit ${limits.maxBytes}`);
  if (bytes.length < total) return fail('truncated', `${bytes.length} bytes, header needs ${total}`);
  if (bytes.length > total) return fail('bad-length', `${bytes.length} bytes, header accounts for ${total}`);
  for (let i = HEADER_BYTES + dataBytes; i < total; i++) {
    if (bytes[i] !== 0) return fail('bad-reserved', 'padding byte is not 0');
  }
  const heights = new Uint16Array(count);
  for (let i = 0; i < count; i++) heights[i] = dv.getUint16(HEADER_BYTES + i * 2, true);
  return { ok: true, value: { samples, spacing, heightMin, heightMax, heights } };
}

/** Height in metres at sample (ix, iz). */
export function heightAt(h: Heightfield, ix: number, iz: number): number {
  return h.heightMin + ((h.heightMax - h.heightMin) * h.heights[iz * h.samples + ix]) / 65535;
}

/**
 * The one triangle order every executor uses: grid cells of `stride` samples, row-major (z then x); per cell with
 * corners a (x,z), b (x+,z), c (x,z+), d (x+,z+): triangles (a,c,b) and (b,c,d). Throws RangeError for an invalid grid.
 */
export function heightfieldTriangles(samples: number, stride: number): Uint32Array {
  if (!Number.isInteger(samples) || samples < 2) throw new RangeError(`samples ${samples} must be an integer >= 2`);
  if (!Number.isInteger(stride) || stride < 1 || (samples - 1) % stride !== 0) {
    throw new RangeError(`stride ${stride} must be a positive integer dividing ${samples - 1}`);
  }
  const cells = (samples - 1) / stride;
  const out = new Uint32Array(cells * cells * 6);
  let o = 0;
  for (let cz = 0; cz < cells; cz++) {
    for (let cx = 0; cx < cells; cx++) {
      const a = cz * stride * samples + cx * stride;
      const b = a + stride;
      const c = a + stride * samples;
      const d = c + stride;
      out[o++] = a; out[o++] = c; out[o++] = b;
      out[o++] = b; out[o++] = c; out[o++] = d;
    }
  }
  return out;
}
