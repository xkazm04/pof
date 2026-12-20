/**
 * Every term against values worked out by hand. The looks and the light are the round ones of `fixtures.ts`, so a
 * retuned look never moves an expected number here.
 */
import { describe, expect, it } from 'vitest';
import {
  accentShape,
  addEmissive,
  ambientDiffuse,
  applyExposure,
  applyFog,
  bandLight,
  bandNormal,
  diffuseAlbedo,
  distancePlanes,
  environmentBrdf,
  environmentColor,
  environmentSpecular,
  familyIndex,
  filmicCurve,
  fogAmount,
  fogColor,
  fogOpticalDepth,
  fresnelSchlick,
  hemisphereAmbient,
  lookFogAmount,
  mix,
  normalizeOr,
  paletteResponse,
  reflectView,
  schlick,
  LOOKS,
  shadeForm,
  shadeLight,
  shadeSide,
  shadeSideAxis,
  shadowBand,
  skyColor,
  skyGradient,
  skyReflection,
  stylisedShade,
  smoothstep,
  specularF0,
  specularLobe,
  srgbTransfer,
  stylisedSunLight,
  sunDiffuse,
  sunElevationFade,
  sunGlow,
  sunLight,
  sunSpecular,
  suppressDetail,
  toByte,
  toDisplay,
  type Vec3,
} from '../src/index.ts';
import { ACES, closeTo, PLAIN_LIGHT, PLAIN_REALISTIC, PLAIN_STYLISED } from './fixtures.ts';

const UP: Vec3 = [0, 1, 0];

describe('the shader built-ins the terms are written in', () => {
  it('mix is x(1 - t) + yt, and smoothstep is the cubic between its edges', () => {
    expect(mix(2, 4, 0.25)).toBe(2.5);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(0, 1, 0.25)).toBeCloseTo(0.25 * 0.25 * (3 - 0.5), 12); // 0.15625
    expect(smoothstep(2, 4, 1)).toBe(0);
    expect(smoothstep(2, 4, 9)).toBe(1);
  });

  it('normalizeOr gives the unit vector, or the fallback for a vector with no length', () => {
    closeTo(normalizeOr([3, 0, 4], UP), [0.6, 0, 0.8], 12);
    expect(normalizeOr([0, 0, 0], UP)).toEqual(UP);
  });

  it('reflectView mirrors the direction toward the camera about the normal', () => {
    closeTo(reflectView([0.6, 0.8, 0], UP), [-0.6, 0.8, 0], 12);
    closeTo(reflectView(UP, UP), UP, 12);
  });

  it('familyIndex is 0 without a family, then 1 + the position in MATERIAL_FAMILIES', () => {
    expect(familyIndex(undefined)).toBe(0);
    expect(familyIndex('ground')).toBe(1);
    expect(familyIndex('stone')).toBe(2);
    expect(familyIndex('metal')).toBe(6);
    expect(familyIndex('painted')).toBe(8);
  });
});

describe('the display transform', () => {
  it('the curve is the rational polynomial of its five coefficients, clamped to 0..1', () => {
    expect(filmicCurve(ACES, 0)).toBe(0);
    expect(filmicCurve(ACES, 1)).toBeCloseTo(2.54 / 3.16, 12); // (2.51 + 0.03) / (2.43 + 0.59 + 0.14)
    expect(filmicCurve(ACES, 0.5)).toBeCloseTo((0.5 * 1.285) / (0.5 * 1.805 + 0.14), 12); // 0.61630...
    expect(filmicCurve(ACES, 1000)).toBe(1); // the fit passes 1 and is clamped
    expect(filmicCurve(ACES, -3)).toBe(0);
    // Extended Reinhard with white point 4 in the same form: x(x/16 + 1) / (x + 1).
    expect(filmicCurve([1 / 16, 1, 0, 1, 1], 1)).toBeCloseTo(1.0625 / 2, 12);
    expect(filmicCurve([1 / 16, 1, 0, 1, 1], 4)).toBe(1);
  });

  it('the sRGB transfer has its linear toe and its 1/2.4 power', () => {
    expect(srgbTransfer(0)).toBe(0);
    expect(srgbTransfer(1)).toBeCloseTo(1, 12);
    expect(srgbTransfer(0.002)).toBeCloseTo(0.02584, 12);
    expect(srgbTransfer(0.5)).toBeCloseTo(0.735357, 6);
    expect(srgbTransfer(0.2140411)).toBeCloseTo(0.5, 6);
  });

  it('exposure multiplies the linear radiance, and never by less than zero', () => {
    closeTo(applyExposure([0.5, 1, 2], 2), [1, 2, 4], 12);
    closeTo(applyExposure([0.5, 1, 2], 0.25), [0.125, 0.25, 0.5], 12);
    expect(applyExposure([0.5, 1, 2], -3)).toEqual([0, 0, 0]);
  });

  it('the emissive is added as it is', () => {
    closeTo(addEmissive([1, 2, 3], [0.1, 0, 0.5]), [1.1, 2, 3.5], 12);
    closeTo(addEmissive([1, 2, 3], [0, 0, 0]), [1, 2, 3], 12);
  });

  it('toDisplay is exposure, then the curve, then the transfer, per channel', () => {
    // Exposure 2 on 0.5 is 1: the curve gives 2.54/3.16 = 0.803797, the transfer 1.055 x 0.913014 - 0.055 = 0.908230.
    const d = toDisplay(PLAIN_REALISTIC, [0.5, 0, 1e9], 2);
    expect(d[0]).toBeCloseTo(1.055 * (2.54 / 3.16) ** (1 / 2.4) - 0.055, 12);
    expect(d[0]).toBeCloseTo(0.90823, 6);
    expect(d[1]).toBe(0);
    expect(d[2]).toBeCloseTo(1, 12);
  });

  it('toByte rounds to the nearest 8-bit value and clamps', () => {
    expect(toByte(0)).toBe(0);
    expect(toByte(1)).toBe(255);
    expect(toByte(0.5)).toBe(128); // 127.5 rounds up
    expect(toByte(0.498)).toBe(127); // 126.99
    expect(toByte(-0.2)).toBe(0);
    expect(toByte(1.7)).toBe(255);
  });
});

