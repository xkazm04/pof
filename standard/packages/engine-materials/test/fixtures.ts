/**
 * Simple looks and a simple light for the term tests. Their numbers are round on purpose, so every expected value
 * in the tests can be worked out by hand and none of them moves when the real looks are tuned.
 */
import { LOOKS, type LightInputs, type RealisticLook, type StylisedLook, type SurfaceInputs, type Vec3 } from '../src/index.ts';

/** The ACES fit: `(x(2.51x + 0.03)) / (x(2.43x + 0.59) + 0.14)`. */
export const ACES = [2.51, 0.03, 2.43, 0.59, 0.14] as const;

const SHARED = {
  sunFade: [0, 0.2],
  skyExponent: 0.5,
  horizonSoftness: 0.1,
  sunGlowStrength: 0.5,
  sunGlowExponent: 2,
  fogTint: [1, 1, 1],
  displayCurve: ACES,
  waterShallow: [0.4, 0.5, 0.6],
  waterDeep: [0.1, 0.2, 0.3],
  waterExtinction: 1,
  waterShoreFade: 2,
  waterF0: 0.02,
} as const;

/** A realistic look with round numbers. */
export const PLAIN_REALISTIC: RealisticLook = {
  id: 'realistic-v1',
  params: { ...LOOKS['realistic-v1'].params, ...SHARED, roughnessFloor: 0.08, dielectricF0: 0.04, specularOcclusion: 0.5, waterRoughness: 0.5 },
};

const ONES = [1, 1, 1, 1, 1, 1, 1, 1, 1] as const;
const ZEROS = [0, 0, 0, 0, 0, 0, 0, 0, 0] as const;
/** Slot 2 is `stone`, slot 6 is `metal` (slot 0 is "no family", then `MATERIAL_FAMILIES` in order). */
const withSlot = (base: readonly number[], slot: number, values: readonly number[]): number[] => {
  const width = base.length / 9;
  return base.map((v, i) => (Math.floor(i / width) === slot ? values[i % width] : v));
};

/** A stylised look with round numbers: every family table is neutral except where a test needs a value. */
export const PLAIN_STYLISED: StylisedLook = {
  id: 'stylised-v1',
  params: {
    ...LOOKS['stylised-v1'].params,
    ...SHARED,
    normalDetail: 0.5,
    normalMipBias: 2,
    colourSuppression: withSlot(ZEROS, 2, [0.25]),
    paletteSaturation: withSlot(ONES, 2, [0.5]),
    paletteTint: withSlot([...ONES, ...ONES, ...ONES], 2, [2, 1, 0.5]),
    bandThresholds: [0, 0.5],
    bandLevels: [0.5, 1],
    bandSoftness: 0.1,
    shadowEdge: 0.5,
    shadowSoftness: 0.1,
    shadeTint: [0.5, 1, 2],
    shadeTintAmount: 0.5,
    occlusionStrength: 0.5,
    // Shade form: the step sits on the horizontal (y = 0). Facing up is unchanged (level 1, white tint), so the
    // hand-worked values of up-facing surfaces do not carry it; facing down is half as bright and tinted.
    shadeFormThreshold: 0,
    shadeFormSoftness: 0.1,
    shadeFormLevels: [0.5, 1],
    shadeFormGroundTint: [1, 0.5, 0.25],
    shadeFormSkyTint: [1, 1, 1],
    // Shade by side: neutral (both levels 1), so no hand-worked value carries it; its own test sets levels.
    shadeSideAxis: [1, 0, 0],
    shadeSideLevels: [1, 1],
    shadeSideSoftness: 0.1,
    shadeSideFade: [0.2, 0.6],
    metalBody: 0.5,
    accentStrength: withSlot(ZEROS, 6, [1]),
    accentEdge: [0.9, 0.7],
    accentSoftness: 0.05,
    fogPlanes: 4,
    fogPlaneSoftness: 0.25,
    waterAccent: 1,
    waterAccentEdge: 0.9,
    waterAccentSoftness: 0.05,
  },
};

/** Sun straight overhead with radiance 2, a blue zenith, a white horizon, a brown ground, the camera overhead, no fog. */
export const PLAIN_LIGHT: LightInputs = {
  sunDirection: [0, 1, 0],
  sunRadiance: [2, 2, 2],
  skyZenith: [0, 0, 1],
  skyHorizon: [1, 1, 1],
  ground: [0.2, 0.1, 0],
  sunVisibility: 1,
  view: [0, 1, 0],
  distance: 0,
  height: 0,
  cameraHeight: 0,
  fogDensity: 0,
  fogHeightFalloff: 0,
  exposure: 1,
};

/** A flat grey surface facing up, fully rough, not metal, not occluded, with no family. */
export const PLAIN_SURFACE: SurfaceInputs = {
  baseColor: [0.5, 0.5, 0.5],
  baseColorCoarse: [0.5, 0.5, 0.5],
  normal: [0, 1, 0],
  geometricNormal: [0, 1, 0],
  roughness: 1,
  metallic: 0,
  occlusion: 1,
  emissive: [0, 0, 0],
};

/** Each channel within `digits` decimal places. */
export function closeTo(actual: Vec3 | readonly number[], want: readonly number[], digits = 6): void {
  if (actual.length !== want.length) throw new Error(`length ${actual.length}, wanted ${want.length}`);
  for (let i = 0; i < want.length; i++) {
    if (!(Math.abs(actual[i] - want[i]) < 0.5 * 10 ** -digits)) {
      throw new Error(`channel ${i}: ${actual[i]} is not ${want[i]} to ${digits} places (got [${actual.join(', ')}], wanted [${want.join(', ')}])`);
    }
  }
}

/** Rec. 709 luma of a colour. */
export const lumaOf = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
