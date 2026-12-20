/** One tick's changes to the render world. Little-endian binary layout, see encodeBatch. */
export interface WorldChangeBatch {
  /** The world's revision after this batch; must be previous + 1. */
  revision: number;
  create: {
    handles: Uint32Array;
    entityIds: Uint32Array;
    meshes: Uint32Array;
    materials: Uint32Array;
    /** The part of the mesh each entry draws (an index into every LOD's parts). */
    parts: Uint32Array;
    /** Radius of a sphere about the transform's translation that holds the instance. */
    boundsRadii: Float32Array;
    /** 16 per entry, column-major. */
    transforms: Float32Array;
    /** 4 per entry: r, g, b, a. The row's tint: an sRGB-encoded colour that multiplies the base colour (255 x4 leaves it as it is). */
    tints: Uint8Array;
    /** 2 per entry: sun, sky. The row's light sample: sun visibility and sky openness at the row, 255 = open. */
    lights: Uint8Array;
  };
  transform: { handles: Uint32Array; /** 16 per entry. */ transforms: Float32Array };
  /** New tints and light samples for live rows, which keep everything else: 4 tint bytes and 2 light bytes per handle. */
  setAttributes: { handles: Uint32Array; tints: Uint8Array; lights: Uint8Array };
  destroy: { handles: Uint32Array };
}

/**
 * Why a buffer does not decode: a magic that is no layout's (`bad-magic`), this layout's magic at another boundary
 * version (`bad-version`, with a `detail` naming the buffer's version and the decoder's), too short, a length
 * that disagrees with its counts, a non-zero reserved word or padding byte, an unknown frame flag bit or debug output
 * code, a look id field that is not 1 to 16 printable ASCII characters followed by zeros, an unknown resource op, an
 * unknown release kind, an unknown mesh layout, an index width other than 16 or 32, an unknown texture target, or an
 * unknown value of a material or texture enumeration (wrap, vertexColor, normalSpace, kind, family, coverage, srgb).
 * Each layout fails closed.
 */
export type DecodeReason =
  | 'bad-magic' | 'bad-version' | 'truncated' | 'bad-length' | 'bad-reserved' | 'bad-flags' | 'bad-look' | 'bad-op' | 'bad-kind' | 'bad-layout' | 'bad-index-width'
  | 'bad-target' | 'bad-enum';

/** A refusal carries `detail` where the reason alone does not say enough: `bad-version` names both versions. */
export type DecodeRefusal = { ok: false; reason: DecodeReason; detail?: string };
export type DecodeResult<T> = { ok: true; value: T } | DecodeRefusal;

/**
 * The refusal of a buffer whose first word is `found` where a decoder reads `want`. Every layout's magic is three ASCII
 * letters and the boundary version as one ASCII digit (`PWC3`). The same letters with another digit are this layout at
 * another boundary version: `bad-version`, saying which the buffer is and which the decoder reads, so a stale peer is
 * told apart from garbage. Anything else is `bad-magic`.
 */
export function magicRefusal(found: number, want: number): DecodeRefusal {
  const digit = found >>> 24;
  if ((found & 0xffffff) !== (want & 0xffffff) || digit < 0x30 || digit > 0x39) return { ok: false, reason: 'bad-magic' };
  const tag = String.fromCharCode(want & 0xff, (want >>> 8) & 0xff, (want >>> 16) & 0xff);
  const version = (code: number): string => String.fromCharCode(code);
  return {
    ok: false, reason: 'bad-version',
    detail: `this buffer is ${tag}${version(digit)} (boundary version ${version(digit)}); this decoder reads ${tag}${version(want >>> 24)} (boundary version ${version(want >>> 24)})`,
  };
}

/** true on a little-endian host. The array sections of every layout are copied in host byte order. */
export const LITTLE_ENDIAN_HOST = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/**
 * The encoders copy typed arrays byte for byte, so they refuse to run where that would not be little-endian. The flag
 * is a parameter so the refusal can be tested; every encoder passes its own `host` argument (default: this host).
 */
export function assertLittleEndianHost(isLittleEndian: boolean = LITTLE_ENDIAN_HOST): void {
  if (!isLittleEndian) throw new RangeError('the render boundary encodings are little-endian; this host is big-endian');
}

export const BATCH_MAGIC = 0x33435750; // bytes 'P','W','C','3'
const HEADER_BYTES = 24;
/** Bytes of a row's tint and of its light sample. */
export const TINT_BYTES = 4;
export const LIGHT_BYTES = 2;

/** The tints of `n` rows that leave the base colour as it is: 255, 255, 255, 255 each. */
export function defaultTints(n: number): Uint8Array {
  return new Uint8Array(n * TINT_BYTES).fill(255);
}

/** The light samples of `n` rows in the open: sun 255 and sky 255 each. */
export function defaultLights(n: number): Uint8Array {
  return new Uint8Array(n * LIGHT_BYTES).fill(255);
}

export function emptyBatch(revision: number): WorldChangeBatch {
  return {
    revision,
    create: {
      handles: new Uint32Array(0),
      entityIds: new Uint32Array(0),
      meshes: new Uint32Array(0),
      materials: new Uint32Array(0),
      parts: new Uint32Array(0),
      boundsRadii: new Float32Array(0),
      transforms: new Float32Array(0),
      tints: new Uint8Array(0),
      lights: new Uint8Array(0),
    },
    transform: { handles: new Uint32Array(0), transforms: new Float32Array(0) },
    setAttributes: { handles: new Uint32Array(0), tints: new Uint8Array(0), lights: new Uint8Array(0) },
    destroy: { handles: new Uint32Array(0) },
  };
}