describe('fog', () => {
  const fogged = { ...PLAIN_LIGHT, fogDensity: 0.01, distance: 100 };

  it('without a height falloff the optical depth is density times distance', () => {
    expect(fogOpticalDepth(fogged)).toBeCloseTo(1, 12);
    expect(fogAmount(fogged)).toBeCloseTo(1 - Math.exp(-1), 12); // 0.632121
  });

  it('with a falloff it is the closed-form integral of density exp(-k y) along the segment', () => {
    // Camera at 0, point at 10, k = 0.1: mean density factor (1 - e^-1) / 1 = 0.632121; depth 0.632121.
    const rising = { ...fogged, fogHeightFalloff: 0.1, height: 10 };
    expect(fogOpticalDepth(rising)).toBeCloseTo(0.6321206, 6);
    expect(fogAmount(rising)).toBeCloseTo(1 - Math.exp(-0.6321206), 6); // 0.468534
    // The same segment seen from the other end has the same depth.
    expect(fogOpticalDepth({ ...rising, height: 0, cameraHeight: 10 })).toBeCloseTo(0.6321206, 6);
  });

  it('equal heights do not divide by zero: the density is the one at that height', () => {
    const level = { ...fogged, fogHeightFalloff: 0.1, height: 10, cameraHeight: 10 };
    expect(fogOpticalDepth(level)).toBeCloseTo(Math.exp(-1), 12); // 0.367879
    // Just either side of the series switch the two branches agree.
    const below = fogOpticalDepth({ ...level, height: 10.0099 });
    const above = fogOpticalDepth({ ...level, height: 10.0101 });
    expect(Math.abs(below - above)).toBeLessThan(1e-5);
  });

  it('fog colour is the horizon colour times the look tint, and applyFog mixes toward it', () => {
    closeTo(fogColor(PLAIN_REALISTIC, { ...PLAIN_LIGHT, skyHorizon: [0.5, 0.6, 0.7] }), [0.5, 0.6, 0.7], 12);
    const tinted = { ...PLAIN_STYLISED, params: { ...PLAIN_STYLISED.params, fogTint: [2, 1, 0.5] as const } };
    closeTo(fogColor(tinted, { ...PLAIN_LIGHT, skyHorizon: [0.5, 0.6, 0.7] }), [1, 0.6, 0.35], 12);
    closeTo(applyFog([1, 0, 0.5], [0, 1, 0.5], 0.25), [0.75, 0.25, 0.5], 12);
  });

  it('the stylised look steps the amount into softened planes', () => {
    // Four planes, softness 0.25: plateaus at 0, 0.25, 0.5, 0.75 and 1; each step is centred between two plateaus.
    expect(distancePlanes(PLAIN_STYLISED, 0)).toBe(0);
    expect(distancePlanes(PLAIN_STYLISED, 0.05)).toBe(0); // 0.2 of a plane, before the step starts at 0.25
    expect(distancePlanes(PLAIN_STYLISED, 0.125)).toBeCloseTo(0.125, 12); // the middle of the first step
    expect(distancePlanes(PLAIN_STYLISED, 0.3)).toBeCloseTo(0.25, 12);
    expect(distancePlanes(PLAIN_STYLISED, 0.55)).toBeCloseTo(0.5, 12);
    expect(distancePlanes(PLAIN_STYLISED, 1)).toBe(1);
    // It never jumps: neighbouring amounts stay close.
    for (let i = 0; i < 1000; i++) {
      const step = distancePlanes(PLAIN_STYLISED, (i + 1) / 1000) - distancePlanes(PLAIN_STYLISED, i / 1000);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.004); // the steepest slope of the softened step is 3
    }
  });

  it('lookFogAmount is the plain amount for the realistic look and the stepped one for the stylised look', () => {
    // The amount is 1 - e^-1 = 0.632121: 2.528 planes, so plane 2 plus the softened step at 0.528 of the way.
    const amount = 1 - Math.exp(-1);
    expect(lookFogAmount(PLAIN_REALISTIC, fogged)).toBeCloseTo(amount, 12);
    expect(lookFogAmount(PLAIN_STYLISED, fogged)).toBeCloseTo(0.5 + 0.25 * smoothstep(0.25, 0.75, amount * 4 - 2), 12);
    expect(lookFogAmount(PLAIN_STYLISED, fogged)).toBeCloseTo(0.6463, 4);
  });
});

