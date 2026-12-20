/**
 * The stylised look: the same inputs read a different way. It is its own path, not the realistic picture with a
 * filter. Six things differ:
 *  (a) surface detail is suppressed: the colour blends toward a coarser sample, by a per-family amount;
 *  (b) light is decided from a smoothed normal, between the geometric and the mapped one;
 *  (c) the sun's diffuse is three bands with softened steps, and a cast shadow has a resharpened edge;
 *  (d) shade is one colour for form and cast shadow alike, and its hue moves toward the look's shade tint;
 *  (e) specular is an accent: a soft-edged disc, on the families the look names, and nowhere else;
 *  (f) distance groups into planes (see `distancePlanes` in `fog.ts`) toward a tinted fog, and each family has a
 *      palette response.
 * There is no outline.
 */
import { composeLit } from './compose.ts';
import { distancePlanes, fogAmount } from './fog.ts';
import type { LightInputs, ShadeResult, SurfaceInputs } from './inputs.ts';
import { familyIndex, type StylisedLook } from './looks.ts';
import { hemisphereAmbient, sunElevationFade } from './sky.ts';
import { add, dot, luma, mix, mix3, mul, normalizeOr, saturate, scale, smoothstep, UP, type Vec3 } from './vec.ts';

/** (a) Detail suppression: `mix(fine, coarse, amount)`, with `amount = colourSuppression[slot]`. */
export function suppressDetail(fine: Vec3, coarse: Vec3, amount: number): Vec3 {
  return mix3(fine, coarse, amount);
}

/**
 * (f) The palette response of a family: saturation about the luma, then a tint.
 * `max(mix(luma(c), c, paletteSaturation[slot]), 0) x paletteTint[slot]`, per channel.
 */
export function paletteResponse(look: StylisedLook, colour: Vec3, slot: number): Vec3 {
  const p = look.params;
  const grey = luma(colour);
  const saturation = p.paletteSaturation[slot];
  return [
    Math.max(mix(grey, colour[0], saturation), 0) * p.paletteTint[3 * slot],
    Math.max(mix(grey, colour[1], saturation), 0) * p.paletteTint[3 * slot + 1],
    Math.max(mix(grey, colour[2], saturation), 0) * p.paletteTint[3 * slot + 2],
  ];
}

/**
 * (b) The normal the bands are decided from: `normalize(mix(geometric, mapped, normalDetail))`, both unit vectors,
 * or the geometric normal when the blend has no length. Small bumps of the normal map barely move it, so a band
 * edge follows the shape of the object instead of crawling over its grain.
 */
export function bandNormal(look: StylisedLook, geometric: Vec3, mapped: Vec3): Vec3 {
  return normalizeOr(mix3(geometric, mapped, look.params.normalDetail), geometric);
}

/**
 * (c) The sun's share by `q = N.L` on the band normal, in three bands:
 * `mid x smoothstep(t0 - w, t0 + w, q) + (top - mid) x smoothstep(t1 - w, t1 + w, q)`
 * with `[t0, t1] = bandThresholds`, `[mid, top] = bandLevels`, `w = bandSoftness`. Below the first threshold it is
 * 0, between the two `mid`, above the second `top`; each step is a smoothstep, so there is no hard edge to alias.
 */
export function bandLight(look: StylisedLook, q: number): number {
  const p = look.params;
  const w = p.bandSoftness;
  const lower = smoothstep(p.bandThresholds[0] - w, p.bandThresholds[0] + w, q);
  const upper = smoothstep(p.bandThresholds[1] - w, p.bandThresholds[1] + w, q);
  return p.bandLevels[0] * lower + (p.bandLevels[1] - p.bandLevels[0]) * upper;
}

/**
 * (c) Sun visibility as this look uses it: `smoothstep(shadowEdge - w, shadowEdge + w, visibility)` with
 * `w = shadowSoftness`. A wide penumbra from the bake or the shadow map becomes a shadow with a drawn edge.
 */
