/** The PFR3 binary layout of a frame: `encodeFrame` and `decodeFrame`. The frame's rules are in `frameRules.ts`. */
import type { LookId } from '@pof-std/engine-materials';
import { LITTLE_ENDIAN_HOST, assertLittleEndianHost, magicRefusal } from './changes.ts';
import type { DecodeReason, DecodeResult } from './changes.ts';
import { FRAME_RULES, isU32, pad4, unitInterval } from './checks.ts';
import { DEBUG_KINDS } from './frame.ts';
import type { DebugOutput, FrameLighting, FrameRequest, FrameShadow } from './frame.ts';
import { TEXTURE_ROLES } from './resources.ts';

export const FRAME_MAGIC = 0x33524650; // bytes 'P','F','R','3'
/** The header (32 bytes), the view and the projection. */
const FIXED_BYTES = 32 + 128;
/** Bytes of the look id field: ASCII, zero padded. */
export const LOOK_ID_BYTES = 16;
/** The lighting block: the look id, its hash, eighteen f32. */
const LIGHTING_BYTES = LOOK_ID_BYTES + 4 + 18 * 4;
/** The shadow block before its caster arrays: the projection, the map size, four f32, the caster count. */
const SHADOW_FIXED_BYTES = 64 + 4 + 16 + 4;
const FLAG_RESET = 1;
const FLAG_DRAW = 2;
const FLAG_LIGHTING = 4;
const FLAG_SHADOW = 8;
const DEBUG_SHIFT = 4;
const DEBUG_MASK = 15 << DEBUG_SHIFT;
const KNOWN_FLAGS = FLAG_RESET | FLAG_DRAW | FLAG_LIGHTING | FLAG_SHADOW | DEBUG_MASK;
/**
 * Debug codes: 0 none, 1..5 a texture role (1 + its index in TEXTURE_ROLES), then the kinds after `role` in DEBUG_KINDS.
 * The last code and the code of `radiance`, as functions: nothing is computed when the module loads.
 */
const lastDebugCode = (): number => TEXTURE_ROLES.length + DEBUG_KINDS.length - 1;
const radianceCode = (): number => TEXTURE_ROLES.length + DEBUG_KINDS.indexOf('radiance');
const VEC3_FIELDS = ['sunDirection', 'sunRadiance', 'skyZenith', 'skyHorizon', 'ground'] as const;
const SCALAR_FIELDS = ['fogDensity', 'fogHeightFalloff', 'exposure'] as const;

/** true for 1 to 16 characters in 0x21..0x7e: what the look id field carries. */
const carriableLook = (s: unknown): s is string => typeof s === 'string' && /^[\x21-\x7e]{1,16}$/.test(s);

/** The debug output's code, or a RangeError for one the layout has no code for. */
function debugCode(d: DebugOutput | undefined): number {
  if (d === undefined) return 0;
  if (d.kind === 'role') {
    const role = TEXTURE_ROLES.indexOf(d.role);
    if (role < 0) throw new RangeError(`debugOutput.role must be one of ${TEXTURE_ROLES.join(', ')}`);
    return role + 1;
  }
  const kind = DEBUG_KINDS.indexOf(d.kind);
  if (kind < 1) throw new RangeError(`debugOutput.kind must be one of ${DEBUG_KINDS.join(', ')}`);
  return TEXTURE_ROLES.length + kind;
}

/** Throws what the lighting and shadow blocks cannot carry. */
function encodableLight(l: FrameLighting | undefined, s: FrameShadow | undefined): void {
  if (l) {
    if (!carriableLook(l.look)) throw new RangeError(`lighting.look must be 1 to ${LOOK_ID_BYTES} printable ASCII characters`);
    if (!isU32(l.lookHash)) throw new RangeError('lighting.lookHash must be an integer in 0..4294967295');
    for (const k of VEC3_FIELDS) if (!(l[k] && l[k].length === 3)) throw new RangeError(`lighting.${k} must have 3 numbers`);
  }
  if (s) {
    if (s.viewProjection.length !== 16) throw new RangeError('shadow.viewProjection must have 16 entries');
    if (!isU32(s.mapSize)) throw new RangeError('shadow.mapSize must be an integer in 0..4294967295');
    if (s.draw.handles.length !== s.draw.lods.length || s.draw.handles.length !== s.draw.parts.length) throw new RangeError('shadow caster list handles, lods and parts disagree');
  }
}

