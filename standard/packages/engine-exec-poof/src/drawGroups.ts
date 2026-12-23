/**
 * What both of Poof's backends share about drawing, with no WebGL or WebGPU type. What to draw is decided by `planDraw`
 * from `@pof-std/engine-render3d`; this file packs that plan into the per-instance layout both backends upload, says
 * which index range a group draws, and turns a material into the flags its shader reads.
 *
 * An instance is 88 bytes (`INSTANCE_OFFSETS`): the model matrix as 16 f32, the entity id as u32, the material's base
 * colour factor as 4 u8 (sRGB bytes, decoded in the shader), the row's tint as 3 f32 (decoded from its sRGB bytes here,
 * so a white tint is exactly 1 and multiplies nothing away), then 4 u8: the tint's alpha and the row's sun and sky
 * samples, each normalised by the vertex fetch, and one byte of padding.
 */
import { familyIndex } from '@pof-std/engine-materials';
import { layoutHasTangents, materialReady, needsTangent, srgbToLinear } from '@pof-std/engine-render3d';
import type { DrawPlan, MaterialCommand, MaterialPresence, MeshLayout, MeshPresence, RenderWorldView, Rgba, ShadowPlan } from '@pof-std/engine-render3d';

export const INSTANCE_BYTES = 88;
/** Byte offsets in an instance. */
export const INSTANCE_OFFSETS = { model: 0, entity: 64, factor: 68, tint: 72, light: 84 } as const;

/** The codes of a material's `normalSpace` in its flags. */
export const NORMAL_SPACE_CODE = { none: 0, world: 1, tangent: 2 } as const;

/** A held material as both backends draw it. */
export interface PoofMaterial {
  /** The base colour factor, sRGB-encoded bytes. */
  color: Rgba;
  /** Texture ids in TEXTURE_ROLES order, 0 for none. */
  textures: readonly number[];
  /** uv scale x, y, offset x, y. */
  uv: readonly [number, number, number, number];
  wrap: 'repeat' | 'clamp';
  /** The vertex colour multiplies the result (`vertexColor: 'tint'`). */
  tint: boolean;
  /** Its normal texture is in tangent space: a row that joins it to a mesh without tangents is skipped (`planDraw`). */
  needsTangent: boolean;
  /** `masked` coverage: a fragment whose alpha is below `alphaCutoff` is cut, in every pass. */
  masked: boolean;
  /** The cutoff of a masked material; 0 on an opaque one, which cuts nothing. */
  alphaCutoff: number;
  /** `NORMAL_SPACE_CODE` of the material's normal space. */
  normalSpace: number;
  /** The slot of the material's family in a look's per-family tables (`familyIndex`): 0 without a family. */
  family: number;
  /** Kind `water`: it takes the water path in a lit frame. */
  water: boolean;
}

export function poofMaterial(c: MaterialCommand): PoofMaterial {
  return {
    color: [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]],
    textures: [...c.textures],
    uv: [c.uv[0], c.uv[1], c.uv[2], c.uv[3]],
    wrap: c.wrap,
    tint: c.vertexColor === 'tint',
    needsTangent: needsTangent(c),
    masked: c.coverage === 'masked',
    alphaCutoff: c.coverage === 'masked' ? (c.alphaCutoff as number) : 0,
    normalSpace: NORMAL_SPACE_CODE[c.normalSpace],
    family: familyIndex(c.family),
    water: c.kind === 'water',
  };
}

/**
 * The planDraw view of a held material: itself, ready only when every texture it names is held, whether it reads a
 * vertex tangent, and for the shadow plan whether it is masked and its base-colour texture held (a masked caster cuts by
 * that texture's alpha; an opaque caster needs no texture). Every kind is drawn: a `water` material takes the water
 * path in a frame shaded in a look, and is drawn like any other by the unlit variants.
 */
