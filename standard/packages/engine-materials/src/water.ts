/**
 * Water: an opaque surface whose colour runs from a shallow colour at the shore to a deep one, with the sky
 * reflected by Fresnel and a glint from the sun. Reflection and glint fade in from the shore, so at depth 0 the
 * water is the shallow colour lit like the bed beside it and the shoreline has no step.
 */
import { applyFog, fogColor, lookFogAmount } from './fog.ts';
import type { LightInputs } from './inputs.ts';
import type { LookDefinition } from './looks.ts';
import { specularLobe } from './realistic.ts';
import { hemisphereAmbient, skyGradient, sunElevationFade, sunLight } from './sky.ts';
import { bandLight, shadeLight, shadowBand } from './stylised.ts';
import { add, dot, mix3, mul, normalizeOr, reflectView, saturate, scale, smoothstep, UP, type Vec3 } from './vec.ts';

/** Schlick's Fresnel for one reflectance: `f0 + (1 - f0)(1 - cosine)^5`. */
function fresnel(f0: number, cosine: number): number {
  const m = 1 - cosine;
  const m2 = m * m;
  return f0 + (1 - f0) * m2 * m2 * m;
}

/**
 * The diffuse light on the water body, the look's own way, so the water at the shore is lit like the bed beside it:
 *  - realistic: `sunLight x max(N.L, 0) + hemisphereAmbient(N)`;
 *  - stylised: `sunRadiance x sunElevationFade x shadowBand(sunVisibility) x bandLight(N.L) + shadeLight(hemisphereAmbient(N))`.
 */
function bodyLight(look: LookDefinition, l: LightInputs, n: Vec3, sunDirection: Vec3): Vec3 {
  const nDotL = dot(n, sunDirection);
  if (look.id === 'stylised-v1') {
    const sun = sunElevationFade(look, sunDirection) * shadowBand(look, saturate(l.sunVisibility)) * bandLight(look, nDotL);
    return add(scale(l.sunRadiance, sun), shadeLight(look, hemisphereAmbient(l, n)));
  }
  return add(scale(sunLight(look, l), saturate(nDotL)), hemisphereAmbient(l, n));
}

/**
 * The sun's glint on water, before the shore fade. With `H = normalize(L + V)` (the normal when they are opposed):
 *  - realistic: `fresnel(waterF0, V.H) x specularLobe(waterRoughness, roughnessFloor, N.L, N.V, N.H) x N.L x sunLight`;
 *  - stylised: `waterAccent x smoothstep(waterAccentEdge - w, waterAccentEdge + w, N.H) x sunRadiance x sunElevationFade
 *    x shadowBand(sunVisibility)`, `w = waterAccentSoftness`: the accent's soft-edged disc with water's own, much tighter, edge.
 */
function sunGlint(look: LookDefinition, l: LightInputs, n: Vec3, v: Vec3, sunDirection: Vec3): Vec3 {
  const h = normalizeOr(add(sunDirection, v), n);
  const nDotH = saturate(dot(n, h));
  if (look.id === 'stylised-v1') {
    const p = look.params;
    const accent = p.waterAccent * smoothstep(p.waterAccentEdge - p.waterAccentSoftness, p.waterAccentEdge + p.waterAccentSoftness, nDotH);
    return scale(l.sunRadiance, accent * sunElevationFade(look, sunDirection) * shadowBand(look, saturate(l.sunVisibility)));
  }
  const p = look.params;
  const nDotL = saturate(dot(n, sunDirection));
  const lobe = specularLobe(p.waterRoughness, p.roughnessFloor, nDotL, saturate(dot(n, v)), nDotH) * nDotL;
  return scale(sunLight(look, l), fresnel(p.waterF0, saturate(dot(v, h))) * lobe);
}

/**
 * The water surface's radiance at a point with `depth` metres of water over the bed and unit normal `normal`
 * (the wave normal; one with no length counts as up). Linear, after fog; `toDisplay` makes it a pixel.
 *
 *   d        = max(depth, 0)
 *   colour   = mix(waterDeep, waterShallow, exp(-waterExtinction x d))
 *   body     = colour x bodyLight                 (the look's diffuse light: continuous, or banded with tinted shade)
 *   shore    = 1 - exp(-waterShoreFade x d)
 *   F        = waterF0 + (1 - waterF0)(1 - max(N.V, 0))^5
 *   surface  = mix(body, skyGradient(reflectView(V, N)), F x shore)
 *   lit      = surface + sunGlint x shore
 *   result   = mix(lit, fogColor, lookFogAmount)
 *
 * At depth 0 `shore` is 0 and the result is the shallow colour lit as a diffuse surface of that look. Sun visibility
 * gates the sun in the body and the glint, each look its own way. The two looks differ in the body's light, the
 * glint's shape and the fog's planes, and share the rest.
 */
export function waterColor(look: LookDefinition, depth: number, normal: Vec3, l: LightInputs): Vec3 {
  const p = look.params;
  const n = normalizeOr(normal, UP);
  const v = normalizeOr(l.view, n);
  const sunDirection = normalizeOr(l.sunDirection, UP);
  const d = Math.max(depth, 0);

  const colour = mix3(p.waterDeep, p.waterShallow, Math.exp(-p.waterExtinction * d));
  const body = mul(colour, bodyLight(look, l, n, sunDirection));
  const shore = 1 - Math.exp(-p.waterShoreFade * d);
  const reflectance = fresnel(p.waterF0, saturate(dot(n, v)));
  const surface = mix3(body, skyGradient(look, l, reflectView(v, n)), reflectance * shore);
  const lit = add(surface, scale(sunGlint(look, l, n, v, sunDirection), shore));
  return applyFog(lit, fogColor(look, l), lookFogAmount(look, l));
}