export function shadowBand(look: StylisedLook, visibility: number): number {
  const p = look.params;
  return smoothstep(p.shadowEdge - p.shadowSoftness, p.shadowEdge + p.shadowSoftness, visibility);
}

/**
 * (d) The light in shade: `mix(ambient, luma(ambient) x shadeTint, shadeTintAmount)`. The ambient keeps its
 * brightness and takes the look's hue, so shade is a colour and not a darker grey.
 */
export function shadeLight(look: StylisedLook, ambient: Vec3): Vec3 {
  const p = look.params;
  return mix3(ambient, scale(p.shadeTint, luma(ambient)), p.shadeTintAmount);
}

/**
 * (e) The accent's shape by N.H on the band normal: `smoothstep(edge - w, edge + w, N.H)` with
 * `edge = mix(accentEdge[0], accentEdge[1], roughness)` and `w = accentSoftness`. A disc with a soft rim, wider on
 * a rougher surface; it is a drawn highlight, not a lobe.
 */
export function accentShape(look: StylisedLook, nDotH: number, roughness: number): number {
  const p = look.params;
  const edge = mix(p.accentEdge[0], p.accentEdge[1], roughness);
  return smoothstep(edge - p.accentSoftness, edge + p.accentSoftness, nDotH);
}

/**
 * The stylised look at one point. Directions are normalised first; a geometric normal or a sun direction with no
 * length counts as up, a mapped normal with no length as the geometric one, a view with no length as the band
 * normal. Roughness, metallic and occlusion are clamped to 0..1.
 *
 *   slot     = familyIndex(family)
 *   colour   = paletteResponse(suppressDetail(baseColor, baseColorCoarse, colourSuppression[slot]), slot)
 *              x mix(1, metalBody, metallic)
 *   N        = bandNormal(geometricNormal, normal)
 *   sun      = sunRadiance x sunElevationFade x shadowBand(sunVisibility)
 *   band     = bandLight(N.L)
 *   direct   = colour x sun x band
 *   ambient  = colour x shadeLight(hemisphereAmbient(N)) x mix(1, occlusion, occlusionStrength)
 *   specular = sun x mix(white, colour before the metal body, metallic) x accentStrength[slot] x accentShape(N.H, roughness)
 *              x clamp(band / bandLevels[0], 0, 1)      (the accent shows only where the sun's light does)
 *   linear   = mix(direct + ambient + specular + emissive, fogColor, distancePlanes(fogAmount))
 *   display  = toDisplay(linear, exposure)
 */
export function shadeStylised(look: StylisedLook, s: SurfaceInputs, l: LightInputs): ShadeResult {
  const p = look.params;
  const geometric = normalizeOr(s.geometricNormal, UP);
  const n = bandNormal(look, geometric, normalizeOr(s.normal, geometric));
  const v = normalizeOr(l.view, n);
  const sunDirection = normalizeOr(l.sunDirection, UP);
  const roughness = saturate(s.roughness);
  const metallic = saturate(s.metallic);
  const occlusion = saturate(s.occlusion);
  const slot = familyIndex(s.family);

  const palette = paletteResponse(look, suppressDetail(s.baseColor, s.baseColorCoarse, p.colourSuppression[slot]), slot);
  const colour = scale(palette, mix(1, p.metalBody, metallic));
  const sun = scale(l.sunRadiance, sunElevationFade(look, sunDirection) * shadowBand(look, saturate(l.sunVisibility)));

  const band = bandLight(look, dot(n, sunDirection));
  const direct = scale(mul(colour, sun), band);
  const ambient = scale(mul(colour, shadeLight(look, hemisphereAmbient(l, n))), mix(1, occlusion, p.occlusionStrength));
  const h = normalizeOr(add(sunDirection, v), n);
  const accent = p.accentStrength[slot] * accentShape(look, saturate(dot(n, h)), roughness) * saturate(band / p.bandLevels[0]);
  const specular = scale(mul(sun, mix3([1, 1, 1], palette, metallic)), accent);
  return composeLit(look, l, { direct, ambient, specular, fog: distancePlanes(look, fogAmount(l)) }, s.emissive);
}
