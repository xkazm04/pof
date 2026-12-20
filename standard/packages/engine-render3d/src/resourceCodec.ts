/** The PRS3 binary layout of a resource batch: `encodeResources` and `decodeResources`. The rules are in `resourceRules.ts`. */
import { LITTLE_ENDIAN_HOST, assertLittleEndianHost, magicRefusal } from './changes.ts';
import type { DecodeReason, DecodeResult } from './changes.ts';
import { isByte, isU32, pad4 } from './checks.ts';
import { COVERAGES, MATERIAL_FAMILY_CODES, MATERIAL_KIND_CODES, MESH_LAYOUTS, TEXTURE_TARGETS } from './resources.ts';
import type { MeshLayout, MeshLod, ResourceBatch, ResourceCommand } from './resources.ts';
import { MATERIAL_RULES, NORMAL_SPACES, RELEASE_KINDS, VERTEX_COLORS, WRAPS } from './resourceRules.ts';

export const RESOURCES_MAGIC = 0x33535250; // bytes 'P','R','S','3'
const HEADER_BYTES = 12;
const OP_MESH = 1;
const OP_MATERIAL = 2;
const OP_RELEASE = 3;
const OP_TEXTURE = 4;
/** A layout's code is 1 + its index in `MESH_LAYOUTS`: pms1 1, terrain 2, skin1 3 (added with skinning; the first two unchanged). */
const LAYOUT_CODE: Record<MeshLayout, number> = { pms1: 1, terrain: 2, skin1: 3 };
const LAYOUTS = MESH_LAYOUTS;
const MESH_FIXED = 16 + 40; // layout, vertex bytes, index width, LOD count; 10 f32 of decode
/** baseColor, five texture ids, four uv f32, four enum bytes (version 2's), then kind, family, coverage, reserved, then the cutoff. */
const MATERIAL_BYTES = 4 + 20 + 16 + 4 + 4 + 4;

/** Throws what the encoding cannot carry, naming the command; a broken rule it can carry is left for the decoder side. */
function encodable(c: ResourceCommand, i: number): void {
  const fail = (rule: string): never => {
    throw new RangeError(`command ${i}: ${rule}`);
  };
  if (!isU32(c.id)) fail('id must be an integer in 0..4294967295'); // 0 is carried; the rules refuse it
  if (c.op === 'createMaterial') {
    // Each field the encoding cannot carry is checked here directly; a non-finite uv is an f32 and is carried.
    if (!(Array.isArray(c.baseColor) && c.baseColor.length === 4 && c.baseColor.every(isByte))) fail('baseColor must be four integers in 0..255');
    if (!(Array.isArray(c.textures) && c.textures.length === 5 && c.textures.every(isU32))) {
      fail('textures must be five texture ids (integers 0..4294967295, 0 for none)');
    }
    if (!(Array.isArray(c.uv) && c.uv.length === 4)) fail('uv must be four numbers');
    if (!WRAPS.includes(c.wrap)) fail('wrap must be repeat or clamp');
    if (!VERTEX_COLORS.includes(c.vertexColor)) fail('vertexColor must be none or tint');
    if (!NORMAL_SPACES.includes(c.normalSpace)) fail('normalSpace must be tangent, world or none');
    if (!MATERIAL_KIND_CODES.includes(c.kind)) fail(MATERIAL_RULES.kind);
    if (c.family !== undefined && !MATERIAL_FAMILY_CODES.includes(c.family)) fail(MATERIAL_RULES.family);
    if (!COVERAGES.includes(c.coverage)) fail(MATERIAL_RULES.coverage);
    // The cutoff's four bytes are zero on an opaque material and a float on a masked one: neither can say "absent"
    // or "present" the other way. A cutoff outside 0..1 is a float and is carried.
    if (c.coverage === 'opaque' && c.alphaCutoff !== undefined) fail(MATERIAL_RULES.opaqueCutoff);
    if (c.coverage === 'masked' && typeof c.alphaCutoff !== 'number') fail('a masked material needs alphaCutoff, a number');
  } else if (c.op === 'createMesh') {
    if (!LAYOUTS.includes(c.layout)) fail('layout must be pms1, terrain or skin1');
    if (c.lods.some((l) => (l.indices instanceof Uint16Array) !== (c.lods[0].indices instanceof Uint16Array))) fail('every LOD must have the same index width');
    if (c.lods.some((l) => l.parts.length % 2 !== 0)) fail('parts must be first, count pairs');
  } else if (c.op === 'createTexture') {
    if (!TEXTURE_TARGETS.includes(c.target)) fail(`target must be one of ${TEXTURE_TARGETS.join(', ')}`);
    if (!isU32(c.width) || !isU32(c.height)) fail('texture sides must be integers 0..4294967295');
  } else if (!RELEASE_KINDS.includes(c.kind)) {
    fail('release kind must be mesh, material or texture');
  }
}