describe('the sun and the sky', () => {
  it('the sun fades out as it sets, between the two elevations of the look', () => {
    expect(sunElevationFade(PLAIN_REALISTIC, [0, 1, 0])).toBe(1);
    expect(sunElevationFade(PLAIN_REALISTIC, [Math.sqrt(0.99), 0.1, 0])).toBeCloseTo(0.5, 12);
    expect(sunElevationFade(PLAIN_REALISTIC, [1, 0, 0])).toBe(0);
    expect(sunElevationFade(PLAIN_REALISTIC, [0, -1, 0])).toBe(0);
  });

  it('sunLight is the radiance times the visibility times the fade', () => {
    closeTo(sunLight(PLAIN_REALISTIC, { ...PLAIN_LIGHT, sunVisibility: 0.5 }), [1, 1, 1], 12);
    closeTo(sunLight(PLAIN_REALISTIC, { ...PLAIN_LIGHT, sunDirection: [Math.sqrt(0.99), 0.1, 0], sunRadiance: [2, 4, 6] }), [1, 2, 3], 12);
    closeTo(sunLight(PLAIN_REALISTIC, { ...PLAIN_LIGHT, sunVisibility: 0 }), [0, 0, 0], 12);
  });

  it('the hemisphere ambient is the sky average facing up, half lower sky and half ground facing sideways, the ground facing down', () => {
    // Horizon (1, 1, 1), zenith (0, 0, 1), ground (0.2, 0.1, 0).
    closeTo(hemisphereAmbient(PLAIN_LIGHT, [0, 1, 0]), [0.3, 0.3, 1], 12); // 0.7 of the way to the zenith, all sky
    closeTo(hemisphereAmbient(PLAIN_LIGHT, [1, 0, 0]), [0.35, 0.3, 0.5], 12); // half of (0.5, 0.5, 1), half ground
    closeTo(hemisphereAmbient(PLAIN_LIGHT, [0, -1, 0]), [0.2, 0.1, 0], 12);
    // y = 0.5: the sky part is mix(horizon, zenith, 0.6) = (0.4, 0.4, 1), seen with weight 0.75 against the ground.
    closeTo(hemisphereAmbient(PLAIN_LIGHT, [Math.sqrt(0.75), 0.5, 0]), [0.35, 0.325, 0.75], 12);
  });

  it('the sky gradient runs horizon to zenith by y to the exponent, and blends to the ground across the horizon', () => {
    closeTo(skyGradient(PLAIN_REALISTIC, PLAIN_LIGHT, [0, 1, 0]), [0, 0, 1], 12);
    // y = 0.25, exponent 0.5: halfway from horizon to zenith.
    closeTo(skyGradient(PLAIN_REALISTIC, PLAIN_LIGHT, [Math.sqrt(1 - 0.0625), 0.25, 0]), [0.5, 0.5, 1], 12);
    // On the horizon: half ground, half horizon colour.
    closeTo(skyGradient(PLAIN_REALISTIC, PLAIN_LIGHT, [1, 0, 0]), [0.6, 0.55, 0.5], 12);
    // y = 0.05, softness 0.1: smoothstep(-0.1, 0.1, 0.05) = 0.84375 of the sky, whose colour is sqrt(0.05) of the way to the zenith.
    const t = Math.sqrt(0.05);
    closeTo(
      skyGradient(PLAIN_REALISTIC, PLAIN_LIGHT, [Math.sqrt(1 - 0.0025), 0.05, 0]),
      [0.2 * 0.15625 + (1 - t) * 0.84375, 0.1 * 0.15625 + (1 - t) * 0.84375, 0.84375],
      12,
    );
    closeTo(skyGradient(PLAIN_REALISTIC, PLAIN_LIGHT, [0, -1, 0]), [0.2, 0.1, 0], 12);
  });

  it('the sky reflection is the gradient\'s sky without the ground: the horizon colour on and below the horizon', () => {
    closeTo(skyReflection(PLAIN_REALISTIC, PLAIN_LIGHT, [0, 1, 0]), [0, 0, 1], 12);
    closeTo(skyReflection(PLAIN_REALISTIC, PLAIN_LIGHT, [Math.sqrt(1 - 0.0625), 0.25, 0]), [0.5, 0.5, 1], 12);
    closeTo(skyReflection(PLAIN_REALISTIC, PLAIN_LIGHT, [1, 0, 0]), [1, 1, 1], 12);
    closeTo(skyReflection(PLAIN_REALISTIC, PLAIN_LIGHT, [Math.sqrt(1 - 0.0025), -0.05, 0]), [1, 1, 1], 12);
    closeTo(skyReflection(PLAIN_REALISTIC, PLAIN_LIGHT, [0, -1, 0]), [1, 1, 1], 12);
    // Above the gradient's blend band it is the gradient itself.
    const d: Vec3 = [Math.sqrt(1 - 0.04), 0.2, 0];
    closeTo(skyReflection(PLAIN_REALISTIC, PLAIN_LIGHT, d), skyGradient(PLAIN_REALISTIC, PLAIN_LIGHT, d), 12);
  });

  it('the sun glow is radiance times strength times the cosine to the sun to the exponent, and sets with the sun', () => {
    closeTo(sunGlow(PLAIN_REALISTIC, PLAIN_LIGHT, [0, 1, 0]), [1, 1, 1], 12); // 2 x 0.5 x 1
    closeTo(sunGlow(PLAIN_REALISTIC, PLAIN_LIGHT, [Math.sqrt(0.75), 0.5, 0]), [0.25, 0.25, 0.25], 12); // 2 x 0.5 x 0.5^2
    closeTo(sunGlow(PLAIN_REALISTIC, PLAIN_LIGHT, [0, -1, 0]), [0, 0, 0], 12);
    closeTo(sunGlow(PLAIN_REALISTIC, { ...PLAIN_LIGHT, sunDirection: [1, 0, 0] }, [1, 0, 0]), [0, 0, 0], 12);
  });

  it('skyColor is the gradient plus the glow', () => {
    closeTo(skyColor(PLAIN_REALISTIC, PLAIN_LIGHT, [0, 1, 0]), [1, 1, 2], 12);
    closeTo(skyColor(PLAIN_REALISTIC, PLAIN_LIGHT, [Math.sqrt(0.75), 0.5, 0]), [1 - Math.sqrt(0.5) + 0.25, 1 - Math.sqrt(0.5) + 0.25, 1.25], 12);
  });
});

