/**
 * The variants a backend compiles: one program (WebGL2) or pipeline (WebGPU) per mesh layout, coverage, shading, pass
 * and path (the standard one, or water's in a lit frame) that a frame actually uses. A look is a variant, never a branch per pixel. The four unlit, opaque variants are
 * compiled at init, as they were before the executor drew lit, so an unlit frame of opaque materials compiles nothing;
 * every other variant, each look's sky and each shadow variant (`shadowKey`) is compiled the first time a frame needs
 * it and counted in `stats().pipelines`. No WebGL or WebGPU type here.
 */
import type { LookId } from '@pof-std/engine-materials';
import type { Coverage, FrameRequest, MeshLayout } from '@pof-std/engine-render3d';

/** What a frame's fragments are shaded in: one of the looks, or `unlit` (the base colour alone, or a stored texture role). */
export type Shading = 'unlit' | LookId;
/** `present` draws colour to the canvas; `capture` also writes the entity id (and, on WebGL2, the depth) to a second target. */
export type DrawPass = 'present' | 'capture';

export interface Variant {
  layout: MeshLayout;
  coverage: Coverage;
  shading: Shading;
  pass: DrawPass;
  /**
   * A material of kind `water` in a frame shaded in a look: the water path (`waterFragment` of the contract). Its coverage
   * is always `opaque`: `commandViolation` refuses a masked water material, so no masked water variant exists.
   */
  water?: true;
}

export const variantKey = (v: Variant): string => `${v.shading}/${v.layout}/${v.coverage}/${v.pass}${v.water ? '/water' : ''}`;
export const skyKey = (look: LookId, pass: DrawPass): string => `${look}/sky/${pass}`;
/**
 * The shadow pass draws depth only, the same for every look: one variant per mesh layout and coverage (a masked caster
 * samples its base colour's alpha, an opaque one draws no fragment work at all).
 */
export const shadowKey = (layout: MeshLayout, coverage: Coverage): string => `shadow/${layout}/${coverage}`;

/** The variants compiled at init, in the order both backends have always built them: capture then present, pms1 then terrain. */
export const INIT_VARIANTS: readonly Variant[] = (['capture', 'present'] as const).flatMap((pass) =>
  (['pms1', 'terrain'] as const).map((layout): Variant => ({ layout, coverage: 'opaque', shading: 'unlit', pass })));

/**
 * What a frame's fragments are shaded in. A frame without a lighting block is unlit. A stored texture role
 * (`debugOutput.kind: 'role'`) is the texel as sampled, with or without lighting, so it is drawn by the unlit variants,
 * which hold that output; every other debug output is an output of the look's own variant.
 */
export function shadingOf(f: FrameRequest): Shading {
  return f.lighting === undefined || f.debugOutput?.kind === 'role' ? 'unlit' : f.lighting.look;
}

/** Whether the frame shows the sky where nothing is drawn: a lit frame without a debug output. Otherwise the background is black. */
export const drawsSky = (f: FrameRequest): boolean => f.lighting !== undefined && f.debugOutput === undefined;