function commandBytes(c: ResourceCommand): number {
  if (c.op === 'createMesh') {
    let n = 8 + MESH_FIXED + pad4(c.vertices.byteLength);
    for (const l of c.lods) n += 8 + l.parts.byteLength + pad4(l.indices.byteLength);
    return n;
  }
  if (c.op === 'createTexture') return 8 + 20 + c.levels.reduce((n, l) => n + 4 + pad4(l.byteLength), 0);
  if (c.op === 'createMaterial') return 8 + MATERIAL_BYTES;
  return 12;
}

/**
 * Layout PRS3, little-endian, every section 4-byte aligned (padding is zero): header of three u32 (magic, seq,
 * command count); then per command u32 op (1 createMesh, 2 createMaterial, 3 release, 4 createTexture) and u32 id,
 * followed by
 * - createMesh: u32 layout (1 pms1, 2 terrain, 3 skin1), u32 vertex byte length, u32 index width (16 or 32), u32 LOD count;
 *   f32 positionOffset x3, positionScale x3, uvOffset x2, uvScale x2; the vertex bytes as they are, padded; then per
 *   LOD u32 index count, u32 part count, the parts (u32 first, count per part), the indices (u16 or u32), padded.
 * - createMaterial (52 bytes): u8 baseColor x4; u32 textures x5; f32 uv x4; u8 wrap (0 repeat, 1 clamp), u8 vertexColor
 *   (0 none, 1 tint), u8 normalSpace (0 tangent, 1 world, 2 none), u8 reserved 0; u8 kind (0 standard, 1 water), u8
 *   family (0 for none, else 1 + its index in `MATERIAL_FAMILY_CODES`), u8 coverage (0 opaque, 1 masked), u8 reserved 0; f32
 *   alphaCutoff (on an opaque material the four bytes are zero).
 * - release: u32 kind (1 mesh, 2 material, 3 texture).
 * - createTexture: u32 target (1 bc7, 2 astc4x4, 3 etc2, 4 rgba8), u32 srgb (0 or 1), u32 width, u32 height, u32
 *   level count; then per level u32 byte length and the bytes as they are, padded.
 * Arrays are copied in host byte order and every supported host is little-endian (`host` false throws). What the
 * encoding cannot carry (an id or texture id that is not a u32, a colour channel that is not an integer 0..255, an
 * unknown enumeration, kind, family or coverage, a cutoff on an opaque material or none on a masked one, LODs of
 * different index widths, an odd parts array) throws a RangeError naming the command. Every other broken rule (id 0,
 * a non-finite decode or uv number, a cutoff outside 0..1, a masked material without a base-colour texture among them)
 * is carried, so a decoder (the kernel) must refuse it itself.
 */
