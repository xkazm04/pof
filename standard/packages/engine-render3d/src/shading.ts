/**
 * The reference shading equations, as plain functions over 0..255 values. Every executor's colour output matches
 * `shade` (within the conformance tolerance); the CPU reference computes it exactly.
 */

/** An sRGB-encoded value 0..255 to linear 0..1 (the sRGB transfer function). */
export function srgbToLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** A linear value (clamped to 0..1) to sRGB-encoded 0..255, rounded to the nearest integer. */
export function linearToSrgb(v: number): number {
  const l = Math.min(1, Math.max(0, v));
  const c = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  return Math.round(c * 255);
}

/**
 * The colour of a fragment: `texel` (the base-colour texture's sample, sRGB-encoded 0..255, or undefined without a
 * texture, which counts as white) times `factor` (the material's base colour, sRGB-encoded 0..255) times `tint` (a
 * linear multiplier 0..1 per channel, the vertex colour; undefined is white), multiplied in linear space and encoded
 * back to 0..255, rounded. Alpha is not part of the result: coverage is decided apart from the colour (`covered` in
 * `litRules.ts`; a `masked` material cuts by alpha, an `opaque` one ignores it).
 */
export function shade(texel: readonly number[] | undefined, factor: readonly number[], tint: readonly number[] | undefined): [number, number, number] {
  const channel = (i: number): number =>
    linearToSrgb((texel === undefined ? 1 : srgbToLinear(texel[i])) * srgbToLinear(factor[i]) * (tint === undefined ? 1 : tint[i]));
  return [channel(0), channel(1), channel(2)];
}
