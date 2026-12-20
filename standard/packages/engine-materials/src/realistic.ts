/**
 * The realistic look ("grounded realism"): continuous shading. Lambert diffuse and a GGX lobe from the sun, the
 * analytic sky as environment specular, hemisphere ambient, occlusion on the indirect terms only, sun visibility on
 * the sun's terms only. Each term is its own function so a shader ports it, and a fixture checks it, on its own.
 */
import { composeLit } from './compose.ts';
import { fogAmount } from './fog.ts';
import type { LightInputs, ShadeResult, SurfaceInputs } from './inputs.ts';
import type { RealisticLook } from './looks.ts';
import { hemisphereAmbient, skyGradient, sunLight } from './sky.ts';
import { add, dot, mix, mix3, mul, normalizeOr, reflectView, saturate, scale, UP, type Vec3 } from './vec.ts';

/** The smallest denominator of the visibility term. It is reached only when N.L and N.V are both zero. */
const VISIBILITY_FLOOR = 1e-5;

/** The diffuse albedo: `baseColor x (1 - metallic)`. A metal has no diffuse. */
export function diffuseAlbedo(baseColor: Vec3, metallic: number): Vec3 {
  return scale(baseColor, 1 - metallic);
}

/** The reflectance looking straight on: `mix(dielectricF0, baseColor, metallic)` per channel. */
export function specularF0(dielectricF0: number, baseColor: Vec3, metallic: number): Vec3 {
  return [mix(dielectricF0, baseColor[0], metallic), mix(dielectricF0, baseColor[1], metallic), mix(dielectricF0, baseColor[2], metallic)];
}

/** The sun's diffuse (Lambert): `albedo x sun x max(N.L, 0)`, with `sun` from `sunLight`. */
export function sunDiffuse(albedo: Vec3, sun: Vec3, nDotL: number): Vec3 {
  return scale(mul(albedo, sun), Math.max(nDotL, 0));
}

/**
 * Schlick's Fresnel for one reflectance: `f0 + (1 - f0)(1 - cosine)^5`, the fifth power by multiplication.
 * `cosine` is V.H for a light and N.V for a reflection, already clamped to 0..1. Water uses it with its one
 * reflectance.
 */
export function schlick(f0: number, cosine: number): number {
  const m = 1 - cosine;
  const m2 = m * m;
  const weight = m2 * m2 * m;
  return f0 + (1 - f0) * weight;
}

/** Schlick's Fresnel for a coloured reflectance: `schlick` on each channel. */
export function fresnelSchlick(f0: Vec3, cosine: number): Vec3 {
  return [schlick(f0[0], cosine), schlick(f0[1], cosine), schlick(f0[2], cosine)];
}

/**
 * The specular lobe without Fresnel: the GGX distribution times the visibility term, times pi.
 *
 *   `r = max(roughness, floor)`, `alpha = r^2`, `alpha2 = alpha^2`
 *   `d = N.H^2 (alpha2 - 1) + 1`, `D = alpha2 / d^2`            (GGX times pi)
 *   `V = 0.5 / max(mix(2 N.L N.V, N.L + N.V, alpha), 1e-5)`     (Hammon's fit of height-correlated Smith)
 *   lobe = `D x V`
 *
 * The pi of GGX's `1 / pi` is not there because `sunRadiance` is already the sun's irradiance over pi. The three
 * cosines are clamped to 0..1 by the caller.
 *
 * For a shader port: at the roughness floor `d` falls to `alpha2` = 4e-5 at the peak, and `1 - N.H^2` loses its
 * digits there in float32. Write `d = |N x H|^2 + N.H^2 alpha2`, with `|N x H|^2 = dot(cross(N, H), cross(N, H))`
 * in place of `1 - N.H^2`: it is the same value without the cancellation. In `highp` the form above already agrees
 * to well inside the fixtures' tolerance (the float32 test measures it); in `mediump` neither form does.
 */
export function specularLobe(roughness: number, floor: number, nDotL: number, nDotV: number, nDotH: number): number {
  const r = Math.max(roughness, floor);
  const alpha = r * r;
  const alpha2 = alpha * alpha;
  const d = nDotH * nDotH * (alpha2 - 1) + 1;
  const distribution = alpha2 / (d * d);
  const visibility = 0.5 / Math.max(mix(2 * nDotL * nDotV, nDotL + nDotV, alpha), VISIBILITY_FLOOR);
  return distribution * visibility;
}

/**
 * The sun's specular: `fresnelSchlick(F0, V.H) x specularLobe x sun x N.L`, with `H = normalize(L + V)` (the
 * normal when sun and view are opposed) and every cosine clamped to 0..1. `n`, `v` and `sunDirection` are unit
 * vectors; `sun` is from `sunLight`.
 */
