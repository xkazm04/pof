/**
 * Resource commands of boundary version 2: meshes with LODs and parts in one of two vertex layouts, textures by level
 * in one of four targets, and materials that name up to five textures. Shared rules (`commandViolation`), the level
 * size rule (`levelBytes`), the reference position decode (`positionsOf`) and the PRS2 binary codec.
 */
import { LITTLE_ENDIAN_HOST, assertLittleEndianHost } from './changes.ts';
import type { DecodeReason, DecodeResult } from './changes.ts';

export type TextureTarget = 'bc7' | 'astc4x4' | 'etc2' | 'rgba8';
/** Every target, in the order a run prefers them (D3). */
export const TEXTURE_TARGETS: readonly TextureTarget[] = ['bc7', 'astc4x4', 'etc2', 'rgba8'];
export const TEXTURE_ROLES = ['baseColor', 'normal', 'orm', 'emissive', 'light'] as const;
export type TextureRole = (typeof TEXTURE_ROLES)[number];
export type MeshLayout = 'pms1' | 'terrain';
export const LAYOUT_STRIDE: Record<MeshLayout, number> = { pms1: 24, terrain: 20 };

/**
 * Byte offsets in a `pms1` vertex: position u16 x4 (the fourth is padding), normal i8 x4, tangent i8 x4 (w is the
 * bitangent's sign), uv0 u16 x2, color0 u8 x4. The twin of `PMS1_OFFSETS` in `engine-world/src/pms1Layout.ts`, restated
 * here because the boundary imports no world package; the two must stay equal.
 */
export const PMS1_LAYOUT_OFFSETS = { position: 0, normal: 8, tangent: 12, uv0: 16, color0: 20 } as const;
/** Byte offsets in a `terrain` vertex: position f32 x3, uv f32 x2. The twin of `TERRAIN_STRIDE` in `engine-world/src/terrainMesh.ts`. */
export const TERRAIN_LAYOUT_OFFSETS = { position: 0, uv0: 12 } as const;

export interface MeshDecode { positionOffset: [number, number, number]; positionScale: [number, number, number]; uvOffset: [number, number]; uvScale: [number, number] }
export interface MeshLod {
  indices: Uint16Array | Uint32Array;
  /** first, count pairs; the same number of parts in every LOD. */
  parts: Uint32Array;
}

export type ResourceCommand =
  | { op: 'createMesh'; id: number; layout: MeshLayout; vertices: Uint8Array; decode: MeshDecode; lods: MeshLod[] }
  | {
    op: 'createTexture'; id: number; target: TextureTarget; srgb: boolean; width: number; height: number;
    /** Level 0 of this texture first. */
    levels: Uint8Array[];
  }
  | {
    op: 'createMaterial'; id: number; baseColor: [number, number, number, number];
    /** Texture ids in TEXTURE_ROLES order, 0 for none. */
    textures: [number, number, number, number, number];
    /** scale x, y, offset x, y */
    uv: [number, number, number, number];
    wrap: 'repeat' | 'clamp'; vertexColor: 'none' | 'tint'; normalSpace: 'tangent' | 'world' | 'none';
  }
  | { op: 'release'; kind: 'mesh' | 'texture' | 'material'; id: number };

/** `seq` must be the previous batch's seq + 1, starting at 1. */
export interface ResourceBatch {
  seq: number;
  commands: ResourceCommand[];
}

export type MeshCommand = Extract<ResourceCommand, { op: 'createMesh' }>;
export type TextureCommand = Extract<ResourceCommand, { op: 'createTexture' }>;
export type MaterialCommand = Extract<ResourceCommand, { op: 'createMaterial' }>;

/**
 * The presence rule for a material: true when every non-zero texture id it names is held. One function, so every
 * executor (and the kernel, which mirrors it) decides readiness the same way.
 */
export function materialReady(textures: readonly number[], held: { has(id: number): boolean }): boolean {
  return textures.every((t) => t === 0 || held.has(t));
}

