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
  };
  transform: { handles: Uint32Array; /** 16 per entry. */ transforms: Float32Array };
  destroy: { handles: Uint32Array };
}

/**
 * Why a buffer does not decode: wrong magic, too short, a length that disagrees with its counts, a non-zero reserved
 * word, an unknown frame flag bit or debug role, an unknown resource op, an unknown release kind, an unknown mesh
 * layout, an index width other than 16 or 32, an unknown texture target, or an unknown value of a material or texture
 * enumeration (wrap, vertexColor, normalSpace, srgb). Each layout fails closed.
 */
export type DecodeReason =
  | 'bad-magic' | 'truncated' | 'bad-length' | 'bad-reserved' | 'bad-flags' | 'bad-op' | 'bad-kind' | 'bad-layout' | 'bad-index-width'
  | 'bad-target' | 'bad-enum';

export type DecodeResult<T> = { ok: true; value: T } | { ok: false; reason: DecodeReason };

/** true on a little-endian host. The array sections of every layout are copied in host byte order. */
export const LITTLE_ENDIAN_HOST = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/**
 * The encoders copy typed arrays byte for byte, so they refuse to run where that would not be little-endian. The flag
 * is a parameter so the refusal can be tested; every encoder passes its own `host` argument (default: this host).
 */
export function assertLittleEndianHost(isLittleEndian: boolean = LITTLE_ENDIAN_HOST): void {
  if (!isLittleEndian) throw new RangeError('the render boundary encodings are little-endian; this host is big-endian');
}

export const BATCH_MAGIC = 0x32435750; // bytes 'P','W','C','2'
const HEADER_BYTES = 24;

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
    },
    transform: { handles: new Uint32Array(0), transforms: new Float32Array(0) },
    destroy: { handles: new Uint32Array(0) },
  };
}

/** Byte size of an encoded batch with these counts. */
const sizeOf = (creates: number, transforms: number, destroys: number): number =>
  HEADER_BYTES + creates * (6 * 4 + 64) + transforms * (4 + 64) + destroys * 4;

/**
 * Layout PWC2: header of six u32 (magic, revision, create count, transform count, destroy count, zero), then
 * create.handles, create.entityIds, create.meshes, create.materials, create.parts, create.boundsRadii, create.transforms,
 * transform.handles, transform.transforms, destroy.handles. Every section is 4-byte aligned. The array sections are
 * written in host byte order, and every supported host is little-endian (a big-endian host throws).
 */
export function encodeBatch(b: WorldChangeBatch, host: boolean = LITTLE_ENDIAN_HOST): ArrayBuffer {
  assertLittleEndianHost(host);
  const c = b.create.handles.length;
  const t = b.transform.handles.length;
  const d = b.destroy.handles.length;
  if (
    b.create.entityIds.length !== c || b.create.meshes.length !== c || b.create.materials.length !== c || b.create.parts.length !== c ||
    b.create.boundsRadii.length !== c || b.create.transforms.length !== c * 16 ||
    b.transform.transforms.length !== t * 16
  ) {
    throw new RangeError('world-change batch arrays disagree with their entry counts');
  }
  const buf = new ArrayBuffer(sizeOf(c, t, d));
  const dv = new DataView(buf);
  [BATCH_MAGIC, b.revision, c, t, d, 0].forEach((v, i) => dv.setUint32(i * 4, v, true));
  const bytes = new Uint8Array(buf);
  let at = HEADER_BYTES;
  for (const a of [
    b.create.handles, b.create.entityIds, b.create.meshes, b.create.materials, b.create.parts, b.create.boundsRadii,
    b.create.transforms, b.transform.handles, b.transform.transforms, b.destroy.handles,
  ]) {
    bytes.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at);
    at += a.byteLength;
  }
  return buf;
}

/** The arrays in the result are views into `buf` (host byte order, little-endian on every supported host), not copies. */
export function decodeBatch(buf: ArrayBuffer): DecodeResult<WorldChangeBatch> {
  if (buf.byteLength < HEADER_BYTES) return { ok: false, reason: 'truncated' };
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== BATCH_MAGIC) return { ok: false, reason: 'bad-magic' };
  if (dv.getUint32(20, true) !== 0) return { ok: false, reason: 'bad-reserved' };
  const revision = dv.getUint32(4, true);
  const c = dv.getUint32(8, true);
  const t = dv.getUint32(12, true);
  const d = dv.getUint32(16, true);
  if (sizeOf(c, t, d) !== buf.byteLength) return { ok: false, reason: 'bad-length' };
  let at = HEADER_BYTES;
  const u32 = (n: number): Uint32Array => {
    const a = new Uint32Array(buf, at, n);
    at += n * 4;
    return a;
  };
  const f32 = (n: number): Float32Array => {
    const a = new Float32Array(buf, at, n);
    at += n * 4;
    return a;
  };
  return {
    ok: true,
    value: {
      revision,
      create: { handles: u32(c), entityIds: u32(c), meshes: u32(c), materials: u32(c), parts: u32(c), boundsRadii: f32(c), transforms: f32(c * 16) },
      transform: { handles: u32(t), transforms: f32(t * 16) },
      destroy: { handles: u32(d) },
    },
  };
}