describe('the realistic terms', () => {
  it('a metal has no diffuse albedo and its base colour as F0; a dielectric keeps its albedo and the look F0', () => {
    closeTo(diffuseAlbedo([0.8, 0.6, 0.4], 0), [0.8, 0.6, 0.4], 12);
    closeTo(diffuseAlbedo([0.8, 0.6, 0.4], 0.25), [0.6, 0.45, 0.3], 12);
    closeTo(diffuseAlbedo([0.8, 0.6, 0.4], 1), [0, 0, 0], 12);
    closeTo(specularF0(0.04, [0.8, 0.6, 0.4], 0), [0.04, 0.04, 0.04], 12);
    closeTo(specularF0(0.04, [0.8, 0.6, 0.4], 1), [0.8, 0.6, 0.4], 12);
    closeTo(specularF0(0.04, [0.8, 0.6, 0.4], 0.5), [0.42, 0.32, 0.22], 12);
  });

  it('the sun diffuse is albedo times sun times the clamped cosine', () => {
    closeTo(sunDiffuse([0.5, 0.25, 1], [2, 2, 4], 0.5), [0.5, 0.25, 2], 12);
    closeTo(sunDiffuse([0.5, 0.25, 1], [2, 2, 4], -0.3), [0, 0, 0], 12);
  });

  it('Schlick Fresnel is F0 + (1 - F0)(1 - V.H)^5', () => {
    closeTo(fresnelSchlick([0.04, 0.5, 1], 1), [0.04, 0.5, 1], 12);
    closeTo(fresnelSchlick([0.04, 0.5, 1], 0.5), [0.04 + 0.96 * 0.03125, 0.5 + 0.5 * 0.03125, 1], 12); // 0.5^5 = 0.03125
    closeTo(fresnelSchlick([0.04, 0.5, 1], 0), [1, 1, 1], 12);
  });

  it('the scalar Schlick is the same formula for one reflectance, and the colour form is it per channel', () => {
    expect(schlick(0.02, 1)).toBe(0.02);
    expect(schlick(0.02, 0.8)).toBeCloseTo(0.02 + 0.98 * 0.00032, 12); // 0.2^5 = 0.00032: 0.0203136
    expect(schlick(0.5, 0)).toBe(1);
    const colour = fresnelSchlick([0.02, 0.5, 0.9], 0.3);
    expect(colour).toEqual([schlick(0.02, 0.3), schlick(0.5, 0.3), schlick(0.9, 0.3)]);
  });

  it('the specular lobe is the GGX distribution (times pi) times the Smith visibility approximation', () => {
    // Roughness 0.5: alpha 0.25, alpha^2 0.0625. At the peak d = 0.0625, D = 0.0625 / 0.0625^2 = 16;
    // visibility 0.5 / mix(2, 2, 0.25) = 0.25. Lobe 4.
    expect(specularLobe(0.5, 0.08, 1, 1, 1)).toBeCloseTo(4, 12);
    // Roughness 1: alpha 1, D = 1 everywhere; visibility 0.5 / (N.L + N.V) = 0.5 / 1.6.
    expect(specularLobe(1, 0.08, 0.8, 0.8, 0.3)).toBeCloseTo(0.3125, 12);
    // Roughness 0.5 off the peak, N.H = 0.8: d = 0.64 x (0.0625 - 1) + 1 = 0.4, D = 0.0625 / 0.16 = 0.390625;
    // visibility 0.5 / mix(2 x 0.5 x 0.6, 1.1, 0.25) = 0.5 / 0.725.
    expect(specularLobe(0.5, 0.08, 0.5, 0.6, 0.8)).toBeCloseTo((0.390625 * 0.5) / 0.725, 12);
    // Below the floor the floor is used: roughness 0 behaves as 0.08.
    expect(specularLobe(0, 0.08, 1, 1, 1)).toBe(specularLobe(0.08, 0.08, 1, 1, 1));
    expect(specularLobe(0.08, 0.08, 1, 1, 1)).toBeCloseTo(0.25 / 0.08 ** 4, 6); // 1 / alpha^2 x 0.25 = 6103.5
  });

  it('the sun specular is Fresnel times the lobe times the sun times the cosine', () => {
    // Everything aligned, roughness 0.5: lobe 4, Fresnel = F0 = 0.04, sun 2, cosine 1.
    closeTo(sunSpecular(PLAIN_REALISTIC, [0.04, 0.04, 0.04], 0.5, UP, UP, UP, [2, 2, 2]), [0.32, 0.32, 0.32], 12);
    // Sun and camera 36.87 degrees either side of the normal: H is the normal, N.L = N.V = V.H = 0.8, roughness 1:
    // lobe 0.3125, Fresnel 0.04 + 0.96 x 0.2^5 = 0.0403072, cosine 0.8, sun 2: 0.0201536.
    closeTo(sunSpecular(PLAIN_REALISTIC, [0.04, 0.04, 0.04], 1, UP, [-0.6, 0.8, 0], [0.6, 0.8, 0], [2, 2, 2]), [0.0201536, 0.0201536, 0.0201536], 9);
    // A sun behind the surface gives nothing.
    closeTo(sunSpecular(PLAIN_REALISTIC, [0.04, 0.04, 0.04], 0.5, UP, UP, [0, -1, 0], [2, 2, 2]), [0, 0, 0], 12);
  });

  it('the environment BRDF is the closed-form fit: F0 x A + B', () => {
    // Roughness 0.5, N.V = 1: r = (0.5, 0.02875, 0.754, -0.029); a004 = min(0.25, 2^-9.28) x 0.5 + 0.02875
    // = 0.0016086 x 0.5 + 0.02875 = 0.0295543; A = 0.7232635, B = 0.0017365.
    closeTo(environmentBrdf([0.04, 1, 0], 0.5, 1), [0.04 * 0.7232635 + 0.0017365, 0.7232635 + 0.0017365, 0.0017365], 6);
    // Roughness 1: r = (0, 0.015, 0.468, -0.018); a004 = 0.015; A = 0.4524, B = -0.0024. A black metal would go
    // negative, so the result is clamped at 0.
    closeTo(environmentBrdf([0.04, 1, 0], 1, 1), [0.04 * 0.4524 - 0.0024, 0.45, 0], 9);
    // Roughness 0.25, N.V = 0.5: r = (0.75, 0.035625, 0.897, -0.0345); a004 = min(0.5625, 2^-4.64) x 0.75 + 0.035625
    // = 0.040107 x 0.75 + 0.035625 = 0.065705; A = 0.828667, B = 0.033833.
    closeTo(environmentBrdf([0.04, 1, 0], 0.25, 0.5), [0.04 * 0.828667 + 0.033833, 0.8625, 0.033833], 5);
    // Roughness 0 at a grazing view: a004 = min(1, 1) x 1 + 0.0425 = 1.0425; A = -0.0442, B = 1.0442. The fit
    // passes 1 there, so the result is clamped at 1: a mirror reflects everything at grazing and no more.
    closeTo(environmentBrdf([0.04, 1, 0], 0, 0), [1, 1, 1], 12);
  });

  it('the environment colour is the sky in the mirror direction, blurred toward the hemisphere average by roughness', () => {
    const r: Vec3 = [Math.sqrt(1 - 0.0625), 0.25, 0];
    closeTo(environmentColor(PLAIN_REALISTIC, PLAIN_LIGHT, r, 0), [0.5, 0.5, 1], 12); // the gradient at y = 0.25
    // The hemisphere at y = 0.25: sky mix(horizon, zenith, 0.55) = (0.45, 0.45, 1) with weight 0.625 against the ground.
    closeTo(environmentColor(PLAIN_REALISTIC, PLAIN_LIGHT, r, 1), [0.35625, 0.31875, 0.625], 12);
    closeTo(environmentColor(PLAIN_REALISTIC, PLAIN_LIGHT, r, 0.5), [0.428125, 0.409375, 0.8125], 12);
  });

  it('the environment specular is that colour times the BRDF, with occlusion applied in part', () => {
    // Looking straight down the normal: mirror direction up. The sky there is (0, 0, 1), the hemisphere facing up
    // (0.3, 0.3, 1); at roughness 0.5 the colour is halfway, (0.15, 0.15, 1).
    // BRDF at roughness 0.5 for F0 0.04 is 0.0306670; occlusion 0.5 at strength 0.5 leaves 0.75.
    closeTo(environmentSpecular(PLAIN_REALISTIC, PLAIN_LIGHT, [0.04, 0.04, 0.04], 0.5, 0.5, UP, UP), [0.15 * 0.030667 * 0.75, 0.15 * 0.030667 * 0.75, 0.030667 * 0.75], 6);
    closeTo(environmentSpecular(PLAIN_REALISTIC, PLAIN_LIGHT, [0.04, 0.04, 0.04], 0.5, 1, UP, UP), [0.15 * 0.030667, 0.15 * 0.030667, 0.030667], 6);
  });

  it('the ambient diffuse is albedo times the hemisphere times occlusion', () => {
    closeTo(ambientDiffuse(PLAIN_LIGHT, [0.5, 0.5, 0.5], [1, 0, 0], 0.5), [0.0875, 0.075, 0.125], 12); // (0.35, 0.3, 0.5) x 0.25
  });
});

