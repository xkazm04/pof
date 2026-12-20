/**
 * Fog: exponential height fog in closed form between the camera and the shaded point, a fog colour from the sky's
 * horizon, and the stylised look's grouping of the amount into planes.
 */
import type { LightInputs } from './inputs.ts';
import type { LookDefinition, StylisedLook } from './looks.ts';
import { clamp, mix3, mul, smoothstep, type Vec3 } from './vec.ts';

/** The largest exponent handed to `exp`, either sign. `exp(50)` is far inside float32, and `exp(-50)` is zero for any pixel. */
const EXPONENT_MAX = 50;
/** The longest distance fogged, in metres. Beyond it the amount is 1 for any density a look would use. */
const DISTANCE_MAX = 1e7;
/** Below this `|x|` the mean-density factor uses its series: the closed form divides by x. */
const SERIES_BELOW = 1e-3;

/**
 * The optical depth of the fog between the camera and the point. The density at world height y is
 * `fogDensity x exp(-k y)` with `k = fogHeightFalloff`; integrated along the straight segment of length
 * `distance` from `cameraHeight` to `height` it is
 *
 *   `fogDensity x distance x exp(-k cameraHeight) x g(k (height - cameraHeight))`,
 *   `g(x) = (1 - exp(-x)) / x`, and `g(x) = 1 - x/2` where `|x| < 0.001`.
 *
 * The second form is the start of the series of the first, so equal heights do not divide by zero and the two
 * agree where they meet. Both exponents are clamped to -50..50, density and distance to 0 and above, and the
 * distance to 1e7 m.
 */
export function fogOpticalDepth(l: LightInputs): number {
  const k = l.fogHeightFalloff;
  const x = clamp(k * (l.height - l.cameraHeight), -EXPONENT_MAX, EXPONENT_MAX);
  const meanFactor = Math.abs(x) < SERIES_BELOW ? 1 - 0.5 * x : (1 - Math.exp(-x)) / x;
  const atCamera = Math.exp(clamp(-k * l.cameraHeight, -EXPONENT_MAX, EXPONENT_MAX));
  return Math.max(l.fogDensity, 0) * clamp(l.distance, 0, DISTANCE_MAX) * atCamera * meanFactor;
}

/** The share of the fog colour at the point: `1 - exp(-min(fogOpticalDepth, 50))`, 0 at the camera, 1 very far. */
export function fogAmount(l: LightInputs): number {
  return 1 - Math.exp(-Math.min(fogOpticalDepth(l), EXPONENT_MAX));
}

/**
 * The stylised look's distance planes: the fog amount stepped into `fogPlanes` levels, each step softened.
 * With `x = amount x fogPlanes`, `i = floor(x)` and `f = x - i`:
 * `(i + smoothstep(0.5 - w, 0.5 + w, f)) / fogPlanes`, `w = fogPlaneSoftness`.
 * It stays at a plane's level for most of the plane's range and crosses to the next one in the middle, without a
 * jump: at `f = 1` the step has reached 1, which is the next plane's 0.
 */
export function distancePlanes(look: StylisedLook, amount: number): number {
  const p = look.params;
  const x = clamp(amount, 0, 1) * p.fogPlanes;
  const i = Math.floor(x);
  const f = x - i;
  return (i + smoothstep(0.5 - p.fogPlaneSoftness, 0.5 + p.fogPlaneSoftness, f)) / p.fogPlanes;
}

/** The fog amount as the look uses it: `fogAmount` for the realistic look, `distancePlanes(fogAmount)` for the stylised one. */
export function lookFogAmount(look: LookDefinition, l: LightInputs): number {
  return look.id === 'stylised-v1' ? distancePlanes(look, fogAmount(l)) : fogAmount(l);
}

/**
 * The colour fog goes toward: `skyHorizon x fogTint`. The realistic tint is white, so distance meets the sky's
 * horizon; the stylised tint is the colour its far planes group into.
 */
export function fogColor(look: LookDefinition, l: LightInputs): Vec3 {
  return mul(l.skyHorizon, look.params.fogTint);
}

/** `mix(colour, fogColour, amount)`. */
export function applyFog(colour: Vec3, fogColour: Vec3, amount: number): Vec3 {
  return mix3(colour, fogColour, amount);
}
