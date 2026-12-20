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

/** Exposure: `linear x max(exposure, 0)`. The one scale between scene radiance and the display curve's input. */
export function applyExposure(linear: Vec3, exposure: number): Vec3 {
  const e = Math.max(exposure, 0);
  return [linear[0] * e, linear[1] * e, linear[2] * e];
}

/**
 * Linear radiance to display values in 0..1: `applyExposure`, then per channel the look's curve and the sRGB
 * transfer: `srgbTransfer(filmicCurve(displayCurve, exposed))`.
 */
export function toDisplay(look: LookDefinition, linear: Vec3, exposure: number): [number, number, number] {
  const curve = look.params.displayCurve;
  const exposed = applyExposure(linear, exposure);
  return [srgbTransfer(filmicCurve(curve, exposed[0])), srgbTransfer(filmicCurve(curve, exposed[1])), srgbTransfer(filmicCurve(curve, exposed[2]))];
}

/** A display value as an 8-bit render target stores it: clamped to 0..1, times 255, rounded to nearest. */
export function toByte(v: number): number {
  return Math.round(saturate(v) * 255);
}