describe('the stylised terms', () => {
  it('detail suppression blends the fine colour toward the coarse one', () => {
    closeTo(suppressDetail([1, 0, 0], [0, 1, 0], 0.25), [0.75, 0.25, 0], 12);
  });

  it('the palette response moves saturation about the luma, then tints, per family', () => {
    // Stone (slot 2) in the plain look: saturation 0.5, tint (2, 1, 0.5). Luma of (0.2, 0.4, 0.6) is 0.37192.
    closeTo(paletteResponse(PLAIN_STYLISED, [0.2, 0.4, 0.6], 2), [0.28596 * 2, 0.38596, 0.48596 * 0.5], 9);
    // Every other slot is neutral in the plain look.
    closeTo(paletteResponse(PLAIN_STYLISED, [0.2, 0.4, 0.6], 0), [0.2, 0.4, 0.6], 12);
    // Extra saturation cannot push a channel below zero.
    const vivid = { ...PLAIN_STYLISED, params: { ...PLAIN_STYLISED.params, paletteSaturation: [3, 3, 3, 3, 3, 3, 3, 3, 3] } };
    expect(paletteResponse(vivid, [1, 0, 0], 0)[1]).toBe(0);
  });

  it('the band normal is the geometric normal bent part of the way to the mapped one', () => {
    closeTo(bandNormal(PLAIN_STYLISED, [0, 1, 0], [1, 0, 0]), [Math.SQRT1_2, Math.SQRT1_2, 0], 12);
    closeTo(bandNormal(PLAIN_STYLISED, [0, 1, 0], [0, 1, 0]), [0, 1, 0], 12);
    // Opposed normals cancel at detail 0.5: the geometric normal is kept.
    closeTo(bandNormal(PLAIN_STYLISED, [0, 1, 0], [0, -1, 0]), [0, 1, 0], 12);
  });

  it('the diffuse is three bands with softened steps', () => {
    // Thresholds 0 and 0.5, levels 0.5 and 1, softness 0.1.
    expect(bandLight(PLAIN_STYLISED, -0.5)).toBe(0);
    expect(bandLight(PLAIN_STYLISED, 0.25)).toBe(0.5);
    expect(bandLight(PLAIN_STYLISED, 0.9)).toBe(1);
    expect(bandLight(PLAIN_STYLISED, 0)).toBeCloseTo(0.25, 12); // the middle of the first step
    expect(bandLight(PLAIN_STYLISED, 0.5)).toBeCloseTo(0.75, 12); // the middle of the second
    expect(bandLight(PLAIN_STYLISED, 0.05)).toBeCloseTo(0.5 * 0.84375, 12); // smoothstep(-0.1, 0.1, 0.05)
  });

  it('the shadow band resharpens the sun visibility about its edge', () => {
    expect(shadowBand(PLAIN_STYLISED, 0.3)).toBe(0);
    expect(shadowBand(PLAIN_STYLISED, 0.5)).toBeCloseTo(0.5, 12);
    expect(shadowBand(PLAIN_STYLISED, 0.55)).toBeCloseTo(0.84375, 12);
    expect(shadowBand(PLAIN_STYLISED, 0.7)).toBe(1);
  });

  it('the stylised sun is the radiance times the elevation fade times the shadow band', () => {
    closeTo(stylisedSunLight(PLAIN_STYLISED, PLAIN_LIGHT), [2, 2, 2], 12);
    closeTo(stylisedSunLight(PLAIN_STYLISED, { ...PLAIN_LIGHT, sunVisibility: 0.55 }), [1.6875, 1.6875, 1.6875], 12); // band 0.84375
    closeTo(stylisedSunLight(PLAIN_STYLISED, { ...PLAIN_LIGHT, sunVisibility: 0.3 }), [0, 0, 0], 12);
    closeTo(stylisedSunLight(PLAIN_STYLISED, { ...PLAIN_LIGHT, sunDirection: [Math.sqrt(0.99), 0.1, 0], sunRadiance: [2, 4, 6] }), [1, 2, 3], 12); // fade 0.5
    closeTo(stylisedSunLight(PLAIN_STYLISED, { ...PLAIN_LIGHT, sunDirection: [0, -1, 0] }), [0, 0, 0], 12);
  });

  it('the shade form is two tones by the normal y: the sky tone facing up, the ground tone facing sideways and down', () => {
    // Plain look: threshold 0, softness 0.1, levels (0.5, 1), ground tint (1, 0.5, 0.25), sky tint white.
    closeTo(shadeForm(PLAIN_STYLISED, 1), [1, 1, 1], 12);
    closeTo(shadeForm(PLAIN_STYLISED, 0.4), [1, 1, 1], 12);
    closeTo(shadeForm(PLAIN_STYLISED, -1), [0.5, 0.25, 0.125], 12); // 0.5 x the ground tint
    closeTo(shadeForm(PLAIN_STYLISED, -0.2), [0.5, 0.25, 0.125], 12);
    closeTo(shadeForm(PLAIN_STYLISED, 0), [0.75, 0.625, 0.5625], 12); // the middle of the step: halfway
    // y = 0.05: smoothstep(-0.1, 0.1, 0.05) = 0.84375 of the sky tone, 0.15625 of the ground tone.
    closeTo(shadeForm(PLAIN_STYLISED, 0.05), [0.5 * 0.15625 + 0.84375, 0.25 * 0.15625 + 0.84375, 0.125 * 0.15625 + 0.84375], 12);
    // A tinted, brighter sky tone and a raised threshold.
    const cool = { ...PLAIN_STYLISED, params: { ...PLAIN_STYLISED.params, shadeFormThreshold: 0.5, shadeFormLevels: [0.5, 1.5] as const, shadeFormSkyTint: [0.5, 1, 2] as const } };
    closeTo(shadeForm(cool, 1), [0.75, 1.5, 3], 12);
    closeTo(shadeForm(cool, 0.3), [0.5, 0.25, 0.125], 12);
    closeTo(shadeForm(cool, 0.5), [0.625, 0.875, 1.5625], 12);
    // It never jumps: neighbouring normals stay close.
    for (let i = -1000; i < 1000; i++) {
      const a = shadeForm(PLAIN_STYLISED, i / 1000);
      const b = shadeForm(PLAIN_STYLISED, (i + 1) / 1000);
      for (let c = 0; c < 3; c++) expect(Math.abs(a[c] - b[c])).toBeLessThan(0.01); // steepest slope 7.5 a unit of y x 0.875
    }
  });

  it('the side axis is the horizontal direction square to the baked sun\'s, about (-0.774, 0, 0.633) for the trial\'s sun', () => {
    const axis = shadeSideAxis([0.45, 0.7, 0.55]);
    const flat = Math.hypot(0.45, 0.55);
    closeTo(axis, [-0.55 / flat, 0, 0.45 / flat], 12);
    closeTo(axis, [-0.774, 0, 0.633], 3);
    expect(axis[0] * 0.45 + axis[2] * 0.55).toBeCloseTo(0, 12);
    // Overhead there is no horizontal direction: +x then.
    closeTo(shadeSideAxis([0, 1, 0]), [1, 0, 0], 12);
  });

  it('shade by side: on a wall, a softened step of N . axis between the two levels; faded out on surfaces facing up or down', () => {
    // Levels (0.8, 1.2), softness 0.2, fade from |y| 0.2 to 0.6, axis +x.
    const look = { ...PLAIN_STYLISED, params: { ...PLAIN_STYLISED.params, shadeSideAxis: [1, 0, 0] as const, shadeSideLevels: [0.8, 1.2] as const, shadeSideSoftness: 0.2, shadeSideFade: [0.2, 0.6] as const } };
    expect(shadeSide(look, [1, 0, 0])).toBeCloseTo(1.2, 12);
    expect(shadeSide(look, [-1, 0, 0])).toBeCloseTo(0.8, 12);
    expect(shadeSide(look, [0, 0, 1])).toBeCloseTo(1, 12); // square to the axis: the middle of the step
    // N . axis = 0.1: smoothstep(-0.2, 0.2, 0.1) = 0.84375.
    expect(shadeSide(look, [0.1, 0, Math.sqrt(0.99)])).toBeCloseTo(0.8 + 0.4 * 0.84375, 12);
    // Facing up or down: no side at all.
    expect(shadeSide(look, [0, 1, 0])).toBe(1);
    expect(shadeSide(look, [0, -1, 0])).toBe(1);
    // |y| = 0.4, halfway through the fade: half the step's departure from 1.
    const tilted: Vec3 = [Math.sqrt(1 - 0.16), 0.4, 0]; // N . axis 0.9165: the top level
    expect(shadeSide(look, tilted)).toBeCloseTo(1 + 0.2 * 0.5, 12);
    expect(shadeSide(look, [tilted[0], -0.4, 0])).toBeCloseTo(1 + 0.2 * 0.5, 12);
    // The two shaded walls of an L-shaped corner whose walls face -x and -z under the trial's sun get different tones.
    const trial = LOOKS['stylised-v1'];
    expect(Math.abs(shadeSide(trial, [-1, 0, 0]) - shadeSide(trial, [0, 0, -1]))).toBeGreaterThan(0.25);
  });

  it('the stylised shade is the shade light times the form by y times the side', () => {
    const look = { ...PLAIN_STYLISED, params: { ...PLAIN_STYLISED.params, shadeSideAxis: [1, 0, 0] as const, shadeSideLevels: [0.8, 1.2] as const, shadeSideSoftness: 0.2, shadeSideFade: [0.2, 0.6] as const } };
    for (const n of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 1, 0], [Math.sqrt(0.84), 0.4, 0]] as Vec3[]) {
      const want = shadeLight(look, hemisphereAmbient(PLAIN_LIGHT, n)).map((c, i) => c * shadeForm(look, n[1])[i] * shadeSide(look, n));
      closeTo(stylisedShade(look, PLAIN_LIGHT, n), want, 12);
    }
  });

  it('the shade light keeps the ambient luma and moves its hue toward the shade tint', () => {
    // Luma of (0.2, 0.4, 0.6) is 0.37192; the tinted colour is 0.37192 x (0.5, 1, 2); the amount is 0.5.
    closeTo(shadeLight(PLAIN_STYLISED, [0.2, 0.4, 0.6]), [(0.2 + 0.18596) / 2, (0.4 + 0.37192) / 2, (0.6 + 0.74384) / 2], 9);
  });

  it('the accent is a soft-edged disc about the half vector, wider on a rougher surface', () => {
    // Roughness 0: edge 0.9, softness 0.05.
    expect(accentShape(PLAIN_STYLISED, 0.8, 0)).toBe(0);
    expect(accentShape(PLAIN_STYLISED, 0.9, 0)).toBeCloseTo(0.5, 9);
    expect(accentShape(PLAIN_STYLISED, 0.96, 0)).toBe(1);
    // Roughness 1: edge 0.7.
    expect(accentShape(PLAIN_STYLISED, 0.7, 1)).toBeCloseTo(0.5, 9);
    expect(accentShape(PLAIN_STYLISED, 0.8, 1)).toBe(1);
  });
});
