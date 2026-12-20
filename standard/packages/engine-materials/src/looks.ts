/**
 * The two looks as data. A look is an id and a flat record of numbers and lists of numbers: every value that
 * differs between the looks, and the shared ones that are tuned with them (sun and sky defaults, exposure, the
 * display curve, fog, water). The shading functions read nothing else, so a look and its hash say everything
 * about how a frame is shaded.
 *
 * Units and conventions:
 *  - Colours are linear, scene-referred RGB with sRGB primaries.
 *  - `sunRadiance` is the radiance a white diffuse surface facing the sun reflects (the sun's irradiance over pi).
 *    Sky and ground colours are radiances of the dome. With both in the same unit, a diffuse surface is
 *    `albedo x (sun x cosine + ambient)` with no pi anywhere.
 *  - A per-family table has `FAMILY_SLOTS` entries: slot 0 is a material with no family, then one slot per entry
 *    of `MATERIAL_FAMILIES` in its order. `paletteTint` has three numbers a slot.
 *
 * The values are the correction round's (Task 12, ledger R48). A changed value is a changed hash.
 */
import type { MaterialFamily } from '@pof-std/contracts';
import { normalizeOr, type Vec3 } from './vec.ts';

/** The looks the trial builds. `-v1` is part of the id: a changed look is a new id or a new hash, never a silent edit. */
export const LOOK_IDS = ['realistic-v1', 'stylised-v1'] as const;
export type LookId = (typeof LOOK_IDS)[number];

/**
 * The material families in slot order, after slot 0 (no family). The package's own copy of `MATERIAL_FAMILIES` of
 * `@pof-std/contracts`, which it imports as a type only: executors and the decode worker load this package, and the
 * contracts entry carries every contract parser. A test holds the two lists equal.
 */
export const FAMILY_ORDER = ['ground', 'stone', 'timber', 'plaster', 'fabric', 'metal', 'vegetation', 'painted'] as const satisfies readonly MaterialFamily[];

/** Slots in a per-family table: one for "no family", then one per material family. */
export const FAMILY_SLOTS = FAMILY_ORDER.length + 1;

/** The slot of a family in a per-family table: 0 without a family, else 1 + its position in `MATERIAL_FAMILIES`. */
export function familyIndex(family: MaterialFamily | undefined): number {
  return family === undefined ? 0 : FAMILY_ORDER.indexOf(family) + 1;
}

/** What both looks carry. */
export type SharedLookParams = {
  /** Toward the sun. The terrain bake's fixed direction, as the bake states it (not yet a unit vector). */
  readonly sunDirection: Vec3;
  readonly sunRadiance: Vec3;
  readonly skyZenith: Vec3;
  readonly skyHorizon: Vec3;
  /** The radiance of the lit ground, as the lower half of the dome. */
  readonly ground: Vec3;
  /** The sun's light fades in between these two values of its direction's y (see `sunElevationFade`). */
  readonly sunFade: readonly [number, number];
  /** Multiplies linear radiance before the display curve. */
  readonly exposure: number;
  /** `a, b, c, d, e` of the display curve `x(ax + b) / (x(cx + d) + e)`. */
  readonly displayCurve: readonly [number, number, number, number, number];
  /** Fog density per metre at world height 0. */
  readonly fogDensity: number;
  /** How fast the density falls with height, per metre: `density x exp(-falloff x y)`. */
  readonly fogHeightFalloff: number;
  /** Multiplies the horizon colour to give the fog colour. */
  readonly fogTint: Vec3;
  /** The sky gradient's exponent on the direction's y. Below 1 the horizon band is narrow. */
  readonly skyExponent: number;
  /** Half the width, in direction y, of the blend from ground to sky across the horizon. */
  readonly horizonSoftness: number;
  /** The sun glow in the sky, as a share of `sunRadiance`. */
  readonly sunGlowStrength: number;
  /** The glow's exponent on the cosine to the sun: higher is tighter. */
  readonly sunGlowExponent: number;
  /** Water over a bed at depth 0: its diffuse colour. */
  readonly waterShallow: Vec3;
  /** Water over a deep bed: its diffuse colour. */
  readonly waterDeep: Vec3;
  /** Per metre: the shallow colour's share is `exp(-extinction x depth)`. */
  readonly waterExtinction: number;
  /** Per metre: reflection and glint fade in from the shore as `1 - exp(-fade x depth)`. */
  readonly waterShoreFade: number;
  /** Water's reflectance looking straight down. */
  readonly waterF0: number;
  /**
   * Extra mip bias an executor applies when it samples the coarse base colour (`SurfaceInputs.baseColorCoarse`). Only
   * carried here. 0 in a look that reads no coarse colour.
   */
  readonly colourMipBias: number;
  /**
   * The anisotropy an executor samples textures with in a lit frame, capped by what the device offers. Only carried
   * here: an integer of at least 1 (1 is no anisotropy).
   */
  readonly anisotropy: number;
};

