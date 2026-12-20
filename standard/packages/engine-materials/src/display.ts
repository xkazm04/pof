/**
 * The display transform, the last step of every pixel: exposure, the look's curve, then the sRGB transfer function.
 * The curve is a rational polynomial given by five coefficients in the look, so a shader evaluates the same
 * expression instead of approximating a tone mapper.
 */
import type { LookDefinition } from './looks.ts';
import { clamp, saturate, type Vec3 } from './vec.ts';

/**
 * The largest exposed value the curve is evaluated at. Every curve in use has reached 1 long before it, and the
 * limit keeps `x * x` inside float32 for any radiance a frame can hold.
 */
const CURVE_INPUT_MAX = 1024;

/**
 * The display curve: `y = x(ax + b) / (x(cx + d) + e)` with `curve = [a, b, c, d, e]`, `x` clamped to
 * 0..1024 first and `y` clamped to 0..1. `[2.51, 0.03, 2.43, 0.59, 0.14]` is the ACES fit; `[1/w^2, 1, 0, 1, 1]`
 * is extended Reinhard with white point `w`.
 */
export function filmicCurve(curve: readonly number[], x: number): number {
  const v = clamp(x, 0, CURVE_INPUT_MAX);
  return saturate((v * (curve[0] * v + curve[1])) / (v * (curve[2] * v + curve[3]) + curve[4]));
}

/** The sRGB transfer function on a value in 0..1: `12.92 v` up to 0.0031308, else `1.055 v^(1/2.4) - 0.055`. */
export function srgbTransfer(v: number): number {
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/** One channel: `srgbTransfer(filmicCurve(curve, linear x exposure))`. */
function displayChannel(curve: readonly number[], linear: number, exposure: number): number {
  return srgbTransfer(filmicCurve(curve, linear * exposure));
}

/**
 * Linear radiance to display values in 0..1: each channel times `exposure` (never below 0), through the look's
 * curve, then the sRGB transfer.
 */
export function toDisplay(look: LookDefinition, linear: Vec3, exposure: number): [number, number, number] {
  const curve = look.params.displayCurve;
  const e = Math.max(exposure, 0);
  return [displayChannel(curve, linear[0], e), displayChannel(curve, linear[1], e), displayChannel(curve, linear[2], e)];
}

/** A display value as an 8-bit render target stores it: clamped to 0..1, times 255, rounded to nearest. */
export function toByte(v: number): number {
  return Math.round(saturate(v) * 255);
}