/**
 * Layout PFR3, little-endian, every section 4-byte aligned (padding is zero).
 *
 * Fixed part, 160 bytes: u32 magic; u32 frame; u32 tick; f32 alpha; u32 flags; u32 width; u32 height; f32 debug range
 * (the `max` of a `radiance` debug output, else 0); view (16 f32, from byte 32); projection (16 f32, from byte 96).
 * Flags: bit 0 resetHistory, bit 1 has a draw list, bit 2 has lighting, bit 3 has a shadow, bits 4..7 the debug output
 * (0 none; 1..5 a stored texture role, 1 + its index in TEXTURE_ROLES; 6 normal, 7 visibility, 8 ambient, 9 roughness,
 * 10 radiance). Every other bit is zero.
 *
 * Then, each only if flagged, in this order:
 * - the draw list: u32 count, handles (u32 each), lods (u8 each, padded);
 * - lighting, 92 bytes: the look id (16 bytes: 1 to 16 ASCII characters in 0x21..0x7e, then zeros); u32 lookHash; f32
 *   x3 each of sunDirection, sunRadiance, skyZenith, skyHorizon, ground; f32 fogDensity, fogHeightFalloff, exposure;
 * - the shadow: viewProjection (16 f32); u32 mapSize; f32 texelWorld, depthBias, normalBias, fadeStart; u32 caster
 *   count; handles (u32 each); parts (u16 each, 0xffff for the row's own part, padded); lods (u8 each, padded).
 *
 * What the layout cannot carry throws a RangeError: a frame number or a tick that is not an integer in 0..4294967295,
 * or an alpha that is not a finite number in 0..1; a view or projection that is not 16 entries; a viewport side that is
 * not an integer in 0..4294967295 (the message contains `viewport`: a fraction would be truncated and 2^32 + 64 would
 * arrive as 64, and the executor behind the encoding would draw a size nobody asked for); a list whose arrays differ in
 * length; a debug output without a code; a look id the 16-byte field cannot hold, a hash or map size that is not a u32,
 * a lighting vector that is not three numbers. Every other broken rule is carried, so a decoder (the kernel) must refuse
 * it itself: a side of 0 or above the executor's limit, a look this build does not have, a shadow without lighting, a
 * number that is not finite. The arrays are copied in host byte order, and every supported host is little-endian
 * (`host` false throws).
 */