/** What only the realistic look carries. */
export type RealisticParams = SharedLookParams & {
  /** The lowest roughness the specular lobe is evaluated at: below it the highlight aliases. */
  readonly roughnessFloor: number;
  /** The reflectance of a non-metal looking straight on. */
  readonly dielectricF0: number;
  /** How much of the occlusion applies to the environment specular (0 none, 1 all). */
  readonly specularOcclusion: number;
  /** Water's roughness for the sun glint. */
  readonly waterRoughness: number;
};

/** What only the stylised look carries. */
export type StylisedParams = SharedLookParams & {
  /** How far the band normal bends from the geometric normal toward the mapped one (0 none, 1 all). */
  readonly normalDetail: number;
  /** Extra mip bias an executor applies when it samples the normal map. Only carried here. */
  readonly normalMipBias: number;
  /** Per family: how far the colour moves from the fine sample to the coarse one. */
  readonly colourSuppression: readonly number[];
  /** Per family: saturation about the luma (1 unchanged). */
  readonly paletteSaturation: readonly number[];
  /** Per family, three numbers: a colour multiplier after the saturation. */
  readonly paletteTint: readonly number[];
  /** The two values of N.L where the bands change. */
  readonly bandThresholds: readonly [number, number];
  /** The sun's share in the middle band and in the top band (the lowest band has none). */
  readonly bandLevels: readonly [number, number];
  /** Half the width, in N.L, of the softened step between two bands. */
  readonly bandSoftness: number;
  /** The sun visibility where a cast shadow's edge sits. */
  readonly shadowEdge: number;
  /** Half the width, in visibility, of the softened shadow edge. */
  readonly shadowSoftness: number;
  /** The hue of shade, as a colour multiplier on the ambient's luma. */
  readonly shadeTint: Vec3;
  /** How far the shade light moves from the plain ambient to the tinted one. */
  readonly shadeTintAmount: number;
  /** How much of the occlusion applies to the shade light. */
  readonly occlusionStrength: number;
  /** The band normal's y where shade changes tone: above it the sky tone, below it the ground tone. Above 0, so a wall takes the ground tone. */
  readonly shadeFormThreshold: number;
  /** Half the width, in normal y, of the softened step between the two shade tones. */
  readonly shadeFormSoftness: number;
  /** The brightness of the shade light in the ground tone (sideways and down) and in the sky tone (up). */
  readonly shadeFormLevels: readonly [number, number];
  /** The colour multiplier of the ground tone: slightly warm, the bounce off the ground. */
  readonly shadeFormGroundTint: Vec3;
  /** The colour multiplier of the sky tone: slightly cool, the open sky. */
  readonly shadeFormSkyTint: Vec3;
  /** The horizontal axis shade by side is measured along (`shadeSideAxis` of the look's `sunDirection`), a unit vector. */
  readonly shadeSideAxis: Vec3;
  /** The shade light's multiplier on a wall facing against the axis and on one facing along it. */
  readonly shadeSideLevels: readonly [number, number];
  /** Half the width, in N . axis, of the softened step between the two side levels. */
  readonly shadeSideSoftness: number;
  /** The side term is whole below the first value of |N.y| and gone above the second: walls carry it, roofs and ground do not. */
  readonly shadeSideFade: readonly [number, number];
  /** How much of its colour a full metal keeps in the diffuse bands. */
  readonly metalBody: number;
  /** Per family: the strength of the specular accent. Zero for most. */
  readonly accentStrength: readonly number[];
  /** The value of N.H at the accent's edge, for roughness 0 and for roughness 1. */
  readonly accentEdge: readonly [number, number];
  /** Half the width, in N.H, of the accent's soft edge. */
  readonly accentSoftness: number;
  /** How many planes the fog amount is grouped into. */
  readonly fogPlanes: number;
  /** Half the width of the softened step between two planes, as a share of one plane (at most 0.5). */
  readonly fogPlaneSoftness: number;
  /** The strength of the sun accent on water. */
  readonly waterAccent: number;
  /** The value of N.H at the edge of the water accent. Water is flat, so it sits much nearer 1 than `accentEdge`. */
  readonly waterAccentEdge: number;
  /** Half the width, in N.H, of the water accent's soft edge. */
  readonly waterAccentSoftness: number;
};

