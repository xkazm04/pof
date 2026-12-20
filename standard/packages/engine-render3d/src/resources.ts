/**
 * Resource commands of boundary version 3: meshes with LODs and parts in one of three vertex layouts, textures by level
 * in one of four targets, and materials that name up to five textures and say what they are drawn as (kind, family,
 * coverage). This file holds the types, the level size rule (`levelBytes`), the presence rule (`materialReady`) and the
 * reference decodes of a mesh (`positionsOf`, `uvsOf`, `normalsOf`). The rules are in `resourceRules.ts`, the PRS3
 * codec in `resourceCodec.ts`, the builders scenes and tests use in `sceneBuilders.ts`.
 */
import type { MaterialFamily, MaterialKind } from '@pof-std/contracts';

export type TextureTarget = 'bc7' | 'astc4x4' | 'etc2' | 'rgba8';
/** Every target, in the order a run prefers them (D3). Each stores four channels, so every texture has an alpha channel. */
export const TEXTURE_TARGETS: readonly TextureTarget[] = ['bc7', 'astc4x4', 'etc2', 'rgba8'];
export const TEXTURE_ROLES = ['baseColor', 'normal', 'orm', 'emissive', 'light'] as const;
export type TextureRole = (typeof TEXTURE_ROLES)[number];
/**
 * The vertex layouts: `pms1` (a placed mesh), `terrain` (a terrain patch) and `skin1` (a skinned mesh: `pms1`'s 24 bytes
 * followed by four joint indices and four weights, see `skinning.ts`). An executor that does not report
 * `capabilities.skinning` refuses a `skin1` mesh (`unsupported-layout`).
 */
export type MeshLayout = 'pms1' | 'terrain' | 'skin1';
export const LAYOUT_STRIDE: Record<MeshLayout, number> = { pms1: 24, terrain: 20, skin1: 32 };
/**
 * The layouts an executor without the skinning capability holds: its own tables are keyed by these, since its ledger
 * refuses a `skin1` mesh before any of them is read.
 */
export type UnskinnedLayout = Exclude<MeshLayout, 'skin1'>;
/** Every layout, in the order of its PRS3 code (code = index + 1). */
export const MESH_LAYOUTS: readonly MeshLayout[] = ['pms1', 'terrain', 'skin1'];

/**
 * The boundary's own tables of material kinds and families, in the order of their wire codes (a kind's code is its
 * index; a family's is 1 + its index, 0 for none). They restate `MATERIAL_KINDS` and `MATERIAL_FAMILIES` of
 * `@pof-std/contracts`, which this package imports as types only: the decode worker and every executor load the
 * boundary, and the contracts entry carries every contract parser. A test holds the lists equal.
 */
export const MATERIAL_KIND_CODES = ['standard', 'water'] as const satisfies readonly MaterialKind[];
export const MATERIAL_FAMILY_CODES = ['ground', 'stone', 'timber', 'plaster', 'fabric', 'metal', 'vegetation', 'painted'] as const satisfies readonly MaterialFamily[];
export const COVERAGES = ['opaque', 'masked'] as const;
/** `opaque` ignores alpha; `masked` cuts every fragment whose alpha is below the material's `alphaCutoff`, in every pass. */
export type Coverage = (typeof COVERAGES)[number];

/**
 * Byte offsets in a `pms1` vertex: position u16 x4 (the fourth is padding), normal i8 x4, tangent i8 x4 (w is the
 * bitangent's sign), uv0 u16 x2, color0 u8 x4. The twin of `PMS1_OFFSETS` in `engine-world/src/pms1Layout.ts`, restated
 * here because the boundary imports no world package; the two must stay equal.
 */
export const PMS1_LAYOUT_OFFSETS = { position: 0, normal: 8, tangent: 12, uv0: 16, color0: 20 } as const;
/**
 * Byte offsets in a `skin1` vertex: those of `pms1` for its first 24 bytes, then the four joint indices (u8 x4) at 24 and
 * their four weights (unorm8 x4) at 28, the weights of every vertex summing to 255.
 */
export const SKIN1_LAYOUT_OFFSETS = { ...PMS1_LAYOUT_OFFSETS, joints: 24, weights: 28 } as const;
/** true for a layout whose position and uv are stored as u16 under the mesh's `decode` (`pms1` and `skin1`). */
export const layoutIsQuantised = (layout: MeshLayout): boolean => layout === 'pms1' || layout === 'skin1';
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
    /** What the material is drawn as (`MATERIAL_KIND_CODES`): `standard`, or `water`, which takes the water path. */
    kind: MaterialKind;
    /** The look family (`MATERIAL_FAMILY_CODES`): it feeds look parameters and never a pipeline. Omitted when no family fits: the look's slot 0. */
    family?: MaterialFamily;
    coverage: Coverage;
    /** Above 0 and below 1. Required with `masked`, refused with `opaque`. */
    alphaCutoff?: number;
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