const BLOCK_TARGETS: ReadonlySet<TextureTarget> = new Set(['bc7', 'astc4x4', 'etc2']);

/** Bytes of one level: 16 per 4 x 4 block on a block target, 4 per texel on rgba8; a level's sides halve down to 1. */
export function levelBytes(target: TextureTarget, width: number, height: number, level: number): number {
  // Division, not a signed shift: sides are u32 on the wire, and `>>` turns a side of 2^31 or more negative.
  const w = Math.max(1, Math.floor(width / 2 ** level));
  const h = Math.max(1, Math.floor(height / 2 ** level));
  return BLOCK_TARGETS.has(target) ? Math.ceil(w / 4) * Math.ceil(h / 4) * 16 : w * h * 4;
}

/** Levels in a full chain from `width` x `height` down to 1 x 1. */
const fullChain = (width: number, height: number): number => Math.floor(Math.log2(Math.max(width, height))) + 1;

/**
 * The decoded xyz of every vertex, for the reference and for tests: `pms1` positions are
 * `positionOffset + (q / 65535) * positionScale` with q the stored u16, `terrain` positions are the stored f32.
 */
export function positionsOf(c: MeshCommand): Float32Array {
  const stride = LAYOUT_STRIDE[c.layout];
  const n = Math.floor(c.vertices.length / stride);
  const dv = new DataView(c.vertices.buffer, c.vertices.byteOffset, c.vertices.byteLength);
  const out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    for (let a = 0; a < 3; a++) {
      out[v * 3 + a] = c.layout === 'pms1'
        ? c.decode.positionOffset[a] + (dv.getUint16(v * stride + PMS1_LAYOUT_OFFSETS.position + a * 2, true) / 65535) * c.decode.positionScale[a]
        : dv.getFloat32(v * stride + TERRAIN_LAYOUT_OFFSETS.position + a * 4, true);
    }
  }
  return out;
}

/** Offset and scale that carry `values` (stride `n`, axis `a`) exactly at both ends of 0..65535. */
function quantRange(values: readonly number[], n: number, a: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = a; i < values.length; i += n) {
    lo = Math.min(lo, values[i]);
    hi = Math.max(hi, values[i]);
  }
  return values.length === 0 ? [0, 1] : [lo, hi - lo];
}

const quantise = (v: number, offset: number, scale: number): number => (scale === 0 ? 0 : Math.round(((v - offset) / scale) * 65535));

/**
 * Builds a `pms1` mesh from float positions (xyz per vertex) and per-LOD indices, for scenes and tests: the decode
 * spans each axis exactly, so the ends of every axis decode to themselves. Normal +Z, tangent +X with w = +1, color0
 * white; uv0 from `uvs` (uv per vertex) or 0. A LOD's parts default to one part of all its indices. Indices are 16-bit
 * when every vertex fits, else 32-bit.
 */
export function pms1Mesh(
  id: number, positions: readonly number[], lods: readonly { indices: readonly number[]; parts?: readonly number[] }[], uvs?: readonly number[],
): MeshCommand {
  const n = positions.length / 3;
  const pos = [0, 1, 2].map((a) => quantRange(positions, 3, a));
  const uv = [0, 1].map((a) => (uvs ? quantRange(uvs, 2, a) : [0, 1]) as [number, number]);
  const vertices = new Uint8Array(n * LAYOUT_STRIDE.pms1);
  const dv = new DataView(vertices.buffer);
  for (let v = 0; v < n; v++) {
    const o = v * LAYOUT_STRIDE.pms1;
    for (let a = 0; a < 3; a++) dv.setUint16(o + PMS1_LAYOUT_OFFSETS.position + a * 2, quantise(positions[v * 3 + a], pos[a][0], pos[a][1]), true);
    vertices.set([0, 0, 127, 0], o + PMS1_LAYOUT_OFFSETS.normal);
    vertices.set([127, 0, 0, 127], o + PMS1_LAYOUT_OFFSETS.tangent);
    for (let a = 0; a < 2; a++) dv.setUint16(o + PMS1_LAYOUT_OFFSETS.uv0 + a * 2, uvs ? quantise(uvs[v * 2 + a], uv[a][0], uv[a][1]) : 0, true);
    vertices.set([255, 255, 255, 255], o + PMS1_LAYOUT_OFFSETS.color0);
  }
  const wide = n > 65536;
  return {
    op: 'createMesh', id, layout: 'pms1', vertices,
    decode: {
      positionOffset: [pos[0][0], pos[1][0], pos[2][0]], positionScale: [pos[0][1], pos[1][1], pos[2][1]],
      uvOffset: [uv[0][0], uv[1][0]], uvScale: [uv[0][1], uv[1][1]],
    },
    lods: lods.map((l) => ({
      indices: wide ? Uint32Array.from(l.indices) : Uint16Array.from(l.indices),
      parts: Uint32Array.from(l.parts ?? [0, l.indices.length]),
    })),
  };
}

