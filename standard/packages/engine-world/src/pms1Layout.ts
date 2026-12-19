import { PMS1_FLAGS, pms1Stride, type DecodedMesh } from './pms1.ts';

export const PMS1_CANONICAL_STRIDE = 24;

/** Byte offsets in the canonical layout: position u16 x4, normal i8 x4, tangent i8 x4, uv0 u16 x2, color0 u8 x4. */
export const PMS1_OFFSETS = { position: 0, normal: 8, tangent: 12, uv0: 16, color0: 20 } as const;

/** Offsets of the attributes a mesh with these flags actually stores (-1 when absent), in flag order after the 8-byte position. */
export function pms1OffsetsOf(flags: number): { normal: number; tangent: number; uv0: number; color0: number } {
  let o = 8;
  const at = (flag: number): number => (flags & flag ? (o += 4) - 4 : -1);
  const normal = at(PMS1_FLAGS.normal);
  const tangent = at(PMS1_FLAGS.tangent);
  const uv0 = at(PMS1_FLAGS.uv0);
  const color0 = at(PMS1_FLAGS.color0);
  return { normal, tangent, uv0, color0 };
}

/**
 * 24 bytes per vertex. An absent normal is (0,127,0,0), tangent (127,0,0,127), uv0 0 and color0 255 x4.
 * A mesh that already has all four attributes returns its own bytes.
 */
export function canonicalVertices(m: DecodedMesh): Uint8Array {
  const flags = m.header.flags;
  const stride = pms1Stride(flags);
  if (stride === PMS1_CANONICAL_STRIDE) return m.vertices;
  const n = m.header.vertexCount;
  const src = pms1OffsetsOf(flags);
  const out = new Uint8Array(n * PMS1_CANONICAL_STRIDE);
  for (let v = 0; v < n; v++) {
    const s = v * stride;
    const d = v * PMS1_CANONICAL_STRIDE;
    out.set(m.vertices.subarray(s, s + 8), d);
    const attr = (from: number, to: number, fallback: readonly number[]): void => {
      if (from >= 0) out.set(m.vertices.subarray(s + from, s + from + 4), d + to);
      else out.set(fallback, d + to);
    };
    attr(src.normal, PMS1_OFFSETS.normal, [0, 127, 0, 0]);
    attr(src.tangent, PMS1_OFFSETS.tangent, [127, 0, 0, 127]);
    attr(src.uv0, PMS1_OFFSETS.uv0, [0, 0, 0, 0]);
    attr(src.color0, PMS1_OFFSETS.color0, [255, 255, 255, 255]);
  }
  return out;
}
