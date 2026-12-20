/**
 * The per-frame uniforms of a lit frame, as one block both backends upload: a std140 uniform block on WebGL2 and a
 * uniform buffer on WebGPU. Every member is a mat4 or a vec4, so the two languages lay it out alike and one packer
 * serves both; each backend declares the block from `FRAME_BLOCK` in its own syntax.
 *
 * The block is the frame as it is: the matrices, the camera's position (`eyeOf`), and the lighting block's vectors and
 * scalars. Nothing here comes from a look: a look's parameters are constants of its shaders (`lookConstants.ts`), and
 * the light is whatever the frame says.
 */
import { DEBUG_KINDS, eyeOf, invert, materialTime, multiply64 } from '@pof-std/engine-render3d';
import type { FrameLighting, FrameRequest } from '@pof-std/engine-render3d';

/**
 * The members in order. `skyInverse` is the inverse of projection x view, which the sky's view ray is unprojected
 * through; `eye` the camera's world position (w unused); `viewport` width and height in pixels; `fog` the density, the
 * height falloff and the exposure; `debug` the output's code (`debugCode`) and the range of a `radiance` output;
 * `shadowMatrix` the shadow block's `viewProjection` as it is (identity without a block) and `shadow` its `mapSize`,
 * `depthBias`, `normalBias` and `fadeStart` as they are, `mapSize` 0 when the frame has no shadow block; `material`
 * x the frame's material time (`materialTime(tick, alpha)`, seconds, computed here in double precision).
 */
export const FRAME_BLOCK = [
  ['projection', 'mat4'], ['view', 'mat4'], ['skyInverse', 'mat4'], ['eye', 'vec4'], ['viewport', 'vec4'], ['sunDirection', 'vec4'], ['sunRadiance', 'vec4'],
  ['skyZenith', 'vec4'], ['skyHorizon', 'vec4'], ['ground', 'vec4'], ['fog', 'vec4'], ['debug', 'vec4'], ['shadowMatrix', 'mat4'], ['shadow', 'vec4'],
  ['material', 'vec4'],
] as const;

export type FrameBlockMember = (typeof FRAME_BLOCK)[number][0];

/** The offset of each member, in floats. */
export const FRAME_BLOCK_OFFSETS: Readonly<Record<FrameBlockMember, number>> = /* @__PURE__ */ (() => {
  const out = {} as Record<FrameBlockMember, number>;
  let at = 0;
  for (const [name, type] of FRAME_BLOCK) {
    out[name] = at;
    at += type === 'mat4' ? 16 : 4;
  }
  return out;
})();

/** Floats in the block: four matrices and eleven vectors. */
export const FRAME_BLOCK_FLOATS = 4 * 16 + 11 * 4;
export const FRAME_BLOCK_BYTES = FRAME_BLOCK_FLOATS * 4;

/** The code of a lit frame's output in `debug.x`: 0 the look's colour, else the position of the debug kind in `DEBUG_KINDS`. A stored role never reaches a lit shader. */
export function debugCode(f: FrameRequest): number {
  return f.debugOutput === undefined ? 0 : DEBUG_KINDS.indexOf(f.debugOutput.kind);
}

/**
 * A matrix through which every pixel unprojects to the same ray, world up: the sky of a frame whose projection x view
 * has no inverse (`viewRay` answers world up for it). Depth 0 maps to the origin and depth 1 to (0, 1, 0).
 */
const UP_RAY = /* @__PURE__ */ Float64Array.of(0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);

const IDENTITY = /* @__PURE__ */ Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);

/** Writes the block of a lit frame (`f.lighting` present) into `out`, `FRAME_BLOCK_FLOATS` long. */
export function packFrameBlock(f: FrameRequest, out: Float32Array): void {
  const l = f.lighting as FrameLighting;
  const o = FRAME_BLOCK_OFFSETS;
  out.set(f.projection, o.projection);
  out.set(f.view, o.view);
  out.set(invert(multiply64(f.projection, f.view)) ?? UP_RAY, o.skyInverse);
  const eye = eyeOf(f.view);
  out.set([eye[0], eye[1], eye[2], 0], o.eye);
  out.set([f.viewport.width, f.viewport.height, 0, 0], o.viewport);
  out.set([l.sunDirection[0], l.sunDirection[1], l.sunDirection[2], 0], o.sunDirection);
  out.set([l.sunRadiance[0], l.sunRadiance[1], l.sunRadiance[2], 0], o.sunRadiance);
  out.set([l.skyZenith[0], l.skyZenith[1], l.skyZenith[2], 0], o.skyZenith);
  out.set([l.skyHorizon[0], l.skyHorizon[1], l.skyHorizon[2], 0], o.skyHorizon);
  out.set([l.ground[0], l.ground[1], l.ground[2], 0], o.ground);
  out.set([l.fogDensity, l.fogHeightFalloff, l.exposure, 0], o.fog);
  out.set([debugCode(f), f.debugOutput?.kind === 'radiance' ? f.debugOutput.max : 1, 0, 0], o.debug);
  const s = f.shadow;
  out.set(s ? s.viewProjection : IDENTITY, o.shadowMatrix);
  out.set(s ? [s.mapSize, s.depthBias, s.normalBias, s.fadeStart] : [0, 0, 0, 0], o.shadow);
  out.set([materialTime(f.tick, f.alpha), 0, 0, 0], o.material);
}