/** A material of `baseColor` alone: no textures, uv scale 1 and offset 0, repeat, no vertex colour, no normals. */
export function flatMaterial(id: number, baseColor: [number, number, number, number]): MaterialCommand {
  return { op: 'createMaterial', id, baseColor, textures: [0, 0, 0, 0, 0], uv: [1, 1, 0, 0], wrap: 'repeat', vertexColor: 'none', normalSpace: 'none' };
}

const isByte = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 255;
const isU32 = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0xffffffff;

const WRAPS = ['repeat', 'clamp'] as const;
const VERTEX_COLORS = ['none', 'tint'] as const;
const NORMAL_SPACES = ['tangent', 'world', 'none'] as const;

/**
 * Finite as the boundary carries it: a float32. A number that is finite as a double and overflows float32 (1e39) would
 * reach a kernel, or a GPU buffer, as infinity, so it is refused here, by every executor alike, and not only by the one
 * that happens to decode the binary form.
 */
const isFiniteF32 = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(Math.fround(v));
const ID_RULE = 'id must be an integer in 1..4294967295';
const OPS: readonly string[] = ['createMesh', 'createTexture', 'createMaterial', 'release'];
const RELEASE_KINDS: readonly string[] = ['mesh', 'texture', 'material'];
const isId = (v: unknown): boolean => isU32(v) && (v as number) >= 1;
const decodeNumbers = (d: MeshDecode): number[] => [...d.positionOffset, ...d.positionScale, ...d.uvOffset, ...d.uvScale];

function meshViolation(c: MeshCommand): string | undefined {
  if (c.layout !== 'pms1' && c.layout !== 'terrain') return 'layout must be pms1 or terrain';
  const stride = LAYOUT_STRIDE[c.layout];
  if (c.vertices.length === 0 || c.vertices.length % stride !== 0) return `vertices must be a non-empty multiple of the ${c.layout} stride ${stride}`;
  if (c.layout === 'pms1') {
    const d = decodeNumbers(c.decode);
    if (d.length !== 10 || !d.every(isFiniteF32)) return 'decode must be ten finite numbers on pms1';
  }
  if (c.lods.length === 0) return 'a mesh needs at least one LOD';
  const vertexCount = c.vertices.length / stride;
  const parts0 = c.lods[0].parts.length / 2;
  for (let k = 0; k < c.lods.length; k++) {
    const { indices, parts } = c.lods[k];
    if (k > 0 && (indices instanceof Uint16Array) !== (c.lods[0].indices instanceof Uint16Array)) return 'every LOD must have the same index width';
    if (parts.length === 0) return `LOD ${k} needs at least one part`;
    if (parts.length % 2 !== 0) return `LOD ${k} parts must be first, count pairs`;
    if (k > 0 && parts.length / 2 !== parts0) return `LOD ${k} has ${parts.length / 2} parts, LOD 0 has ${parts0}`;
    for (let p = 0; p < parts.length / 2; p++) {
      const first = parts[p * 2];
      const count = parts[p * 2 + 1];
      if (first + count > indices.length) return `LOD ${k} part ${p} runs past its ${indices.length} indices`;
      if (count % 3 !== 0) return `LOD ${k} part ${p} count ${count} is not a multiple of 3`;
    }
    for (let j = 0; j < indices.length; j++) {
      if (indices[j] >= vertexCount) return `LOD ${k} index ${indices[j]} at ${j} is not below the vertex count ${vertexCount}`;
    }
  }
  return undefined;
}

