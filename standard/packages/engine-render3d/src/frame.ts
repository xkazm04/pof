import { LITTLE_ENDIAN_HOST, assertLittleEndianHost } from './changes.ts';
import type { DecodeResult } from './changes.ts';
import { TEXTURE_ROLES } from './resources.ts';
import type { TextureRole } from './resources.ts';

export interface LockedDrawList {
  handles: Uint32Array;
  lods: Uint8Array;
}

export interface FrameRequest {
  frame: number;
  tick: number;
  alpha: number;
  /** Column-major 4x4. */
  view: Float32Array;
  /** Column-major 4x4; depth 0 (near) to 1 (far). */
  projection: Float32Array;
  /** Each side an integer in 1..`maxTextureSize` (the contract's viewport rule); an executor refuses anything else and clamps nothing. */
  viewport: { width: number; height: number };
  resetHistory: boolean;
  /** Present: locked execution of exactly this list. Absent: every live instance is drawn at LOD 0 (`planDraw`); no executor chooses. */
  draw?: LockedDrawList;
  /** Present: the output is that role's stored texel bytes (255, 0, 255 where the material has no texture in it). */
  debugRole?: TextureRole;
}

export const FRAME_MAGIC = 0x32524650; // bytes 'P','F','R','2'
const FIXED_BYTES = 28 + 128; // header + view + projection
const FLAG_RESET = 1;
const FLAG_DRAW = 2;
const ROLE_SHIFT = 2;
const ROLE_MASK = 7 << ROLE_SHIFT;
const KNOWN_FLAGS = FLAG_RESET | FLAG_DRAW | ROLE_MASK;

/** n rounded up to a multiple of 4; arithmetic, not bitwise, so a hostile u32 count cannot wrap negative. */
const padded = (n: number): number => Math.ceil(n / 4) * 4;

/**
 * Layout PFR2, little-endian: u32 magic, frame, tick; f32 alpha; u32 flags (bit 0 resetHistory, bit 1 has draw list,
 * bits 2..4 the debug role: 0 for none, else 1 + its index in TEXTURE_ROLES), width, height; view (16 f32);
 * projection (16 f32); then, if flagged, u32 count, handles (u32 each), lods (u8 each) padded to a multiple of 4
 * bytes (the padding is zero; anything else is refused as 'bad-reserved'). Any other flag bit, or a role value above
 * 5, is refused ('bad-flags'). A debug role that is not one of
 * TEXTURE_ROLES throws. A viewport side that is not an integer in 0..4294967295 throws a RangeError whose message
 * contains `viewport`: the layout carries a u32, so a fraction would be truncated and 2^32 + 64 would arrive as 64, and
 * the executor behind the encoding would draw a size nobody asked for. A side of 0, or above the executor's
 * `maxTextureSize`, is carried: the viewport rule refuses those in the executor, which knows its limit. The arrays are
 * copied in host byte order, and every supported host is little-endian (`host` false throws).
 */
export function encodeFrame(f: FrameRequest, host: boolean = LITTLE_ENDIAN_HOST): ArrayBuffer {
  assertLittleEndianHost(host);
  const role = f.debugRole === undefined ? 0 : TEXTURE_ROLES.indexOf(f.debugRole) + 1;
  if (role === 0 && f.debugRole !== undefined) throw new RangeError(`debugRole must be one of ${TEXTURE_ROLES.join(', ')}`);
  if (f.view.length !== 16 || f.projection.length !== 16) throw new RangeError('view and projection must have 16 entries');
  for (const side of [f.viewport.width, f.viewport.height]) {
    if (!Number.isInteger(side) || side < 0 || side > 0xffffffff) {
      throw new RangeError(`viewport ${f.viewport.width}x${f.viewport.height}: each side must be an integer in 0..4294967295 to be encoded`);
    }
  }
  const d = f.draw;
  if (d && d.handles.length !== d.lods.length) throw new RangeError('draw list handles and lods disagree');
  const n = d ? d.handles.length : 0;
  const buf = new ArrayBuffer(FIXED_BYTES + (d ? 4 + n * 4 + padded(n) : 0));
  const dv = new DataView(buf);
  dv.setUint32(0, FRAME_MAGIC, true);
  dv.setUint32(4, f.frame, true);
  dv.setUint32(8, f.tick, true);
  dv.setFloat32(12, f.alpha, true);
  dv.setUint32(16, (f.resetHistory ? FLAG_RESET : 0) | (d ? FLAG_DRAW : 0) | (role << ROLE_SHIFT), true);
  dv.setUint32(20, f.viewport.width, true);
  dv.setUint32(24, f.viewport.height, true);
  const bytes = new Uint8Array(buf);
  bytes.set(new Uint8Array(f.view.buffer, f.view.byteOffset, 64), 28);
  bytes.set(new Uint8Array(f.projection.buffer, f.projection.byteOffset, 64), 92);
  if (d) {
    dv.setUint32(FIXED_BYTES, n, true);
    bytes.set(new Uint8Array(d.handles.buffer, d.handles.byteOffset, n * 4), FIXED_BYTES + 4);
    bytes.set(d.lods, FIXED_BYTES + 4 + n * 4);
  }
  return buf;
}

/** The arrays in the result are views into `buf`, not copies. */
export function decodeFrame(buf: ArrayBuffer): DecodeResult<FrameRequest> {
  if (buf.byteLength < FIXED_BYTES) return { ok: false, reason: 'truncated' };
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== FRAME_MAGIC) return { ok: false, reason: 'bad-magic' };
  const flags = dv.getUint32(16, true);
  const role = (flags & ROLE_MASK) >>> ROLE_SHIFT;
  if ((flags & ~KNOWN_FLAGS) !== 0 || role > TEXTURE_ROLES.length) return { ok: false, reason: 'bad-flags' };
  const value: FrameRequest = {
    frame: dv.getUint32(4, true),
    tick: dv.getUint32(8, true),
    alpha: dv.getFloat32(12, true),
    view: new Float32Array(buf, 28, 16),
    projection: new Float32Array(buf, 92, 16),
    viewport: { width: dv.getUint32(20, true), height: dv.getUint32(24, true) },
    resetHistory: (flags & FLAG_RESET) !== 0,
  };
  if (role > 0) value.debugRole = TEXTURE_ROLES[role - 1];
  if (flags & FLAG_DRAW) {
    if (buf.byteLength < FIXED_BYTES + 4) return { ok: false, reason: 'truncated' };
    const n = dv.getUint32(FIXED_BYTES, true);
    const total = FIXED_BYTES + 4 + n * 4 + padded(n);
    if (n > buf.byteLength || total > buf.byteLength) return { ok: false, reason: 'truncated' };
    if (total !== buf.byteLength) return { ok: false, reason: 'bad-length' };
    const pad = new Uint8Array(buf, FIXED_BYTES + 4 + n * 5, padded(n) - n);
    if (pad.some((b) => b !== 0)) return { ok: false, reason: 'bad-reserved' };
    value.draw = {
      handles: new Uint32Array(buf, FIXED_BYTES + 4, n),
      lods: new Uint8Array(buf, FIXED_BYTES + 4 + n * 4, n),
    };
  } else if (buf.byteLength !== FIXED_BYTES) {
    return { ok: false, reason: 'bad-length' };
  }
  return { ok: true, value };
}