/**
 * true when drawing the material reads a vertex tangent: its normal texture is in tangent space. A row that joins such
 * a material to a mesh whose layout has no tangent (`terrain`) cannot be shaded as the contract says, so `planDraw` skips
 * and counts it. A material command names no mesh, so this cannot be a rule of `commandViolation`.
 */
export function needsTangent(m: { normalSpace: 'tangent' | 'world' | 'none'; textures: readonly number[] }): boolean {
  return m.normalSpace === 'tangent' && m.textures[1] !== 0;
}

/** true for a layout whose vertices carry a normal and a tangent. */
export const layoutHasTangents = (layout: MeshLayout): boolean => layout === 'pms1' || layout === 'skin1';

/** Targets whose levels are 4 x 4 blocks of 16 bytes. */
export const BLOCK_TARGETS: ReadonlySet<TextureTarget> = new Set(['bc7', 'astc4x4', 'etc2']);

/** Bytes of one level: 16 per 4 x 4 block on a block target, 4 per texel on rgba8; a level's sides halve down to 1. */
export function levelBytes(target: TextureTarget, width: number, height: number, level: number): number {
  // Division, not a signed shift: sides are u32 on the wire, and `>>` turns a side of 2^31 or more negative.
  const w = Math.max(1, Math.floor(width / 2 ** level));
  const h = Math.max(1, Math.floor(height / 2 ** level));
  return BLOCK_TARGETS.has(target) ? Math.ceil(w / 4) * Math.ceil(h / 4) * 16 : w * h * 4;
}

/**
 * The decoded xyz of every vertex, for the reference and for tests: `pms1` and `skin1` positions are
 * `positionOffset + (q / 65535) * positionScale` with q the stored u16, `terrain` positions are the stored f32.
 */
export function positionsOf(c: MeshCommand): Float32Array {
  const stride = LAYOUT_STRIDE[c.layout];
  const n = Math.floor(c.vertices.length / stride);
  const dv = new DataView(c.vertices.buffer, c.vertices.byteOffset, c.vertices.byteLength);
  const out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    for (let a = 0; a < 3; a++) {
      out[v * 3 + a] = layoutIsQuantised(c.layout)
        ? c.decode.positionOffset[a] + (dv.getUint16(v * stride + PMS1_LAYOUT_OFFSETS.position + a * 2, true) / 65535) * c.decode.positionScale[a]
        : dv.getFloat32(v * stride + TERRAIN_LAYOUT_OFFSETS.position + a * 4, true);
    }
  }
  return out;
}

/**
 * The decoded uv of every vertex, before the material's scale and offset: `pms1` and `skin1` uv is `uvOffset + (q / 65535) *
 * uvScale` with q the stored u16, `terrain` uv is the stored f32.
 */
export function uvsOf(c: MeshCommand): Float32Array {
  const stride = LAYOUT_STRIDE[c.layout];
  const n = Math.floor(c.vertices.length / stride);
  const dv = new DataView(c.vertices.buffer, c.vertices.byteOffset, c.vertices.byteLength);
  const out = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) {
    for (let a = 0; a < 2; a++) {
      out[v * 2 + a] = layoutIsQuantised(c.layout)
        ? c.decode.uvOffset[a] + (dv.getUint16(v * stride + PMS1_LAYOUT_OFFSETS.uv0 + a * 2, true) / 65535) * c.decode.uvScale[a]
        : dv.getFloat32(v * stride + TERRAIN_LAYOUT_OFFSETS.uv0 + a * 4, true);
    }
  }
  return out;
}

/**
 * The decoded normal of every `pms1` and `skin1` vertex, as stored (not normalised again): each signed byte b is `max(b / 127, -1)`,
 * the signed-normalised rule of WebGL2 and WebGPU. A `terrain` vertex has no normal: undefined.
 */
export function normalsOf(c: MeshCommand): Float32Array | undefined {
  if (!layoutIsQuantised(c.layout)) return undefined;
  const stride = LAYOUT_STRIDE[c.layout];
  const n = Math.floor(c.vertices.length / stride);
  const dv = new DataView(c.vertices.buffer, c.vertices.byteOffset, c.vertices.byteLength);
  const out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    for (let a = 0; a < 3; a++) out[v * 3 + a] = Math.max(dv.getInt8(v * stride + PMS1_LAYOUT_OFFSETS.normal + a) / 127, -1);
  }
  return out;
}