function textureViolation(c: TextureCommand, limits: CommandLimits | undefined): string | undefined {
  if (!TEXTURE_TARGETS.includes(c.target)) return `target must be one of ${TEXTURE_TARGETS.join(', ')}`;
  if (limits?.textureTargets && !limits.textureTargets.includes(c.target)) return `texture target ${c.target} is not supported by this executor`;
  if (!Number.isInteger(c.width) || !Number.isInteger(c.height) || c.width < 1 || c.height < 1) return 'texture sides must be integers of at least 1';
  if (c.levels.length === 0) return 'a texture needs at least one level';
  const chain = fullChain(c.width, c.height);
  if (c.levels.length > chain) return `${c.levels.length} levels is more than the full chain of ${chain}`;
  if (BLOCK_TARGETS.has(c.target) && (c.width % 4 !== 0 || c.height % 4 !== 0)) return 'on a block target both sides must be multiples of 4';
  if (limits && (c.width > limits.maxTextureSize || c.height > limits.maxTextureSize)) return `texture sides must be at most maxTextureSize ${limits.maxTextureSize}`;
  for (let l = 0; l < c.levels.length; l++) {
    const want = levelBytes(c.target, c.width, c.height, l);
    if (c.levels[l].length !== want) return `level ${l} is ${c.levels[l].length} bytes, levelBytes says ${want}`;
  }
  return undefined;
}

function materialViolation(c: MaterialCommand): string | undefined {
  if (!(Array.isArray(c.baseColor) && c.baseColor.length === 4 && c.baseColor.every(isByte))) return 'baseColor must be four integers in 0..255';
  if (!(Array.isArray(c.textures) && c.textures.length === 5 && c.textures.every(isU32))) {
    return 'textures must be five texture ids (integers 0..4294967295, 0 for none)';
  }
  if (!(Array.isArray(c.uv) && c.uv.length === 4 && c.uv.every(isFiniteF32))) return 'uv must be four finite numbers';
  if (!WRAPS.includes(c.wrap)) return 'wrap must be repeat or clamp';
  if (!VERTEX_COLORS.includes(c.vertexColor)) return 'vertexColor must be none or tint';
  if (!NORMAL_SPACES.includes(c.normalSpace)) return 'normalSpace must be tangent, world or none';
  return undefined;
}

/**
 * An executor's own limits for `commandViolation`: its largest texture side and, when given, the texture targets it
 * takes (`ExecutorInfo.textureTargets`). A target outside that list breaks a rule like any other, so the first broken
 * rule in command order still wins when one of the commands names a target the device lacks.
 */
export interface CommandLimits { maxTextureSize: number; textureTargets?: readonly TextureTarget[] }