export interface RealisticLook {
  readonly id: 'realistic-v1';
  readonly params: RealisticParams;
}

export interface StylisedLook {
  readonly id: 'stylised-v1';
  readonly params: StylisedParams;
}

/**
 * A look: an id and its parameters. The id says which of the two shading paths reads them. As data it is a flat
 * `Record<string, number | readonly number[]>`, which is how `lookHash` and an executor's uniform packer read it.
 */
export type LookDefinition = RealisticLook | StylisedLook;

/**
 * The axis of the stylised look's shade by side (`shadeSide`): the horizontal direction square to the sun's horizontal
 * direction, `normalize(-s.z, 0, s.x)` for sun direction `s` (+x when the sun is overhead, which has no horizontal
 * direction). The look derives it from its own `sunDirection`, the terrain bake's fixed sun, and carries it as
 * `shadeSideAxis`: about (-0.774, 0, 0.633) for the trial's sun (0.45, 0.7, 0.55). Fixed by the look, it follows
 * neither the frame's sun nor the camera.
 */
export function shadeSideAxis(sunDirection: Vec3): Vec3 {
  return normalizeOr([-sunDirection[2], 0, sunDirection[0]], [1, 0, 0]);
}

/** The terrain bake's sun direction, toward the sun, as the bake states it. Both looks carry it. */
const BAKED_SUN: Vec3 = [0.45, 0.7, 0.55];

/**
 * Freezes a look, its parameter record and every list in it. The calls below carry a pure annotation: freezing a
 * fresh literal has no effect a bundle could miss, so a bundle that reads no look (the decode worker) drops them.
 */
function frozen<T extends LookDefinition>(look: T): T {
  for (const value of Object.values(look.params)) Object.freeze(value);
  Object.freeze(look.params);
  return Object.freeze(look);
}

/**
 * Grounded realism. Sun, sky, exposure and curve are set together against the reference materials: the sun is
 * about five times the open-shade ambient on a surface facing it, and the curve is the ACES fit with its second
 * coefficient raised from 0.03 to 0.08, a lifted toe, so dark materials in shade keep their colour instead of
 * crushing to black. The sky was raised in the correction round (R48, Astra round 10) to a daylight blue whose
 * horizon is brighter than its zenith, so walls in shade get more light without raising the exposure (which would
 * clip the sunlit paving), and water's roughness to 0.18 to soften the glint.
 */
const REALISTIC: RealisticLook = /* @__PURE__ */ frozen({
  id: 'realistic-v1',
  params: {
    sunDirection: [0.45, 0.7, 0.55],
    sunRadiance: [3, 2.82, 2.5],
    skyZenith: [0.26, 0.68, 1.65],
    skyHorizon: [1.34, 1.57, 1.8],
    ground: [0.6, 0.55, 0.44],
    sunFade: [-0.02, 0.12],
    exposure: 0.22,
    displayCurve: [2.51, 0.08, 2.43, 0.59, 0.14],
    fogDensity: 0.001,
    fogHeightFalloff: 0.004,
    fogTint: [1, 1, 1],
    skyExponent: 0.46,
    horizonSoftness: 0.04,
    sunGlowStrength: 0.25,
    sunGlowExponent: 24,
    waterShallow: [0.16, 0.2, 0.15],
    waterDeep: [0.02, 0.06, 0.07],
    waterExtinction: 0.9,
    waterShoreFade: 4,
    waterF0: 0.02,
    colourMipBias: 0,
    anisotropy: 4,
    roughnessFloor: 0.08,
    dielectricF0: 0.04,
    specularOcclusion: 0.6,
    waterRoughness: 0.18,
  },
});