export function sunSpecular(look: RealisticLook, f0: Vec3, roughness: number, n: Vec3, v: Vec3, sunDirection: Vec3, sun: Vec3): Vec3 {
  const h = normalizeOr(add(sunDirection, v), n);
  const nDotL = saturate(dot(n, sunDirection));
  const nDotV = saturate(dot(n, v));
  const nDotH = saturate(dot(n, h));
  const vDotH = saturate(dot(v, h));
  const lobe = specularLobe(roughness, look.params.roughnessFloor, nDotL, nDotV, nDotH) * nDotL;
  return mul(scale(fresnelSchlick(f0, vDotH), lobe), sun);
}

/**
 * The environment BRDF, a closed-form fit of the split-sum integral (Karis, for mobile), clamped to 0..1:
 *
 *   `r = roughness x (-1, -0.0275, -0.572, 0.022) + (1, 0.0425, 1.04, -0.04)`
 *   `a004 = min(r.x^2, 2^(-9.28 N.V)) x r.x + r.y`
 *   `A = -1.04 a004 + r.z`, `B = 1.04 a004 + r.w`
 *   result = `F0 x A + B`
 *
 * It is the share of the environment's light a surface reflects toward the camera: near `F0` looking straight
 * on, rising to 1 at grazing, less on a rough surface.
 */
export function environmentBrdf(f0: Vec3, roughness: number, nDotV: number): Vec3 {
  const rx = roughness * -1 + 1;
  const ry = roughness * -0.0275 + 0.0425;
  const rz = roughness * -0.572 + 1.04;
  const rw = roughness * 0.022 - 0.04;
  const a004 = Math.min(rx * rx, Math.pow(2, -9.28 * nDotV)) * rx + ry;
  const a = -1.04 * a004 + rz;
  const b = 1.04 * a004 + rw;
  return [saturate(f0[0] * a + b), saturate(f0[1] * a + b), saturate(f0[2] * a + b)];
}

/**
 * The environment a surface of this roughness reflects from unit direction `r`:
 * `mix(skyGradient(r), hemisphereAmbient(r), roughness)`. A mirror sees the sky in that direction; a rough surface
 * sees the average of the half of the dome around it, which is what the hemisphere ambient is.
 */
export function environmentColor(look: RealisticLook, l: LightInputs, r: Vec3, roughness: number): Vec3 {
  return mix3(skyGradient(look, l, r), hemisphereAmbient(l, r), roughness);
}

/**
 * The environment specular: `environmentColor(reflectView(v, n), roughness) x environmentBrdf(F0, roughness, N.V)
 * x mix(1, occlusion, specularOcclusion)`. Occlusion applies in part: a crevice hides some of the sky from a
 * reflection, not all of it.
 */
export function environmentSpecular(look: RealisticLook, l: LightInputs, f0: Vec3, roughness: number, occlusion: number, n: Vec3, v: Vec3): Vec3 {
  const environment = environmentColor(look, l, reflectView(v, n), roughness);
  const brdf = environmentBrdf(f0, roughness, saturate(dot(n, v)));
  return scale(mul(environment, brdf), mix(1, occlusion, look.params.specularOcclusion));
}

/** The indirect diffuse: `albedo x hemisphereAmbient(n) x occlusion`. Occlusion applies in full. */
export function ambientDiffuse(l: LightInputs, albedo: Vec3, n: Vec3, occlusion: number): Vec3 {
  return scale(mul(albedo, hemisphereAmbient(l, n)), occlusion);
}

/**
 * The realistic look at one point. Directions are normalised first; a normal or a sun direction with no length
 * counts as up, a view with no length as the normal. Roughness, metallic and occlusion are clamped to 0..1.
 *
 *   direct   = sunDiffuse(diffuseAlbedo, sunLight, N.L)
 *   ambient  = ambientDiffuse(diffuseAlbedo, N, occlusion)
 *   specular = sunSpecular + environmentSpecular
 *   linear   = mix(direct + ambient + specular + emissive, fogColor, fogAmount)
 *   display  = toDisplay(linear, exposure)
 *
 * The geometric normal is not used: this look shades with the full mapped normal.
 */
export function shadeRealistic(look: RealisticLook, s: SurfaceInputs, l: LightInputs): ShadeResult {
  const n = normalizeOr(s.normal, UP);
  const v = normalizeOr(l.view, n);
  const sunDirection = normalizeOr(l.sunDirection, UP);
  const roughness = saturate(s.roughness);
  const metallic = saturate(s.metallic);
  const occlusion = saturate(s.occlusion);

  const albedo = diffuseAlbedo(s.baseColor, metallic);
  const f0 = specularF0(look.params.dielectricF0, s.baseColor, metallic);
  const sun = sunLight(look, l);

  const direct = sunDiffuse(albedo, sun, dot(n, sunDirection));
  const ambient = ambientDiffuse(l, albedo, n, occlusion);
  const specular = add(sunSpecular(look, f0, roughness, n, v, sunDirection, sun), environmentSpecular(look, l, f0, roughness, occlusion, n, v));
  return composeLit(look, l, { direct, ambient, specular, fog: fogAmount(l) }, s.emissive);
}
