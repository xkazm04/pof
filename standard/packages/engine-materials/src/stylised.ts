/**
 * The stylised look: the same inputs read a different way. It is its own path, not the realistic picture with a
 * filter. Six things differ:
 *  (a) surface detail is suppressed: the colour blends toward a coarser sample, by a per-family amount;
 *  (b) light is decided from a smoothed normal, between the geometric and the mapped one;
 *  (c) the sun's diffuse is three bands with softened steps, and a cast shadow has a resharpened edge;
 *  (d) shade is the same for form and cast shadow, its hue moves toward the look's shade tint, and it has form
 *      of its own: a lighter, cooler tone on surfaces that face the sky and a darker, warmer one on walls and
 *      undersides, and on walls a lighter or darker tone by which side of the town they face;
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
 * (d) Form in shade, by the band normal's y, as a colour multiplier on the shade light:
 * `mix(shadeFormLevels[0] x shadeFormGroundTint, shadeFormLevels[1] x shadeFormSkyTint, smoothstep(t - w, t + w, N.y))`
 * with `t = shadeFormThreshold`, `w = shadeFormSoftness`. Two tones with one softened step: a surface facing the
 * sky is lighter and cooler, a wall or an underside darker and warmer, so an object wholly in shade, and the unlit
 * side of a sunlit one, keep their shape. The threshold is above 0, so a vertical wall sits fully in the lower tone
 * and small tilts of its normal do not move it.
 */
export function shadeForm(look: StylisedLook, normalY: number): Vec3 {
  const p = look.params;
  const sky = smoothstep(p.shadeFormThreshold - p.shadeFormSoftness, p.shadeFormThreshold + p.shadeFormSoftness, normalY);
  return mix3(scale(p.shadeFormGroundTint, p.shadeFormLevels[0]), scale(p.shadeFormSkyTint, p.shadeFormLevels[1]), sky);
}

/**
 * (d) Shade by side, as a multiplier on the shade light, for unit band normal `n`:
 * `mix(1, mix(shadeSideLevels[0], shadeSideLevels[1], smoothstep(-w, w, N . shadeSideAxis)), wall)`,
 * `wall = 1 - smoothstep(shadeSideFade[0], shadeSideFade[1], |N.y|)`, `w = shadeSideSoftness`, the axis the look's
 * (`shadeSideAxis` of `looks.ts`: square to the baked sun's horizontal direction, fixed by the look).
 * Two walls of a corner that both face away from the sun have the same `N.y` (0), so form by y alone gives them one
 * tone; this term gives the wall that faces along the axis the brighter level and the one that faces against it the
 * darker, with a softened step between. It fades out on surfaces that face up or down (roofs, ground, undersides),
 * where `shadeForm` already gives the form, and it does not depend on the camera.
 */
export function shadeSide(look: StylisedLook, n: Vec3): number {
  const p = look.params;
  const wall = 1 - smoothstep(p.shadeSideFade[0], p.shadeSideFade[1], Math.abs(n[1]));
  const side = smoothstep(-p.shadeSideSoftness, p.shadeSideSoftness, dot(n, p.shadeSideAxis));
  return mix(1, mix(p.shadeSideLevels[0], p.shadeSideLevels[1], side), wall);
}

/**
 * (d) The light a surface gets out of the sun, for unit band normal `n`:
 * `shadeLight(hemisphereAmbient(n)) x shadeForm(n.y) x shadeSide(n)`. It is there in sun and in shadow alike; the
 * sun's bands add on top of it.
 */
export function stylisedShade(look: StylisedLook, l: LightInputs, n: Vec3): Vec3 {
  return scale(mul(shadeLight(look, hemisphereAmbient(l, n)), shadeForm(look, n[1])), shadeSide(look, n));
}

/**
 * (c) The sun's light reaching the point, for the stylised look:
 * `sunRadiance x sunElevationFade x shadowBand(clamp(sunVisibility, 0, 1))`. The counterpart of `sunLight`: the
 * only place sun visibility enters this look.
 */
export function stylisedSunLight(look: StylisedLook, l: LightInputs): Vec3 {
  const sunDirection = normalizeOr(l.sunDirection, UP);
  return scale(l.sunRadiance, sunElevationFade(look, sunDirection) * shadowBand(look, saturate(l.sunVisibility)));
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
 *   sun      = stylisedSunLight
 *   band     = bandLight(N.L)
 *   direct   = colour x sun x band
 *   ambient  = colour x stylisedShade(N) x mix(1, occlusion, occlusionStrength)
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
  const sun = stylisedSunLight(look, l);

  const band = bandLight(look, dot(n, sunDirection));
  const direct = scale(mul(colour, sun), band);
  const ambient = scale(mul(colour, stylisedShade(look, l, n)), mix(1, occlusion, p.occlusionStrength));
  const h = normalizeOr(add(sunDirection, v), n);
  const accent = p.accentStrength[slot] * accentShape(look, saturate(dot(n, h)), roughness) * saturate(band / p.bandLevels[0]);
  const specular = scale(mul(sun, mix3([1, 1, 1], palette, metallic)), accent);
  return composeLit(look, l, { direct, ambient, specular, fog: distancePlanes(look, fogAmount(l)) }, s.emissive);
}
