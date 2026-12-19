/**
 * What both of Poof's backends share about drawing, with no WebGL or WebGPU type. What to draw is decided by `planDraw`
 * from `@pof-std/engine-render3d`; this file packs that plan into the per-instance layout both backends upload (72 bytes
 * per instance: model matrix as 16 f32, entity id as u32, the material's base colour as 4 u8), says which index range a
 * group draws, and turns a material into the flags its shader reads.
 */
import { materialReady } from '@pof-std/engine-render3d';
import type { DrawPlan, MaterialCommand, RenderWorldView, Rgba } from '@pof-std/engine-render3d';

export const INSTANCE_BYTES = 72;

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
}

export function poofMaterial(c: MaterialCommand): PoofMaterial {
  return {
    color: [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]],
    textures: [...c.textures],
    uv: [c.uv[0], c.uv[1], c.uv[2], c.uv[3]],
    wrap: c.wrap,
    tint: c.vertexColor === 'tint',
  };
}

/** The planDraw view of a held material: itself, ready only when every texture it names is held. */
export const materialEntry = <M extends PoofMaterial>(m: M | undefined, textures: { has(id: number): boolean }): { material: M; ready: boolean } | undefined =>
  m && { material: m, ready: materialReady(m.textures, textures) };

/** A mesh with one parts table per LOD (first, count pairs), as both backends keep it on the CPU. */
export interface LodParts { lods: readonly { parts: Uint32Array }[] }

/** The planDraw view of a held mesh: itself, its LOD count and its part count. */
export const meshEntry = <M extends LodParts>(m: M | undefined): { mesh: M; lods: number; parts: number } | undefined =>
  m && { mesh: m, lods: m.lods.length, parts: m.lods[0].parts.length / 2 };

/** The index range of `part` in LOD `lod` (planDraw has already clamped the LOD and checked the part). */
export function drawRange(m: LodParts, lod: number, part: number): { from: number; count: number } {
  const parts = m.lods[lod].parts;
  return { from: parts[part * 2], count: parts[part * 2 + 1] };
}

/** Writes the plan's instances into `staging` (at least `instances * INSTANCE_BYTES` long); returns the bytes written. */
export function packInstances<M, T extends { color: Rgba }>(view: RenderWorldView, plan: DrawPlan<M, T>, staging: ArrayBuffer): number {
  const f32 = new Float32Array(staging);
  const u32 = new Uint32Array(staging);
  const u8 = new Uint8Array(staging);
  for (const g of plan.groups) {
    let at = g.first;
    for (const r of g.rows) {
      const o = at * (INSTANCE_BYTES / 4);
      f32.set(view.transforms.subarray(r * 16, r * 16 + 16), o);
      u32[o + 16] = view.entityIds[r];
      u8.set(g.material.color, (o + 17) * 4);
      at++;
    }
  }
  return plan.instances * INSTANCE_BYTES;
}

/**
 * The bits of a material's `flags` as both shaders read them: bit 0 the vertex colour tints; bits 1..5 the material
 * fills role 0..4; bits 6..10 that role's held texture is sRGB (the shader encodes its sample back for `debugRole`,
 * and decodes a linear base-colour texel itself).
 */
export const FLAG = {
  tint: 1,
  present: (role: number): number => 2 << role,
  srgb: (role: number): number => 64 << role,
} as const;

/** The flags of `m`; `srgbOf(id)` answers whether the held texture `id` is sRGB (undefined when it is not held). */
export function materialFlags(m: PoofMaterial, srgbOf: (id: number) => boolean | undefined): number {
  let f = m.tint ? FLAG.tint : 0;
  m.textures.forEach((id, role) => {
    if (id === 0) return;
    f |= FLAG.present(role);
    if (srgbOf(id) === true) f |= FLAG.srgb(role);
  });
  return f;
}

/** The contract's viewport rule: a side of 0 or above the device's largest texture side is refused, never clamped. */
export function viewportError(v: { width: number; height: number }, maxTextureSize: number): string | undefined {
  const ok = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= maxTextureSize;
  return ok(v.width) && ok(v.height) ? undefined : `viewport ${v.width}x${v.height} is outside 1..${maxTextureSize}`;
}

/** Instances a growing instance buffer holds for `n`: at least 64, a power of two. */
export const instanceCapacityFor = (n: number): number => Math.max(64, 1 << Math.ceil(Math.log2(Math.max(n, 1))));