export function encodeResources(b: ResourceBatch, host: boolean = LITTLE_ENDIAN_HOST): ArrayBuffer {
  assertLittleEndianHost(host);
  let size = HEADER_BYTES;
  b.commands.forEach((c, i) => {
    encodable(c, i);
    size += commandBytes(c);
  });
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  const bytes = new Uint8Array(buf);
  dv.setUint32(0, RESOURCES_MAGIC, true);
  dv.setUint32(4, b.seq, true);
  dv.setUint32(8, b.commands.length, true);
  let at = HEADER_BYTES;
  const u32 = (v: number): void => {
    dv.setUint32(at, v, true);
    at += 4;
  };
  const f32 = (v: number): void => {
    dv.setFloat32(at, v, true);
    at += 4;
  };
  const u8x4 = (v: readonly number[]): void => {
    bytes.set(v, at);
    at += 4;
  };
  const raw = (a: ArrayBufferView): void => {
    bytes.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at);
    at += pad4(a.byteLength);
  };
  for (const c of b.commands) {
    if (c.op === 'createMesh') {
      u32(OP_MESH);
      u32(c.id);
      u32(LAYOUT_CODE[c.layout]);
      u32(c.vertices.byteLength);
      u32(c.lods.length > 0 && c.lods[0].indices instanceof Uint16Array ? 16 : 32);
      u32(c.lods.length);
      const d = c.decode;
      [...d.positionOffset, ...d.positionScale, ...d.uvOffset, ...d.uvScale].forEach(f32);
      raw(c.vertices);
      for (const l of c.lods) {
        u32(l.indices.length);
        u32(l.parts.length / 2);
        raw(l.parts);
        raw(l.indices);
      }
    } else if (c.op === 'createMaterial') {
      u32(OP_MATERIAL);
      u32(c.id);
      u8x4(c.baseColor);
      c.textures.forEach(u32);
      c.uv.forEach(f32);
      u8x4([WRAPS.indexOf(c.wrap), VERTEX_COLORS.indexOf(c.vertexColor), NORMAL_SPACES.indexOf(c.normalSpace), 0]);
      u8x4([MATERIAL_KIND_CODES.indexOf(c.kind), c.family === undefined ? 0 : MATERIAL_FAMILY_CODES.indexOf(c.family) + 1, COVERAGES.indexOf(c.coverage), 0]);
      if (c.coverage === 'masked') f32(c.alphaCutoff as number);
      else u32(0);
    } else if (c.op === 'createTexture') {
      u32(OP_TEXTURE);
      u32(c.id);
      u32(TEXTURE_TARGETS.indexOf(c.target) + 1);
      u32(c.srgb ? 1 : 0);
      u32(c.width);
      u32(c.height);
      u32(c.levels.length);
      for (const l of c.levels) {
        u32(l.byteLength);
        raw(l);
      }
    } else {
      u32(OP_RELEASE);
      u32(c.id);
      u32(RELEASE_KINDS.indexOf(c.kind) + 1);
    }
  }
  return buf;
}

/**
 * Decodes PRS3, refusing every unknown value with its own reason, every count that runs past the buffer as
 * `truncated`, and any non-zero padding or reserved byte as `bad-reserved` (so one batch has exactly one encoding; the
 * cutoff bytes of an opaque material are reserved in that sense). A buffer of another boundary version is `bad-version`,
 * naming both versions. Vertex, index, part and level arrays in the result are views into `buf` (little-endian on every
 * supported host), not copies.
 */