export const materialEntry = <M extends PoofMaterial>(m: M | undefined, textures: { has(id: number): boolean }): MaterialPresence<M> | undefined =>
  m && {
    material: m, ready: materialReady(m.textures, textures), needsTangent: m.needsTangent,
    masked: m.masked, baseColorReady: m.textures[0] !== 0 && textures.has(m.textures[0]),
  };

/** A mesh with one parts table per LOD (first, count pairs), as both backends keep it on the CPU. */
export interface LodParts { layout: MeshLayout; lods: readonly { parts: Uint32Array }[] }

/** The planDraw view of a held mesh: itself, its LOD count, its part count and whether its layout has tangents. */
export const meshEntry = <M extends LodParts>(m: M | undefined): MeshPresence<M> | undefined =>
  m && { mesh: m, lods: m.lods.length, parts: m.lods[0].parts.length / 2, tangents: layoutHasTangents(m.layout) };

/** The index range of `part` in LOD `lod` (planDraw has already clamped the LOD and checked the part). */
export function drawRange(m: LodParts, lod: number, part: number): { from: number; count: number } {
  const parts = m.lods[lod].parts;
  return { from: parts[part * 2], count: parts[part * 2 + 1] };
}

/** 32-bit words per instance. */
const INSTANCE_WORDS = INSTANCE_BYTES / 4;

/**
 * The bits of the float32 an sRGB byte decodes to (`srgbToLinear`, the boundary's own decode): what a row's tint is
 * packed as. Entry 255 is exactly 1, so a white tint leaves every product it enters unchanged, bit for bit.
 */
const TINT_BITS = /* @__PURE__ */ (() => {
  const linear = new Float32Array(256);
  for (let b = 0; b < 256; b++) linear[b] = srgbToLinear(b);
  return new Uint32Array(linear.buffer);
})();

/**
 * Writes the plan's instances into `staging` (at least `instances * INSTANCE_BYTES` long); returns the bytes written.
 * This runs for every instance of every frame, so it makes no object per row: the model matrix is copied as sixteen
 * 32-bit words (the bits as they are, whatever float they spell), not through a `subarray` view of the row, and the
 * tint's three channels are looked up as the bits of their decoded floats.
 */
export function packInstances<M, T extends { color: Rgba }>(view: RenderWorldView, plan: DrawPlan<M, T>, staging: ArrayBuffer): number {
  bindPacker(view, staging);
  const groups = plan.groups;
  for (let k = 0; k < groups.length; k++) packRows(view, groups[k].rows, groups[k].first, groups[k].material.color);
  return plan.instances * INSTANCE_BYTES;
}

/**
 * The packer's views of the staging buffer and of the world's transforms as 32-bit words, made again only when the
 * buffer or the transforms array is another one: a frame makes no object here, neither per group nor per row.
 */
let packedStaging: ArrayBuffer | undefined;
let stagingWords: Uint32Array<ArrayBufferLike> = new Uint32Array(0);
let stagingBytes: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
let packedTransforms: Float32Array | undefined;
let transformWords: Uint32Array<ArrayBufferLike> = new Uint32Array(0);

function bindPacker(view: RenderWorldView, staging: ArrayBuffer): void {
  if (packedStaging !== staging) {
    packedStaging = staging;
    stagingWords = new Uint32Array(staging);
    stagingBytes = new Uint8Array(staging);
  }
  const transforms = view.transforms;
  if (packedTransforms !== transforms) {
    packedTransforms = transforms;
    transformWords = new Uint32Array(transforms.buffer, transforms.byteOffset, transforms.length);
  }
}

