/**
 * A frame of boundary version 3: everything that decides one picture. The spine decides and the executor obeys, so the
 * frame carries what is drawn (the locked list), how it is lit (the look by id and hash, the sun, the sky, fog and
 * exposure), what casts into the shadow map and under which projection, and which debug output replaces the colour. An
 * executor chooses none of it and has no default for any of it: `frameViolation` (`frameRules.ts`) refuses a frame it
 * cannot honour. The PFR3 codec is in `frameCodec.ts`.
 */
import type { LookId, Vec3 } from '@pof-std/engine-materials';
import type { TextureRole } from './resources.ts';

export interface LockedDrawList {
  handles: Uint32Array;
  lods: Uint8Array;
}

/** In a caster list's `parts`: draw the part the caster's world row names. */
export const ROW_PART = 0xffff;

/**
 * The shadow pass's locked list, one entry per caster: its handle, the LOD to draw and the mesh part to draw. `parts[i]`
 * is `ROW_PART` (0xffff) for the row's own part, or a part index that replaces it: terrain casts through its
 * surface-only part, which is not the part its colour row draws. A handle may be listed that the colour list does not
 * draw, and a colour row that is not listed casts nothing.
 */
export interface ShadowCasterList {
  handles: Uint32Array;
  lods: Uint8Array;
  parts: Uint16Array;
}

/**
 * How the frame is lit: the scene-wide members of `LightInputs` (`@pof-std/engine-materials`). The per-pixel ones (sun
 * visibility, view, distance, height, the camera's height) come from the geometry, the light data and the view matrix.
 */
export interface FrameLighting {
  /** The look every lit pixel of the frame is shaded in. The codec carries any id of 1 to 16 printable ASCII characters; `frameViolation` refuses one this build does not have. */
  look: LookId;
  /** `lookHash` of the definition the frame was built for, a u32. An executor built with another definition refuses the frame. */
  lookHash: number;
  /** A unit vector pointing TOWARD the sun, world space. */
  sunDirection: Vec3;
  /** Linear RGB: the radiance a white diffuse surface facing the sun reflects. */
  sunRadiance: Vec3;
  /** Linear RGB radiances of the dome: overhead, at the horizon (fog goes toward it), and of the lit ground. */
  skyZenith: Vec3;
  skyHorizon: Vec3;
  ground: Vec3;
  /** Fog density per metre at world height 0, and how fast it falls with height, per metre. */
  fogDensity: number;
  fogHeightFalloff: number;
  /** Multiplies linear radiance before the look's display curve. */
  exposure: number;
}

/** The one shadow map of the frame: its projection and its casters. It needs `lighting`. Without it, sun visibility is the baked value alone. */
export interface FrameShadow {
  /**
   * Column-major 4x4, world to shadow clip: x and y in -1..1 across the map (x = -1 its left column, y = +1 its top
   * row), depth 0 at the light's near plane and 1 at its far plane. Affine: its bottom row is 0, 0, 0, 1 within
   * 0.000001 (an orthographic projection of a rigid view), so there is no divide. It spans a finite width, and its height
   * is its width within 1 %: the map is square (the frame rules refuse another shape).
   */
  viewProjection: Float32Array;
  /** Texels per side of the square map. */
  mapSize: number;
  /**
   * Metres of world per texel: the projection's width over `mapSize`, within 1 % (the frame rules refuse another value).
   * It is what `normalBias` and the 3 by 3 filter are measured against.
   */
  texelWorld: number;
  /** Metres: the receiver is compared this much nearer the light (`shadowReceive`). At least 0. */
  depthBias: number;
  /** Metres: the receiver is moved this far along its geometric normal before the lookup, not before the fade. At least 0. */
  normalBias: number;
  /**
   * Where the map's answer starts to give way to the baked value, as a share of the way from the map's centre to its
   * edge (`max(|x|, |y|)` of the shadow clip position): at least 0 and below 1. From `fadeStart` to 1 visibility blends
   * linearly to the baked value; beyond the edge it is the baked value.
   */
  fadeStart: number;
  draw: ShadowCasterList;
}