export function decodeResources(buf: ArrayBuffer): DecodeResult<ResourceBatch> {
  if (buf.byteLength < HEADER_BYTES) return { ok: false, reason: 'truncated' };
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== RESOURCES_MAGIC) return magicRefusal(dv.getUint32(0, true), RESOURCES_MAGIC);
  const seq = dv.getUint32(4, true);
  const count = dv.getUint32(8, true);
  const commands: ResourceCommand[] = [];
  let at = HEADER_BYTES;
  const has = (n: number): boolean => at + n <= buf.byteLength;
  const bytes = new Uint8Array(buf);
  /** true when the padding after `n` data bytes at `at` (up to `pad4(n)`) is all zero; call after `has(pad4(n))`. */
  const zeroPadding = (n: number): boolean => {
    for (let i = at + n; i < at + pad4(n); i++) if (bytes[i] !== 0) return false;
    return true;
  };
  const u32 = (): number => {
    const v = dv.getUint32(at, true);
    at += 4;
    return v;
  };
  const f32 = (): number => {
    const v = dv.getFloat32(at, true);
    at += 4;
    return v;
  };
  const u8x4 = (): [number, number, number, number] => {
    const v: [number, number, number, number] = [bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]];
    at += 4;
    return v;
  };
  const refuse = (reason: DecodeReason): DecodeResult<ResourceBatch> => ({ ok: false, reason });
  for (let n = 0; n < count; n++) {
    if (!has(8)) return refuse('truncated');
    const op = u32();
    const id = u32();
    if (op === OP_MESH) {
      if (!has(MESH_FIXED)) return refuse('truncated');
      const layoutCode = u32();
      const vertexBytes = u32();
      const width = u32();
      const lodCount = u32();
      if (layoutCode < 1 || layoutCode > LAYOUTS.length) return refuse('bad-layout');
      if (width !== 16 && width !== 32) return refuse('bad-index-width');
      const d = Array.from({ length: 10 }, f32);
      if (!has(pad4(vertexBytes))) return refuse('truncated');
      if (!zeroPadding(vertexBytes)) return refuse('bad-reserved');
      const vertices = new Uint8Array(buf, at, vertexBytes);
      at += pad4(vertexBytes);
      const lods: MeshLod[] = [];
      for (let k = 0; k < lodCount; k++) {
        if (!has(8)) return refuse('truncated');
        const indexCount = u32();
        const partCount = u32();
        if (!has(partCount * 8)) return refuse('truncated');
        const parts = new Uint32Array(buf, at, partCount * 2);
        at += partCount * 8;
        const indexBytes = indexCount * (width / 8);
        if (!has(pad4(indexBytes))) return refuse('truncated');
        if (!zeroPadding(indexBytes)) return refuse('bad-reserved');
        const indices = width === 16 ? new Uint16Array(buf, at, indexCount) : new Uint32Array(buf, at, indexCount);
        at += pad4(indexBytes);
        lods.push({ indices, parts });
      }
      commands.push({
        op: 'createMesh', id, layout: LAYOUTS[layoutCode - 1], vertices, lods,
        decode: { positionOffset: [d[0], d[1], d[2]], positionScale: [d[3], d[4], d[5]], uvOffset: [d[6], d[7]], uvScale: [d[8], d[9]] },
      });
    } else if (op === OP_MATERIAL) {
      if (!has(MATERIAL_BYTES)) return refuse('truncated');
      const baseColor = u8x4();
      const textures: [number, number, number, number, number] = [u32(), u32(), u32(), u32(), u32()];
      const uv: [number, number, number, number] = [f32(), f32(), f32(), f32()];
      const [wrap, vertexColor, normalSpace, reserved] = u8x4();
      const [kind, family, coverage, reserved2] = u8x4();
      const cutoffBits = dv.getUint32(at, true);
      const alphaCutoff = f32();
      if (wrap >= WRAPS.length || vertexColor >= VERTEX_COLORS.length || normalSpace >= NORMAL_SPACES.length) return refuse('bad-enum');
      if (kind >= MATERIAL_KIND_CODES.length || family > MATERIAL_FAMILY_CODES.length || coverage >= COVERAGES.length) return refuse('bad-enum');
      if (reserved !== 0 || reserved2 !== 0) return refuse('bad-reserved');
      if (COVERAGES[coverage] === 'opaque' && cutoffBits !== 0) return refuse('bad-reserved');
      commands.push({
        op: 'createMaterial', id, baseColor, textures, uv,
        wrap: WRAPS[wrap], vertexColor: VERTEX_COLORS[vertexColor], normalSpace: NORMAL_SPACES[normalSpace],
        kind: MATERIAL_KIND_CODES[kind], ...(family === 0 ? {} : { family: MATERIAL_FAMILY_CODES[family - 1] }),
        coverage: COVERAGES[coverage], ...(COVERAGES[coverage] === 'masked' ? { alphaCutoff } : {}),
      });
    } else if (op === OP_RELEASE) {
      if (!has(4)) return refuse('truncated');
      const kind = u32();
      if (kind < 1 || kind > RELEASE_KINDS.length) return refuse('bad-kind');
      commands.push({ op: 'release', kind: RELEASE_KINDS[kind - 1], id });
    } else if (op === OP_TEXTURE) {
      if (!has(20)) return refuse('truncated');
      const target = u32();
      const srgb = u32();
      const width = u32();
      const height = u32();
      const levelCount = u32();
      if (target < 1 || target > TEXTURE_TARGETS.length) return refuse('bad-target');
      if (srgb > 1) return refuse('bad-enum');
      // Each level takes at least its 4-byte length, so a count the buffer cannot hold is refused before any loop.
      if (!has(levelCount * 4)) return refuse('truncated');
      const levels: Uint8Array[] = [];
      for (let l = 0; l < levelCount; l++) {
        if (!has(4)) return refuse('truncated');
        const length = u32();
        if (!has(pad4(length))) return refuse('truncated');
        if (!zeroPadding(length)) return refuse('bad-reserved');
        levels.push(new Uint8Array(buf, at, length));
        at += pad4(length);
      }
      commands.push({ op: 'createTexture', id, target: TEXTURE_TARGETS[target - 1], srgb: srgb === 1, width, height, levels });
    } else {
      return refuse('bad-op');
    }
  }
  if (at !== buf.byteLength) return { ok: false, reason: 'bad-length' };
  return { ok: true, value: { seq, commands } };
}