/**
 * The rules every resource command must meet, the same in every executor and in the kernel, checked in this order.
 * Every command: `id` an integer in 1..4294967295 (0 means "none" in a material's texture list, so it names nothing).
 * Mesh: a known layout; `vertices.length` a non-zero multiple of the layout's stride; on `pms1` the ten decode numbers
 * finite; at least one LOD and one part; every LOD the same index width and part count; every part inside its index
 * buffer with a count that is a multiple of 3; every index below the vertex count. "Finite" means finite as float32, the
 * width the boundary carries (`Math.fround`): 1e39 is refused like infinity. Texture: a known target; a target
 * in `limits.textureTargets` (checked only when that list is given); sides
 * integers of at least 1; at least one level and no more than a full chain; on a block target both sides multiples
 * of 4; sides at most `limits.maxTextureSize` (checked only when `limits` is given); every level exactly `levelBytes`
 * long. Material: factor bytes 0..255, five texture ids (integers 0..4294967295, 0 for none), finite uv numbers, known
 * enumerations. Answers the first broken rule as `command <i>: <rule>`, or undefined when the command is valid. A
 * release has the id rule and a known kind here; whether its id is held is the ledger's `unknown-id`.
 *
 * A command that is not shaped as its type says (a JavaScript caller can pass anything: no object, an unknown `op`, a
 * mesh without `decode` or `lods`, a level that is not an array) breaks a rule too, and answers `command <i>:
 * malformed: <why>`: it never throws, so `applyResources` answers `failed` for it like for any other broken rule. The
 * binary form cannot carry such a command (its decoder refuses unknown codes), so this rule has no kernel twin.
 */
export function commandViolation(c: ResourceCommand, i: number, limits?: CommandLimits): string | undefined {
  let broken: string | undefined;
  try {
    if (typeof c !== 'object' || c === null) broken = 'malformed: not a command object';
    else if (!OPS.includes(c.op)) broken = `malformed: op must be one of ${OPS.join(', ')}`;
    else if (!isId(c.id)) broken = ID_RULE;
    else if (c.op === 'createMesh') broken = meshViolation(c);
    else if (c.op === 'createTexture') broken = textureViolation(c, limits);
    else if (c.op === 'createMaterial') broken = materialViolation(c);
    else if (!RELEASE_KINDS.includes(c.kind)) broken = 'malformed: release kind must be mesh, texture or material';
  } catch (e) {
    // A field of the wrong shape (a missing `decode`, `lods` that is no array): the rules read it and it threw.
    broken = `malformed: ${e instanceof Error ? e.message : String(e)}`;
  }
  return broken === undefined ? undefined : `command ${i}: ${broken}`;
}

export const RESOURCES_MAGIC = 0x32535250; // bytes 'P','R','S','2'
const HEADER_BYTES = 12;
const OP_MESH = 1;
const OP_MATERIAL = 2;
const OP_RELEASE = 3;
const OP_TEXTURE = 4;
const LAYOUT_CODE: Record<MeshLayout, number> = { pms1: 1, terrain: 2 };
const LAYOUTS: readonly MeshLayout[] = ['pms1', 'terrain'];
const KINDS = ['mesh', 'material', 'texture'] as const; // code = index + 1
/** n rounded up to a multiple of 4; arithmetic, not bitwise, so a hostile u32 count cannot wrap negative. */
const pad4 = (n: number): number => Math.ceil(n / 4) * 4;
const MESH_FIXED = 16 + 40; // layout, vertex bytes, index width, LOD count; 10 f32 of decode
const MATERIAL_BYTES = 4 + 20 + 16 + 4; // baseColor, five texture ids, four uv f32, four enum bytes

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
  } else if (c.op === 'createMesh') {
    if (!LAYOUTS.includes(c.layout)) fail('layout must be pms1 or terrain');
    if (c.lods.some((l) => (l.indices instanceof Uint16Array) !== (c.lods[0].indices instanceof Uint16Array))) fail('every LOD must have the same index width');
    if (c.lods.some((l) => l.parts.length % 2 !== 0)) fail('parts must be first, count pairs');
  } else if (c.op === 'createTexture') {
    if (!TEXTURE_TARGETS.includes(c.target)) fail(`target must be one of ${TEXTURE_TARGETS.join(', ')}`);
    if (!isU32(c.width) || !isU32(c.height)) fail('texture sides must be integers 0..4294967295');
  } else if (!KINDS.includes(c.kind)) {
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
 * Layout PRS2, little-endian, every section 4-byte aligned (padding is zero): header of three u32 (magic, seq,
 * command count); then per command u32 op (1 createMesh, 2 createMaterial, 3 release, 4 createTexture) and u32 id,
 * followed by
 * - createMesh: u32 layout (1 pms1, 2 terrain), u32 vertex byte length, u32 index width (16 or 32), u32 LOD count;
 *   f32 positionOffset x3, positionScale x3, uvOffset x2, uvScale x2; the vertex bytes as they are, padded; then per
 *   LOD u32 index count, u32 part count, the parts (u32 first, count per part), the indices (u16 or u32), padded.
 * - createMaterial: u8 baseColor x4; u32 textures x5; f32 uv x4; u8 wrap (0 repeat, 1 clamp), u8 vertexColor
 *   (0 none, 1 tint), u8 normalSpace (0 tangent, 1 world, 2 none), u8 reserved 0.
 * - release: u32 kind (1 mesh, 2 material, 3 texture).
 * - createTexture: u32 target (1 bc7, 2 astc4x4, 3 etc2, 4 rgba8), u32 srgb (0 or 1), u32 width, u32 height, u32
 *   level count; then per level u32 byte length and the bytes as they are, padded.
 * Arrays are copied in host byte order and every supported host is little-endian (`host` false throws). What the
 * encoding cannot carry (an id or texture id that is not a u32, a colour channel that is not an integer 0..255, an
 * unknown enumeration, LODs of different index widths, an odd parts array) throws a RangeError naming the command.
 * Every other broken rule (id 0, a non-finite decode or uv number among them) is carried, so a decoder (the kernel)
 * must refuse it itself.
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
      bytes.set(c.baseColor, at);
      at += 4;
      c.textures.forEach(u32);
      c.uv.forEach(f32);
      bytes.set([WRAPS.indexOf(c.wrap), VERTEX_COLORS.indexOf(c.vertexColor), NORMAL_SPACES.indexOf(c.normalSpace), 0], at);
      at += 4;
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
      u32(KINDS.indexOf(c.kind) + 1);
    }
  }
  return buf;
}