export function encodeFrame(f: FrameRequest, host: boolean = LITTLE_ENDIAN_HOST): ArrayBuffer {
  assertLittleEndianHost(host);
  const debug = debugCode(f.debugOutput);
  // A frame number or a tick that is not a u32 would be wrapped by the write, and an alpha outside 0..1 carried: the
  // binary would then say another frame than a TypeScript executor reads, and the tick decides a picture.
  if (!isU32(f.frame)) throw new RangeError(FRAME_RULES.frame);
  if (!isU32(f.tick)) throw new RangeError(FRAME_RULES.tick);
  if (!unitInterval(f.alpha)) throw new RangeError(FRAME_RULES.alpha);
  if (f.view.length !== 16 || f.projection.length !== 16) throw new RangeError('view and projection must have 16 entries');
  for (const side of [f.viewport.width, f.viewport.height]) {
    if (!isU32(side)) throw new RangeError(`viewport ${f.viewport.width}x${f.viewport.height}: each side must be an integer in 0..4294967295 to be encoded`);
  }
  const d = f.draw;
  if (d && d.handles.length !== d.lods.length) throw new RangeError('draw list handles and lods disagree');
  const l = f.lighting;
  const s = f.shadow;
  encodableLight(l, s);
  const n = d ? d.handles.length : 0;
  const m = s ? s.draw.handles.length : 0;
  const size = FIXED_BYTES + (d ? 4 + n * 4 + pad4(n) : 0) + (l ? LIGHTING_BYTES : 0) + (s ? SHADOW_FIXED_BYTES + m * 4 + pad4(m * 2) + pad4(m) : 0);
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  const bytes = new Uint8Array(buf);
  dv.setUint32(0, FRAME_MAGIC, true);
  dv.setUint32(4, f.frame, true);
  dv.setUint32(8, f.tick, true);
  dv.setFloat32(12, f.alpha, true);
  dv.setUint32(16, (f.resetHistory ? FLAG_RESET : 0) | (d ? FLAG_DRAW : 0) | (l ? FLAG_LIGHTING : 0) | (s ? FLAG_SHADOW : 0) | (debug << DEBUG_SHIFT), true);
  dv.setUint32(20, f.viewport.width, true);
  dv.setUint32(24, f.viewport.height, true);
  dv.setFloat32(28, f.debugOutput?.kind === 'radiance' ? f.debugOutput.max : 0, true);
  let at = 32;
  const raw = (a: ArrayBufferView): void => {
    bytes.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at);
    at += pad4(a.byteLength);
  };
  const u32 = (v: number): void => {
    dv.setUint32(at, v, true);
    at += 4;
  };
  const f32 = (v: number): void => {
    dv.setFloat32(at, v, true);
    at += 4;
  };
  raw(f.view);
  raw(f.projection);
  if (d) {
    u32(n);
    raw(d.handles);
    raw(d.lods);
  }
  if (l) {
    for (let i = 0; i < l.look.length; i++) bytes[at + i] = l.look.charCodeAt(i);
    at += LOOK_ID_BYTES;
    u32(l.lookHash);
    for (const k of VEC3_FIELDS) for (let i = 0; i < 3; i++) f32(l[k][i]);
    for (const k of SCALAR_FIELDS) f32(l[k]);
  }
  if (s) {
    raw(s.viewProjection);
    u32(s.mapSize);
    for (const v of [s.texelWorld, s.depthBias, s.normalBias, s.fadeStart]) f32(v);
    u32(m);
    raw(s.draw.handles);
    raw(s.draw.parts);
    raw(s.draw.lods);
  }
  return buf;
}

/**
 * Decodes PFR3. A buffer of another boundary version is `bad-version`, naming both versions. An unknown flag bit or a
 * debug code above 10 is `bad-flags`; a debug range that is not zero on a frame whose debug output is not `radiance`, or
 * a non-zero padding byte, is `bad-reserved`; a look id field that is empty, holds a byte outside 0x21..0x7e before its
 * first zero, or anything but zeros after it, is `bad-look`; a count that runs past the buffer is `truncated`; bytes
 * after the last section are `bad-length`. The look id is not checked against the looks this build has, and a shadow
 * without lighting decodes: those are rules (`frameViolation`). The arrays in the result are views into `buf`, not copies.
 */
