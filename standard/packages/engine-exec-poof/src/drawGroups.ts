/**
 * Poof's per-instance bytes, shared by both of its backends. What to draw is decided by `planDraw` from
 * `@pof-std/engine-render3d`; this packs that plan into the layout both backends upload (72 bytes per instance):
 * model matrix (16 f32), entity id (u32), colour (4 u8). No WebGL or WebGPU type appears here.
 */
import { materialReady } from '@pof-std/engine-render3d';
import type { DrawPlan, RenderWorldView, Rgba } from '@pof-std/engine-render3d';

export const INSTANCE_BYTES = 72;

/** Writes the plan's instances into `staging` (at least `instances * INSTANCE_BYTES` long); returns the bytes written. */
export function packInstances<M>(view: RenderWorldView, plan: DrawPlan<M, Rgba>, staging: ArrayBuffer): number {
  const f32 = new Float32Array(staging);
  const u32 = new Uint32Array(staging);
  const u8 = new Uint8Array(staging);
  for (const g of plan.groups) {
    let at = g.first;
    for (const r of g.rows) {
      const o = at * (INSTANCE_BYTES / 4);
      f32.set(view.transforms.subarray(r * 16, r * 16 + 16), o);
      u32[o + 16] = view.entityIds[r];
      u8.set(g.material, (o + 17) * 4);
      at++;
    }
  }
  return plan.instances * INSTANCE_BYTES;
}

/**
 * Poof's phase 1a material (boundary version 2, until its own task): the base colour, drawn flat, and the texture ids it
 * names. Textures are not supported yet, so a material that names one is never ready and its rows skip.
 */
export interface FlatMaterial { color: Rgba; textures: readonly number[] }

export const NO_TEXTURES = 'textures are not supported yet';

/** The planDraw view of a held material: its colour, ready only when every texture it names is held. */
export const materialEntry = (m: FlatMaterial | undefined, textures: ReadonlyMap<number, unknown>): { material: Rgba; ready: boolean } | undefined =>
  m && { material: m.color, ready: materialReady(m.textures, textures) };

/** Instances a growing instance buffer holds for `n`: at least 64, a power of two. */
export const instanceCapacityFor = (n: number): number => Math.max(64, 1 << Math.ceil(Math.log2(Math.max(n, 1))));

/** out = a * b, column-major 4x4 (the backends' view-projection). */
export function mul(out: Float32Array, a: ArrayLike<number>, b: ArrayLike<number>): void {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
}