/** Writes one group's rows from instance `first` on, each carrying `color` as its factor (`bindPacker` first); see `packInstances`. */
function packRows(view: RenderWorldView, rows: readonly number[], first: number, color: Rgba): void {
  const u32 = stagingWords;
  const u8 = stagingBytes;
  const words = transformWords;
  const ids = view.entityIds;
  const tints = view.tints;
  const lights = view.lights;
  let o = first * INSTANCE_WORDS;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const from = r * 16;
    for (let k = 0; k < 16; k++) u32[o + k] = words[from + k];
    u32[o + 16] = ids[r];
    const c = (o + 17) * 4;
    u8[c] = color[0];
    u8[c + 1] = color[1];
    u8[c + 2] = color[2];
    u8[c + 3] = color[3];
    const t = r * 4;
    u32[o + 18] = TINT_BITS[tints[t]];
    u32[o + 19] = TINT_BITS[tints[t + 1]];
    u32[o + 20] = TINT_BITS[tints[t + 2]];
    const l = (o + 21) * 4;
    u8[l] = tints[t + 3];
    u8[l + 1] = lights[r * 2];
    u8[l + 2] = lights[r * 2 + 1];
    u8[l + 3] = 0;
    o += INSTANCE_WORDS;
  }
}

/** The factor a shadow instance carries where its group has no material (an opaque caster cuts nothing). */
const OPAQUE_CASTER: Rgba = [255, 255, 255, 255];

/**
 * Writes the shadow plan's casters into `staging` in the instance layout, from instance `base` on (after the colour
 * plan's instances, so both passes share one buffer); returns the bytes written from `base` on. An opaque group has no
 * material: its factor is white and opaque, which nothing reads. A masked group's factor is its material's, whose alpha
 * enters the cut.
 */
export function packShadowInstances<M, T extends { color: Rgba }>(view: RenderWorldView, plan: ShadowPlan<M, T>, staging: ArrayBuffer, base: number): number {
  bindPacker(view, staging);
  const groups = plan.groups;
  for (let k = 0; k < groups.length; k++) packRows(view, groups[k].rows, base + groups[k].first, groups[k].material?.color ?? OPAQUE_CASTER);
  return plan.instances * INSTANCE_BYTES;
}

/**
 * The bits of a material's `flags` as both shaders read them: bit 0 the vertex colour tints; bits 1..5 the material
 * fills role 0..4; bits 6..10 that role's held texture is sRGB (the shader encodes its sample back for `debugRole` and
 * for a role that holds data, and decodes a linear texture that holds colour itself); bits 11..12 the normal space
 * (`NORMAL_SPACE_CODE`); bits 13..16 the family's slot in a look's per-family tables.
 */
export const FLAG = {
  tint: 1,
  present: (role: number): number => 2 << role,
  srgb: (role: number): number => 64 << role,
  normalSpace: (code: number): number => code << 11,
  family: (slot: number): number => slot << 13,
} as const;

/** The flags of `m`; `srgbOf(id)` answers whether the held texture `id` is sRGB (undefined when it is not held). */
export function materialFlags(m: PoofMaterial, srgbOf: (id: number) => boolean | undefined): number {
  let f = (m.tint ? FLAG.tint : 0) | FLAG.normalSpace(m.normalSpace) | FLAG.family(m.family);
  m.textures.forEach((id, role) => {
    if (id === 0) return;
    f |= FLAG.present(role);
    if (srgbOf(id) === true) f |= FLAG.srgb(role);
  });
  return f;
}

/**
 * Instances a growing instance buffer holds for `n`: at least 64 and a power of two, or exactly `n` where that many
 * would pass `limit` bytes (the kernel's rule). `instanceRefusal` has already said whether `n` itself fits.
 */
export function instanceCapacityFor(n: number, limit = Infinity): number {
  const doubled = Math.max(64, 1 << Math.ceil(Math.log2(Math.max(n, 1))));
  return doubled * INSTANCE_BYTES > limit ? Math.max(n, 1) : doubled;
}

/**
 * Why a frame cannot be drawn whose `instances` (the colour pass's and the casters', which share one buffer) pass
 * `limit` bytes, in the kernel's words, or undefined when they fit: a locked list may repeat a handle, so only its length
 * bounds them (Lists in the executor contract).
 */
export function instanceRefusal(instances: number, limit: number): string | undefined {
  const bytes = instances * INSTANCE_BYTES;
  return bytes > limit ? `the frame's ${instances} instances need ${bytes} bytes, over the instance buffer limit of ${limit} bytes` : undefined;
}