/** n rounded up to a multiple of 4; arithmetic, not bitwise, so a hostile u32 count cannot wrap negative. */
const pad4 = (n: number): number => Math.ceil(n / 4) * 4;

/** Byte size of an encoded batch with these counts. */
const sizeOf = (creates: number, transforms: number, attributes: number, destroys: number): number =>
  HEADER_BYTES + creates * (6 * 4 + 64 + TINT_BYTES) + pad4(creates * LIGHT_BYTES) + transforms * (4 + 64)
  + attributes * (4 + TINT_BYTES) + pad4(attributes * LIGHT_BYTES) + destroys * 4;

/** true when every array of `b` has the length its handle counts say. One rule, for the encoder and the world. */
export function batchWellFormed(b: WorldChangeBatch): boolean {
  const c = b.create.handles.length;
  const a = b.setAttributes.handles.length;
  const cr = b.create;
  return b.destroy.handles.length >= 0 && cr.entityIds.length === c && cr.meshes.length === c && cr.materials.length === c && cr.parts.length === c && cr.boundsRadii.length === c
    && cr.transforms.length === c * 16 && cr.tints.length === c * TINT_BYTES && cr.lights.length === c * LIGHT_BYTES
    && b.transform.transforms.length === b.transform.handles.length * 16
    && b.setAttributes.tints.length === a * TINT_BYTES && b.setAttributes.lights.length === a * LIGHT_BYTES;
}

/**
 * Layout PWC3: header of six u32 (magic, revision, create count, transform count, setAttributes count, destroy count),
 * then create.handles, create.entityIds, create.meshes, create.materials, create.parts, create.boundsRadii,
 * create.transforms, create.tints (4 bytes an entry), create.lights (2 bytes an entry, the section padded to a multiple
 * of 4), transform.handles, transform.transforms, setAttributes.handles, setAttributes.tints, setAttributes.lights
 * (padded likewise), destroy.handles. Every section is 4-byte aligned and every padding byte is zero. The array
 * sections are written in host byte order, and every supported host is little-endian (a big-endian host throws).
 * Arrays that disagree with their entry counts throw a RangeError: the layout cannot carry them.
 */
export function encodeBatch(b: WorldChangeBatch, host: boolean = LITTLE_ENDIAN_HOST): ArrayBuffer {
  assertLittleEndianHost(host);
  const c = b.create.handles.length;
  const t = b.transform.handles.length;
  const a = b.setAttributes.handles.length;
  const d = b.destroy.handles.length;
  if (!batchWellFormed(b)) throw new RangeError('world-change batch arrays disagree with their entry counts');
  const buf = new ArrayBuffer(sizeOf(c, t, a, d));
  const dv = new DataView(buf);
  [BATCH_MAGIC, b.revision, c, t, a, d].forEach((v, i) => dv.setUint32(i * 4, v, true));
  const bytes = new Uint8Array(buf);
  let at = HEADER_BYTES;
  for (const section of [
    b.create.handles, b.create.entityIds, b.create.meshes, b.create.materials, b.create.parts, b.create.boundsRadii,
    b.create.transforms, b.create.tints, b.create.lights, b.transform.handles, b.transform.transforms,
    b.setAttributes.handles, b.setAttributes.tints, b.setAttributes.lights, b.destroy.handles,
  ]) {
    bytes.set(new Uint8Array(section.buffer, section.byteOffset, section.byteLength), at);
    at += pad4(section.byteLength);
  }
  return buf;
}

/**
 * Decodes PWC3. A buffer of another boundary version is refused as `bad-version`, naming both versions; a non-zero padding byte
 * after a light section is `bad-reserved`, so one batch has exactly one encoding. The arrays in the result are views
 * into `buf` (host byte order, little-endian on every supported host), not copies.
 */
export function decodeBatch(buf: ArrayBuffer): DecodeResult<WorldChangeBatch> {
  if (buf.byteLength < HEADER_BYTES) return { ok: false, reason: 'truncated' };
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== BATCH_MAGIC) return magicRefusal(dv.getUint32(0, true), BATCH_MAGIC);
  const revision = dv.getUint32(4, true);
  const c = dv.getUint32(8, true);
  const t = dv.getUint32(12, true);
  const a = dv.getUint32(16, true);
  const d = dv.getUint32(20, true);
  if (sizeOf(c, t, a, d) !== buf.byteLength) return { ok: false, reason: 'bad-length' };
  const all = new Uint8Array(buf);
  let at = HEADER_BYTES;
  let padded = true;
  const u32 = (n: number): Uint32Array => {
    const out = new Uint32Array(buf, at, n);
    at += n * 4;
    return out;
  };
  const f32 = (n: number): Float32Array => {
    const out = new Float32Array(buf, at, n);
    at += n * 4;
    return out;
  };
  /** `n` bytes, the section padded to a multiple of 4; a non-zero padding byte clears `padded`. */
  const u8 = (n: number): Uint8Array => {
    const out = new Uint8Array(buf, at, n);
    for (let i = at + n; i < at + pad4(n); i++) if (all[i] !== 0) padded = false;
    at += pad4(n);
    return out;
  };
  const value: WorldChangeBatch = {
    revision,
    create: {
      handles: u32(c), entityIds: u32(c), meshes: u32(c), materials: u32(c), parts: u32(c), boundsRadii: f32(c), transforms: f32(c * 16),
      tints: u8(c * TINT_BYTES), lights: u8(c * LIGHT_BYTES),
    },
    transform: { handles: u32(t), transforms: f32(t * 16) },
    setAttributes: { handles: u32(a), tints: u8(a * TINT_BYTES), lights: u8(a * LIGHT_BYTES) },
    destroy: { handles: u32(d) },
  };
  return padded ? { ok: true, value } : { ok: false, reason: 'bad-reserved' };
}