/**
 * Decodes PRS2, refusing every unknown value with its own reason, every count that runs past the buffer as
 * `truncated`, and any non-zero padding byte as `bad-reserved` (so one batch has exactly one encoding). Vertex, index, part and level arrays in the result are views into `buf` (little-endian on every
 * supported host), not copies.
 */
export function decodeResources(buf: ArrayBuffer): DecodeResult<ResourceBatch> {
  if (buf.byteLength < HEADER_BYTES) return { ok: false, reason: 'truncated' };
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== RESOURCES_MAGIC) return { ok: false, reason: 'bad-magic' };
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
      if (layoutCode !== 1 && layoutCode !== 2) return refuse('bad-layout');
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
      const baseColor: [number, number, number, number] = [dv.getUint8(at), dv.getUint8(at + 1), dv.getUint8(at + 2), dv.getUint8(at + 3)];
      at += 4;
      const textures: [number, number, number, number, number] = [u32(), u32(), u32(), u32(), u32()];
      const uv: [number, number, number, number] = [f32(), f32(), f32(), f32()];
      const [wrap, vertexColor, normalSpace, reserved] = [dv.getUint8(at), dv.getUint8(at + 1), dv.getUint8(at + 2), dv.getUint8(at + 3)];
      at += 4;
      if (wrap >= WRAPS.length || vertexColor >= VERTEX_COLORS.length || normalSpace >= NORMAL_SPACES.length) return refuse('bad-enum');
      if (reserved !== 0) return refuse('bad-reserved');
      commands.push({
        op: 'createMaterial', id, baseColor, textures, uv,
        wrap: WRAPS[wrap], vertexColor: VERTEX_COLORS[vertexColor], normalSpace: NORMAL_SPACES[normalSpace],
      });
    } else if (op === OP_RELEASE) {
      if (!has(4)) return refuse('truncated');
      const kind = u32();
      if (kind < 1 || kind > KINDS.length) return refuse('bad-kind');
      commands.push({ op: 'release', kind: KINDS[kind - 1], id });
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
