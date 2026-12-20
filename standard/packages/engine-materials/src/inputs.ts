/**
 * What a shaded point is given and what it gives back. Everything is linear, scene-referred RGB with sRGB
 * primaries, in the units `looks.ts` states. Directions are world space, y up; the shading functions normalise
 * them and replace one with no length (see each function).
 */
import type { MaterialFamily } from '@pof-std/contracts';
import type { LookDefinition } from './looks.ts';
import { normalizeOr, UP, type Vec3 } from './vec.ts';

/** The surface at the shaded point, after texture sampling and vertex colour. */
export interface SurfaceInputs {
  /** The base colour at full detail. */
  baseColor: Vec3;
  /** The base colour from a coarser sample (a biased mip in a shader). The stylised look blends toward it. */
  baseColorCoarse: Vec3;
  /** The shading normal, after the normal map. */
  normal: Vec3;
  /** The interpolated mesh normal, before the normal map. */
  geometricNormal: Vec3;
  /** 0 mirror to 1 fully rough. */
  roughness: number;
  /** 0 non-metal to 1 metal. */
  metallic: number;
  /** 1 open to 0 fully occluded. It darkens indirect light only. */
  occlusion: number;
  /** Radiance the surface emits, added as it is. */
  emissive: Vec3;
  /** The material's family, which picks the slot of the stylised look's per-family tables. Omitted: slot 0. */
  family?: MaterialFamily;
}

/** The light and the camera at the shaded point. */
export interface LightInputs {
  /** From the surface toward the sun. */
  sunDirection: Vec3;
  /** The radiance a white diffuse surface facing the sun reflects. */
  sunRadiance: Vec3;
  /** The sky's radiance overhead. */
  skyZenith: Vec3;
  /** The sky's radiance at the horizon. Fog goes toward it. */
  skyHorizon: Vec3;
  /** The radiance of the lit ground: the dome's lower half. */
  ground: Vec3;
  /** 0 in the sun's shadow to 1 in full sun, from the bake or the shadow map. */
  sunVisibility: number;
  /** From the surface toward the camera. */
  view: Vec3;
  /** Metres from the camera to the shaded point. */
  distance: number;
  /** World y of the shaded point, in metres. */
  height: number;
  /** World y of the camera, in metres. */
  cameraHeight: number;
  /** Fog density per metre at world height 0. */
  fogDensity: number;
  /** Per metre: the density is `fogDensity x exp(-fogHeightFalloff x y)`. */
  fogHeightFalloff: number;
  /** Multiplies linear radiance before the display curve. */
  exposure: number;
}

/** The parts of a shaded point's radiance before fog. They add up, with the emissive, to the unfogged colour. */
export interface ShadeTerms {
  /** The sun's diffuse light off the surface. */
  direct: Vec3;
  /** The indirect diffuse light off the surface, after occlusion. */
  ambient: Vec3;
  /** Specular light: the sun's and the environment's. */
  specular: Vec3;
  /** The share of the fog colour in the result, 0 to 1. */
  fog: number;
}

export interface ShadeResult {
  /** Scene-referred radiance after fog: `mix(direct + ambient + specular + emissive, fog colour, fog)`. */
  linear: Vec3;
  /** After exposure, the display curve and the sRGB transfer: 0 to 1 a channel. `toByte` gives the stored value. */
  display: [number, number, number];
  terms: ShadeTerms;
}

/**
 * The light a look is tuned under: its sun (the direction made a unit vector), its sky, its fog and its exposure,
 * in full sun, seen by a camera on the +z axis, at distance 0 and height 0. `over` replaces any of it.
 */
export function referenceLight(look: LookDefinition, over: Partial<LightInputs> = {}): LightInputs {
  const p = look.params;
  return {
    sunDirection: normalizeOr(p.sunDirection, UP),
    sunRadiance: p.sunRadiance,
    skyZenith: p.skyZenith,
    skyHorizon: p.skyHorizon,
    ground: p.ground,
    sunVisibility: 1,
    view: [0, 0, 1],
    distance: 0,
    height: 0,
    cameraHeight: 0,
    fogDensity: p.fogDensity,
    fogHeightFalloff: p.fogHeightFalloff,
    exposure: p.exposure,
    ...over,
  };
}