/** The kinds of debug output, in the order of their codes after the five texture roles. */
export const DEBUG_KINDS = ['role', 'normal', 'visibility', 'ambient', 'roughness', 'radiance'] as const;
export type DebugKind = (typeof DEBUG_KINDS)[number];

/**
 * What a frame shows instead of its colour; each is an 8-bit encoding every executor writes alike (`litRules.ts`
 * computes them). `role`: that texture role's stored texel bytes as sampled, 255, 0, 255 where the material has no
 * texture in it (version 2's `debugRole`). The others are outputs of the lit path and need `lighting`: `normal` the
 * shading normal in world space as `n * 0.5 + 0.5`; `visibility` the direct sun visibility, grey; `ambient` the ambient
 * term's linear radiance; `roughness` the roughness, grey; `radiance` the linear radiance after fog, divided by `max`.
 * Each value is clamped to 0..1, times 255, rounded to nearest; alpha is 255.
 */
export type DebugOutput =
  | { kind: 'role'; role: TextureRole }
  | { kind: 'normal' | 'visibility' | 'ambient' | 'roughness' }
  | { kind: 'radiance'; max: number };

export interface FrameRequest {
  /** The frame's number: an integer in 0..4294967295. */
  frame: number;
  /** The simulation tick the frame shows: an integer in 0..4294967295. */
  tick: number;
  /** How far the frame is between `tick` and the next: a finite number in 0..1 inclusive. */
  alpha: number;
  /** Column-major 4x4. The camera's position, and so its height, is this matrix's: the frame does not repeat them. */
  view: Float32Array;
  /** Column-major 4x4; depth 0 (near) to 1 (far). */
  projection: Float32Array;
  /** Each side an integer in 1..`maxTextureSize` (the contract's viewport rule); an executor refuses anything else and clamps nothing. */
  viewport: { width: number; height: number };
  resetHistory: boolean;
  /** Present: locked execution of exactly this list. Absent: every live instance is drawn at LOD 0 (`planDraw`); no executor chooses. */
  draw?: LockedDrawList;
  /** Present: the frame is lit in this look. Absent: it is drawn unlit, the base colour alone, as version 2 drew. */
  lighting?: FrameLighting;
  /** Present: sun visibility near the camera comes from a shadow map drawn from this list. Needs `lighting`. */
  shadow?: FrameShadow;
  /** Present: the output is this instead of the colour. */
  debugOutput?: DebugOutput;
}

/** Ticks after which material time starts again: one minute at 60 ticks a second. */
export const MATERIAL_TIME_PERIOD_TICKS = 3600;
/** The fixed tick rate material time is counted at. */
export const MATERIAL_TICKS_PER_SECOND = 60;

/**
 * The one clock of anything animated in a material (water), in seconds from 0 up to, not including, 60:
 * `(((tick mod 3600) + alpha) mod 3600) / 60`, which is `((tick + alpha) mod 3600) / 60` with the tick reduced as an
 * integer first, so no tick a u32 can hold costs the interpolation factor its digits, in float32 either. There is no
 * second clock: an executor derives this from the frame's `tick` and `alpha` and reads no time of its own. Whatever is
 * animated must repeat with the period (a whole number of cycles in 60 seconds), so the wrap cannot be seen. `mod` is
 * the mathematical modulo on non-negative operands, where every language's remainder agrees: the frame rules hold
 * `tick` to an integer in 0..4294967295 and `alpha` to 0..1, so no operand is negative.
 */
export function materialTime(tick: number, alpha: number): number {
  return (((tick % MATERIAL_TIME_PERIOD_TICKS) + alpha) % MATERIAL_TIME_PERIOD_TICKS) / MATERIAL_TICKS_PER_SECOND;
}