export function decodeFrame(buf: ArrayBuffer): DecodeResult<FrameRequest> {
  const refuse = (reason: DecodeReason): DecodeResult<FrameRequest> => ({ ok: false, reason });
  if (buf.byteLength < FIXED_BYTES) return refuse('truncated');
  const dv = new DataView(buf);
  const bytes = new Uint8Array(buf);
  if (dv.getUint32(0, true) !== FRAME_MAGIC) return magicRefusal(dv.getUint32(0, true), FRAME_MAGIC);
  const flags = dv.getUint32(16, true);
  const debug = (flags & DEBUG_MASK) >>> DEBUG_SHIFT;
  if ((flags & ~KNOWN_FLAGS) !== 0 || debug > lastDebugCode()) return refuse('bad-flags');
  if (debug !== radianceCode() && dv.getUint32(28, true) !== 0) return refuse('bad-reserved');
  const value: FrameRequest = {
    frame: dv.getUint32(4, true),
    tick: dv.getUint32(8, true),
    alpha: dv.getFloat32(12, true),
    view: new Float32Array(buf, 32, 16),
    projection: new Float32Array(buf, 96, 16),
    viewport: { width: dv.getUint32(20, true), height: dv.getUint32(24, true) },
    resetHistory: (flags & FLAG_RESET) !== 0,
  };
  if (debug > 0) {
    value.debugOutput = debug <= TEXTURE_ROLES.length
      ? { kind: 'role', role: TEXTURE_ROLES[debug - 1] }
      : debug === radianceCode()
        ? { kind: 'radiance', max: dv.getFloat32(28, true) }
        : { kind: DEBUG_KINDS[debug - TEXTURE_ROLES.length] as 'normal' | 'visibility' | 'ambient' | 'roughness' };
  }
  let at = FIXED_BYTES;
  const has = (n: number): boolean => at + n <= buf.byteLength;
  /** true when the padding after `n` data bytes at `at` is all zero; call after `has(pad4(n))`. */
  const zeroPadding = (n: number): boolean => {
    for (let i = at + n; i < at + pad4(n); i++) if (bytes[i] !== 0) return false;
    return true;
  };
  const f32 = (): number => {
    const v = dv.getFloat32(at, true);
    at += 4;
    return v;
  };
  const vec3 = (): [number, number, number] => [f32(), f32(), f32()];
  if (flags & FLAG_DRAW) {
    if (!has(4)) return refuse('truncated');
    const n = dv.getUint32(at, true);
    at += 4;
    // Arithmetic in doubles: a hostile count cannot wrap, and one the buffer cannot hold is refused before any view.
    if (!has(n * 4 + pad4(n))) return refuse('truncated');
    const handles = new Uint32Array(buf, at, n);
    at += n * 4;
    if (!zeroPadding(n)) return refuse('bad-reserved');
    value.draw = { handles, lods: new Uint8Array(buf, at, n) };
    at += pad4(n);
  }
  if (flags & FLAG_LIGHTING) {
    if (!has(LIGHTING_BYTES)) return refuse('truncated');
    let length = 0;
    while (length < LOOK_ID_BYTES && bytes[at + length] !== 0) length++;
    let look = '';
    for (let i = 0; i < LOOK_ID_BYTES; i++) {
      const b = bytes[at + i];
      if (i < length ? b < 0x21 || b > 0x7e : b !== 0) return refuse('bad-look');
      if (i < length) look += String.fromCharCode(b);
    }
    if (length === 0) return refuse('bad-look');
    at += LOOK_ID_BYTES;
    const lookHash = dv.getUint32(at, true);
    at += 4;
    value.lighting = {
      // Any id the field can hold is carried: whether this build has that look is `frameViolation`'s rule.
      look: look as LookId, lookHash,
      sunDirection: vec3(), sunRadiance: vec3(), skyZenith: vec3(), skyHorizon: vec3(), ground: vec3(),
      fogDensity: f32(), fogHeightFalloff: f32(), exposure: f32(),
    };
  }
  if (flags & FLAG_SHADOW) {
    if (!has(SHADOW_FIXED_BYTES)) return refuse('truncated');
    const viewProjection = new Float32Array(buf, at, 16);
    at += 64;
    const mapSize = dv.getUint32(at, true);
    at += 4;
    const [texelWorld, depthBias, normalBias, fadeStart] = [f32(), f32(), f32(), f32()];
    const m = dv.getUint32(at, true);
    at += 4;
    if (!has(m * 4 + pad4(m * 2) + pad4(m))) return refuse('truncated');
    const handles = new Uint32Array(buf, at, m);
    at += m * 4;
    if (!zeroPadding(m * 2)) return refuse('bad-reserved');
    const parts = new Uint16Array(buf, at, m);
    at += pad4(m * 2);
    if (!zeroPadding(m)) return refuse('bad-reserved');
    const lods = new Uint8Array(buf, at, m);
    at += pad4(m);
    value.shadow = { viewProjection, mapSize, texelWorld, depthBias, normalBias, fadeStart, draw: { handles, lods, parts } };
  }
  if (at !== buf.byteLength) return refuse('bad-length');
  return { ok: true, value };
}
