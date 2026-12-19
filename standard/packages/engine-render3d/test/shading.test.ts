/** The reference shading equations every executor matches: sRGB decode and encode, and shade(). */
import { describe, expect, it } from 'vitest';
import { linearToSrgb, shade, srgbToLinear } from '../src/index.ts';

describe('srgbToLinear and linearToSrgb', () => {
  it('follow the sRGB transfer function on 0..255 encoded values', () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(255)).toBe(1);
    expect(srgbToLinear(10)).toBeCloseTo(10 / 255 / 12.92, 9); // the linear segment
    expect(srgbToLinear(128)).toBeCloseTo(((128 / 255 + 0.055) / 1.055) ** 2.4, 9);
    expect(linearToSrgb(0)).toBe(0);
    expect(linearToSrgb(1)).toBe(255);
    expect(linearToSrgb(0.5)).toBe(188);
  });

  it('round-trip every 8-bit value exactly, and clamp what is outside 0..1', () => {
    for (let v = 0; v <= 255; v++) expect(linearToSrgb(srgbToLinear(v))).toBe(v);
    expect(linearToSrgb(-0.5)).toBe(0);
    expect(linearToSrgb(7)).toBe(255);
  });
});

describe('shade', () => {
  it('returns the texel itself under a white factor and no tint', () => {
    expect(shade([200, 60, 40], [255, 255, 255, 255], undefined)).toEqual([200, 60, 40]);
  });

  it('multiplies in linear space: a tint of 0.5 gives linearToSrgb(srgbToLinear(v) * 0.5) per channel', () => {
    const want = [200, 60, 40].map((v) => linearToSrgb(srgbToLinear(v) * 0.5));
    expect(shade([200, 60, 40], [255, 255, 255, 255], [0.5, 0.5, 0.5])).toEqual(want);
    expect(want).toEqual([146, 41, 26]);
  });

  it('uses the factor alone without a texel, and multiplies factor and texel when both are present', () => {
    expect(shade(undefined, [128, 64, 200, 255], undefined)).toEqual([128, 64, 200]);
    const both = shade([200, 60, 40], [128, 255, 128, 255], undefined);
    expect(both).toEqual([0, 1, 2].map((i) => linearToSrgb(srgbToLinear([200, 60, 40][i]) * srgbToLinear([128, 255, 128][i]))));
  });
});