/**
 * The stylised look. Its own sky (cleaner blue, darker ground, so shade is lighter on top than below), a display
 * curve with a slope of 1 at black and a soft shoulder (colours stay clean through the mid-tones), violet shade
 * against the warm sun, and denser fog so the five distance planes all fall inside a 1 km view. Since the correction
 * round (R48) its bands are wider apart and its surface detail lower, and walls in shade take a tone by side
 * (`shadeSide`), so the look differs from the realistic one in structure and not only in saturation.
 * Per-family tables, in slot order: none, ground, stone, timber, plaster, fabric, metal, vegetation, painted.
 */
const STYLISED: StylisedLook = /* @__PURE__ */ frozen({
  id: 'stylised-v1',
  params: {
    sunDirection: [0.45, 0.7, 0.55],
    sunRadiance: [3, 2.82, 2.5],
    skyZenith: [0.14, 0.55, 1.5],
    skyHorizon: [0.86, 1.32, 1.54],
    ground: [0.46, 0.42, 0.34],
    sunFade: [-0.02, 0.12],
    exposure: 0.3,
    displayCurve: [1.6, 0.35, 1.5, 0.5, 0.35],
    fogDensity: 0.0011,
    fogHeightFalloff: 0.004,
    fogTint: [0.78, 0.96, 1],
    skyExponent: 0.48,
    horizonSoftness: 0.04,
    sunGlowStrength: 0.2,
    sunGlowExponent: 12,
    waterShallow: [0.14, 0.24, 0.2],
    waterDeep: [0.02, 0.08, 0.12],
    waterExtinction: 0.9,
    waterShoreFade: 4,
    waterF0: 0.02,
    colourMipBias: 2,
    anisotropy: 4,
    normalDetail: 0.2,
    normalMipBias: 2,
    colourSuppression: [0.5, 0.7, 0.6, 0.5, 0.8, 0.2, 0.3, 0.7, 0.7],
    paletteSaturation: [1, 0.92, 1, 1.15, 0.95, 1.2, 0.9, 1.1, 1.15],
    paletteTint: [1, 1, 1, 1, 1, 1, 1, 0.99, 0.98, 1.08, 0.98, 0.88, 1.05, 1.02, 0.96, 1, 1, 1, 0.84, 0.98, 1.22, 0.95, 1.06, 0.85, 1.05, 1, 0.94],
    bandThresholds: [0.12, 0.5],
    bandLevels: [0.38, 0.92],
    bandSoftness: 0.045,
    shadowEdge: 0.5,
    shadowSoftness: 0.25,
    shadeTint: [0.88, 1.02, 1.3],
    shadeTintAmount: 0.75,
    occlusionStrength: 0.5,
    shadeFormThreshold: 0.35,
    shadeFormSoftness: 0.1,
    shadeFormLevels: [0.9, 1.12],
    shadeFormGroundTint: [1.08, 1, 0.9],
    shadeFormSkyTint: [0.96, 1, 1.07],
    shadeSideAxis: shadeSideAxis(BAKED_SUN),
    shadeSideLevels: [0.85, 1.15],
    shadeSideSoftness: 0.3,
    shadeSideFade: [0.3, 0.7],
    metalBody: 0.45,
    accentStrength: [0, 0, 0, 0, 0, 0, 1, 0, 0],
    accentEdge: [0.97, 0.8],
    accentSoftness: 0.02,
    fogPlanes: 5,
    fogPlaneSoftness: 0.35,
    waterAccent: 0.8,
    waterAccentEdge: 0.998,
    waterAccentSoftness: 0.0015,
  },
});

/** The two looks, frozen. */
export const LOOKS: { readonly 'realistic-v1': RealisticLook; readonly 'stylised-v1': StylisedLook } = /* @__PURE__ */ Object.freeze({
  'realistic-v1': REALISTIC,
  'stylised-v1': STYLISED,
});
