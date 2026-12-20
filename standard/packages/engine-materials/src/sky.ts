/**
 * The sun and the sky: how much sun reaches a point, the ambient light a normal collects from the dome, and the
 * dome's colour in a direction. The same gradient is the picture of the sky and the environment the realistic
 * specular term reflects; water reflects its sky without the ground (`skyReflection`).
 */
import type { LightInputs } from './inputs.ts';
import type { LookDefinition } from './looks.ts';
import { add, dot, mix3, normalizeOr, saturate, scale, smoothstep, UP, type Vec3 } from './vec.ts';

/**
 * The sun's share by its elevation: `smoothstep(sunFade[0], sunFade[1], sunDirection.y)`. A flat world has no
 * horizon to hide a set sun behind, so without this a wall would be lit from below the ground.
 */
export function sunElevationFade(look: LookDefinition, sunDirection: Vec3): number {
  const fade = look.params.sunFade;
  return smoothstep(fade[0], fade[1], sunDirection[1]);
}

/**
 * The sun's light reaching the point, for the realistic look:
 * `sunRadiance x clamp(sunVisibility, 0, 1) x sunElevationFade`. This is the only place sun visibility enters:
 * it scales the sun's diffuse and specular and nothing else.
 */
export function sunLight(look: LookDefinition, l: LightInputs): Vec3 {
  const sunDirection = normalizeOr(l.sunDirection, UP);
  return scale(l.sunRadiance, saturate(l.sunVisibility) * sunElevationFade(look, sunDirection));
}

/**
 * The ambient light a surface with unit normal `n` collects from the dome, as the radiance a white diffuse surface
 * would reflect:
 *
 *   `sky = mix(skyHorizon, skyZenith, 0.5 + 0.2 max(n.y, 0))`
 *   `ambient = mix(ground, sky, 0.5 + 0.5 n.y)`
 *
 * `0.5 + 0.5 n.y` is the share of the sky a tilted surface sees; the rest is ground. `sky` is the average colour of
 * the part of the gradient it sees: a surface facing up sees the whole dome, which averages 0.7 of the way to the
 * zenith; a wall sees the lower sky, halfway. Facing down it is the ground colour.
 */
export function hemisphereAmbient(l: LightInputs, n: Vec3): Vec3 {
  const sky = mix3(l.skyHorizon, l.skyZenith, 0.5 + 0.2 * Math.max(n[1], 0));
  return mix3(l.ground, sky, 0.5 + 0.5 * n[1]);
}

/**
 * The dome without the sun, in unit direction `d`:
 * `sky = mix(skyHorizon, skyZenith, clamp(d.y, 0, 1) ^ skyExponent)`, then
 * `mix(ground, sky, smoothstep(-horizonSoftness, horizonSoftness, d.y))`.
 */
export function skyGradient(look: LookDefinition, l: LightInputs, d: Vec3): Vec3 {
  const p = look.params;
  const sky = mix3(l.skyHorizon, l.skyZenith, Math.pow(saturate(d[1]), p.skyExponent));
  return mix3(l.ground, sky, smoothstep(-p.horizonSoftness, p.horizonSoftness, d[1]));
}

/**
 * The sky as water reflects it, in unit direction `d`: `mix(skyHorizon, skyZenith, clamp(d.y, 0, 1) ^ skyExponent)`.
 * It is `skyGradient`'s sky without the ground: above the horizon band the two agree, and on and below the horizon it
 * is the horizon colour. A wave that tilts the mirror direction under the horizon then reflects the far sky at the
 * horizon instead of the ground, which on a rippled river read as brown patches across half the surface (ledger R48).
 * Solid materials keep the ground in their environment (`environmentColor` reads `skyGradient`).
 */
export function skyReflection(look: LookDefinition, l: LightInputs, d: Vec3): Vec3 {
  return mix3(l.skyHorizon, l.skyZenith, Math.pow(saturate(d[1]), look.params.skyExponent));
}

/**
 * The soft glow around the sun, in unit direction `d`:
 * `sunRadiance x sunGlowStrength x max(d . sunDirection, 0) ^ sunGlowExponent x sunElevationFade`.
 * It is part of the sky's picture only. Sun visibility does not apply (the sky is not in shadow), and the specular
 * terms do not reflect it: the sun's reflection is the specular lobe, which visibility does gate.
 */
export function sunGlow(look: LookDefinition, l: LightInputs, d: Vec3): Vec3 {
  const p = look.params;
  const sunDirection = normalizeOr(l.sunDirection, UP);
  const glow = p.sunGlowStrength * Math.pow(Math.max(dot(d, sunDirection), 0), p.sunGlowExponent) * sunElevationFade(look, sunDirection);
  return scale(l.sunRadiance, glow);
}

/**
 * The sky's radiance in a direction (from the camera into the scene): `skyGradient + sunGlow`. A direction with no
 * length counts as up. The result is linear; `toDisplay` makes it a pixel. Fog does not apply to the sky.
 */
export function skyColor(look: LookDefinition, l: LightInputs, direction: Vec3): Vec3 {
  const d = normalizeOr(direction, UP);
  return add(skyGradient(look, l, d), sunGlow(look, l, d));
}
