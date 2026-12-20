/**
 * GLSL ES 3.00 source of the WebGL2 backend's lit drawing (boundary version 3): the fragment shader of each look and
 * the sky behind a lit frame. One source per variant, assembled from terms.
 *
 * A port, line by line. Every term below is one function named after the function of `@pof-std/engine-materials` (or
 * of `litRules.ts` in `@pof-std/engine-render3d`) it ports, with that function's formula, so a reader can lay the two
 * side by side. Where the port's text differs from the reference's, the comment says how and why:
 *  - `specularLobe` takes `1 - N.H^2` as an argument, computed as `|N x H|^2` (the header of `engine-materials` asks
 *    for the form without cancellation);
 *  - a function that reads the frame's light reads the frame block, which is in scope everywhere, instead of taking a
 *    `LightInputs`; the per-pixel members (sun visibility, view, distance, height) are arguments;
 *  - a look's parameters are constants of the shader (`lookConstants.ts`), named as in `LookDefinition.params`.
 *
 * `precision highp float` everywhere: WebGL2's default in a fragment shader is `mediump`, which the specular lobe and
 * the fog exponentials do not survive. Every texture is sampled first, in uniform control flow (the branches on
 * `u_flags` depend on a uniform only), then coverage is decided, then the arithmetic runs.
 */
import { LOOKS } from '@pof-std/engine-materials';
import type { LookDefinition, LookId } from '@pof-std/engine-materials';
import type { MeshLayout } from '@pof-std/engine-render3d';
import { WATER_DEPTH_RANGE, WATER_SCALE_B, WATER_SCROLL_A, WATER_SCROLL_B } from '@pof-std/engine-render3d';
import { FRAME_BLOCK } from '../lit/frameBlock.ts';
import { floatLiteral, lookConstants, type LookConstant } from '../lit/lookConstants.ts';
import type { DrawPass } from '../lit/variants.ts';

/** Attribute locations of the lit vertex shaders: those of the unlit ones (`shaders.ts` `LOC`), then the vertex normal and tangent of `pms1`. */
export const LIT_LOC = { normal: 11, tangent: 12 } as const;

/** The uniform block's name: a program binds it to binding point `FRAME_BLOCK_BINDING`. */
export const FRAME_BLOCK_NAME = 'Frame';
export const FRAME_BLOCK_BINDING = 0;

/** The frame block as a std140 uniform block named `frame` (`frameBlock.ts` is its layout). */
const FRAME_GLSL = `layout(std140) uniform ${FRAME_BLOCK_NAME} {
${FRAME_BLOCK.map(([name, type]) => `  ${type} ${name};`).join('\n')}
} frame;
`;

const f = floatLiteral;
const vec = (values: readonly number[]): string => `vec${values.length}(${values.map(f).join(', ')})`;

/** One look constant as a GLSL declaration. */
function declare(c: LookConstant): string {
  if (c.shape === 'float') return `const float ${c.name} = ${f(c.values[0])};`;
  if (c.shape === 'vec2' || c.shape === 'vec3') return `const ${c.shape} ${c.name} = ${vec(c.values)};`;
  if (c.shape === 'floats') return `const float ${c.name}[${c.values.length}] = float[${c.values.length}](${c.values.map(f).join(', ')});`;
  const n = c.values.length / 3;
  const entries = Array.from({ length: n }, (_, i) => vec(c.values.slice(i * 3, i * 3 + 3)));
  return `const vec3 ${c.name}[${n}] = vec3[${n}](${entries.join(', ')});`;
}

/** The constants of a look's shaders, one per line. Exported for the tests, which read which constant a sample is biased by. */
export function lookConstantsGlsl(look: LookDefinition): string {
  return lookConstants(look).map(declare).join('\n');
}

/* ------------------------------------------------------------------------------------------- the vertex stage */

/**
 * The vertex shader of a lit variant. As the unlit one (`shaders.ts`): `world = model * local`, then
 * `clip = projection * (view * world)` with `invariant gl_Position` and the depth remap of WebGL. It also passes on the
 * world position, the row's tint and light sample, and on `pms1` the vertex normal and tangent taken to world space by
 * the row: `normalize(mat3(model) x n)` (the row is a rotation and a uniform scale). A normal with no length stays the
 * zero vector here; the fragment stage gives it its fallback.
 */
export function litVertexGlsl(layout: MeshLayout): string {
  const pms1 = layout === 'pms1';
  return `#version 300 es
invariant gl_Position;
${FRAME_GLSL}
layout(location = 1) in vec4 a_model0;
layout(location = 2) in vec4 a_model1;
layout(location = 3) in vec4 a_model2;
layout(location = 4) in vec4 a_model3;
layout(location = 5) in vec4 a_color;
layout(location = 6) in uint a_entity;
layout(location = 9) in vec3 a_rowTint;
layout(location = 10) in vec4 a_rowLight;
uniform vec4 u_uvTransform;
out vec2 v_uv;
out vec4 v_color0;
out vec3 v_world;
flat out vec4 v_factor;
flat out uint v_entity;
flat out vec3 v_rowTint;
flat out vec3 v_rowLight;
${pms1 ? 'out vec3 v_normal;\nout vec4 v_tangent;' : ''}
void place(vec3 local, vec2 uv, vec4 color0) {
  vec4 world = mat4(a_model0, a_model1, a_model2, a_model3) * vec4(local, 1.0);
  vec4 clip = frame.projection * (frame.view * world);
  clip.z = 2.0 * clip.z - clip.w;
  gl_Position = clip;
  v_world = world.xyz;
  v_uv = uv * u_uvTransform.xy + u_uvTransform.zw;
  v_color0 = color0;
  v_factor = a_color;
  v_entity = a_entity;
  v_rowTint = a_rowTint;
  v_rowLight = a_rowLight.xyz;
}
${pms1 ? `layout(location = 0) in vec4 a_position;
layout(location = 7) in vec2 a_uv;
layout(location = 8) in vec4 a_tint;
layout(location = ${LIT_LOC.normal}) in vec4 a_normal;
layout(location = ${LIT_LOC.tangent}) in vec4 a_tangent;
uniform vec3 u_positionOffset;
uniform vec3 u_positionScale;
uniform vec4 u_uvDecode;
vec3 turned(vec3 v) {
  vec3 w = mat3(a_model0.xyz, a_model1.xyz, a_model2.xyz) * v;
  float lengthSquared = dot(w, w);
  return lengthSquared > 1e-12 ? w * inversesqrt(lengthSquared) : vec3(0.0);
}
void main() {
  v_normal = turned(a_normal.xyz);
  v_tangent = vec4(turned(a_tangent.xyz), a_tangent.w);
  place(u_positionOffset + a_position.xyz * u_positionScale, u_uvDecode.xy + a_uv * u_uvDecode.zw, a_tint);
}` : `layout(location = 0) in vec3 a_position;
layout(location = 7) in vec2 a_uv;
void main() {
  place(a_position, a_uv, vec4(1.0));
}`}
`;
}

/* -------------------------------------------------------------------------------- terms shared by both looks */

/** `vec.ts`, `display.ts`, `sky.ts`, `fog.ts`, `compose.ts` of `@pof-std/engine-materials`. */
const SHARED_TERMS = `
const vec3 UP = vec3(0.0, 1.0, 0.0);
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

// vec.ts saturate: clamp(x, 0, 1).
float saturate(float x) {
  return clamp(x, 0.0, 1.0);
}

// vec.ts luma: dot(c, LUMA).
float luma(vec3 c) {
  return dot(c, LUMA);
}

// vec.ts normalizeOr: v / length(v), or fallback when dot(v, v) is not above 1e-12.
vec3 normalizeOr(vec3 v, vec3 fallback) {
  float lengthSquared = dot(v, v);
  return lengthSquared > 1e-12 ? v * (1.0 / sqrt(lengthSquared)) : fallback;
}

// vec.ts reflectView: 2 (n . v) n - v, with view pointing from the surface to the camera.
vec3 reflectView(vec3 view, vec3 normal) {
  float twice = 2.0 * dot(normal, view);
  return twice * normal - view;
}

// display.ts filmicCurve: y = x(ax + b) / (x(cx + d) + e), x clamped to 0..1024 first and y to 0..1.
float filmicCurve(float x) {
  float v = clamp(x, 0.0, 1024.0);
  return saturate((v * (displayCurve[0] * v + displayCurve[1])) / (v * (displayCurve[2] * v + displayCurve[3]) + displayCurve[4]));
}

// display.ts srgbTransfer: 12.92 v up to 0.0031308, else 1.055 v^(1/2.4) - 0.055.
float srgbTransfer(float v) {
  return v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1.0 / 2.4) - 0.055;
}

// display.ts applyExposure: radiance x max(exposure, 0).
vec3 applyExposure(vec3 radiance, float exposure) {
  float e = max(exposure, 0.0);
  return radiance * e;
}

// display.ts toDisplay: applyExposure, then per channel srgbTransfer(filmicCurve(displayCurve, exposed)).
vec3 toDisplay(vec3 radiance, float exposure) {
  vec3 exposed = applyExposure(radiance, exposure);
  return vec3(srgbTransfer(filmicCurve(exposed.r)), srgbTransfer(filmicCurve(exposed.g)), srgbTransfer(filmicCurve(exposed.b)));
}

// sky.ts sunElevationFade: smoothstep(sunFade[0], sunFade[1], sunDirection.y).
float sunElevationFade(vec3 sunDirection) {
  return smoothstep(sunFade.x, sunFade.y, sunDirection.y);
}

// sky.ts hemisphereAmbient: sky = mix(skyHorizon, skyZenith, 0.5 + 0.2 max(n.y, 0)); mix(ground, sky, 0.5 + 0.5 n.y).
vec3 hemisphereAmbient(vec3 n) {
  vec3 sky = mix(frame.skyHorizon.rgb, frame.skyZenith.rgb, 0.5 + 0.2 * max(n.y, 0.0));
  return mix(frame.ground.rgb, sky, 0.5 + 0.5 * n.y);
}

// sky.ts skyGradient: sky = mix(skyHorizon, skyZenith, clamp(d.y, 0, 1) ^ skyExponent); mix(ground, sky, smoothstep(-horizonSoftness, horizonSoftness, d.y)).
vec3 skyGradient(vec3 d) {
  vec3 sky = mix(frame.skyHorizon.rgb, frame.skyZenith.rgb, pow(saturate(d.y), skyExponent));
  return mix(frame.ground.rgb, sky, smoothstep(-horizonSoftness, horizonSoftness, d.y));
}

// sky.ts sunGlow: sunRadiance x sunGlowStrength x max(d . sunDirection, 0) ^ sunGlowExponent x sunElevationFade.
vec3 sunGlow(vec3 d) {
  vec3 sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  float glow = sunGlowStrength * pow(max(dot(d, sunDirection), 0.0), sunGlowExponent) * sunElevationFade(sunDirection);
  return frame.sunRadiance.rgb * glow;
}

// sky.ts skyColor: skyGradient + sunGlow in the unit direction; a direction with no length counts as up.
vec3 skyColor(vec3 direction) {
  vec3 d = normalizeOr(direction, UP);
  return skyGradient(d) + sunGlow(d);
}
`;

/** `fog.ts` and `compose.ts`: read by the surface shaders only (the sky is not fogged). */
const SURFACE_TERMS = `
// fog.ts fogOpticalDepth: fogDensity x distance x exp(-k cameraHeight) x g(k (height - cameraHeight)),
// g(x) = (1 - exp(-x)) / x, and 1 - x/2 where |x| < 0.001; exponents clamped to -50..50, distance to 0..1e7.
float fogOpticalDepth(float distanceToEye, float height, float cameraHeight) {
  float k = frame.fog.y;
  float x = clamp(k * (height - cameraHeight), -50.0, 50.0);
  float meanFactor = abs(x) < 1e-3 ? 1.0 - 0.5 * x : (1.0 - exp(-x)) / x;
  float atCamera = exp(clamp(-k * cameraHeight, -50.0, 50.0));
  return max(frame.fog.x, 0.0) * clamp(distanceToEye, 0.0, 1e7) * atCamera * meanFactor;
}

// fog.ts fogAmount: 1 - exp(-min(fogOpticalDepth, 50)).
float fogAmount(float distanceToEye, float height, float cameraHeight) {
  return 1.0 - exp(-min(fogOpticalDepth(distanceToEye, height, cameraHeight), 50.0));
}

// fog.ts fogColor: skyHorizon x fogTint.
vec3 fogColor() {
  return frame.skyHorizon.rgb * fogTint;
}

// fog.ts applyFog: mix(colour, fogColour, amount).
vec3 applyFog(vec3 colour, vec3 fogColour, float amount) {
  return mix(colour, fogColour, amount);
}

// compose.ts addEmissive: reflected + emissive.
vec3 addEmissive(vec3 reflected, vec3 emissive) {
  return reflected + emissive;
}

// What a shaded point gives back: the radiance after fog (ShadeResult.linear) and the ambient term (ShadeTerms.ambient).
struct Shaded {
  vec3 radiance;
  vec3 ambient;
};

// compose.ts composeLit: lit = addEmissive(direct + ambient + specular, emissive); linear = mix(lit, fogColor, fog).
// The display transform is applied where the output is written, because a debug output takes the radiance as it is.
Shaded composeLit(vec3 direct, vec3 ambient, vec3 specular, float fog, vec3 emissive) {
  vec3 lit = addEmissive(direct + ambient + specular, emissive);
  return Shaded(applyFog(lit, fogColor(), fog), ambient);
}

// inputs.ts SurfaceInputs: the surface at the fragment, after sampling and the vertex colour.
struct Surface {
  vec3 baseColor;
  vec3 baseColorCoarse;
  vec3 normal;
  vec3 geometricNormal;
  float roughness;
  float metallic;
  float occlusion;
  vec3 emissive;
  int slot;
};
`;

/* -------------------------------------------------------------------------------------- the realistic look */

/** `realistic.ts`: every term of the realistic look, then `shadeLit` as that look. */
const REALISTIC_TERMS = `
// sky.ts sunLight: sunRadiance x clamp(sunVisibility, 0, 1) x sunElevationFade.
vec3 sunLight(float sunVisibility) {
  vec3 sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  return frame.sunRadiance.rgb * (saturate(sunVisibility) * sunElevationFade(sunDirection));
}

// realistic.ts diffuseAlbedo: baseColor x (1 - metallic).
vec3 diffuseAlbedo(vec3 baseColor, float metallic) {
  return baseColor * (1.0 - metallic);
}

// realistic.ts specularF0: mix(dielectricF0, baseColor, metallic) per channel.
vec3 specularF0(float dielectric, vec3 baseColor, float metallic) {
  return mix(vec3(dielectric), baseColor, metallic);
}

// realistic.ts sunDiffuse: albedo x sun x max(N.L, 0).
vec3 sunDiffuse(vec3 albedo, vec3 sun, float nDotL) {
  return (albedo * sun) * max(nDotL, 0.0);
}

// realistic.ts schlick: f0 + (1 - f0)(1 - cosine)^5, the fifth power by multiplication.
float schlick(float f0, float cosine) {
  float m = 1.0 - cosine;
  float m2 = m * m;
  float weight = m2 * m2 * m;
  return f0 + (1.0 - f0) * weight;
}

// realistic.ts fresnelSchlick: schlick on each channel.
vec3 fresnelSchlick(vec3 f0, float cosine) {
  return vec3(schlick(f0.r, cosine), schlick(f0.g, cosine), schlick(f0.b, cosine));
}

// realistic.ts specularLobe: r = max(roughness, floor), alpha = r^2, alpha2 = alpha^2,
// d = N.H^2 (alpha2 - 1) + 1, D = alpha2 / d^2, V = 0.5 / max(mix(2 N.L N.V, N.L + N.V, alpha), 1e-5), lobe = D x V.
// The port writes d = (1 - N.H^2) + N.H^2 alpha2 and takes 1 - N.H^2 as oneMinusNDotH2, which sunSpecular computes as
// |N x H|^2: the same value without the cancellation that costs float32 its digits at the lobe's peak.
float specularLobe(float roughness, float roughnessFloorOf, float nDotL, float nDotV, float nDotH, float oneMinusNDotH2) {
  float r = max(roughness, roughnessFloorOf);
  float alpha = r * r;
  float alpha2 = alpha * alpha;
  float d = oneMinusNDotH2 + nDotH * nDotH * alpha2;
  float distribution = alpha2 / (d * d);
  float visibility = 0.5 / max(mix(2.0 * nDotL * nDotV, nDotL + nDotV, alpha), 1e-5);
  return distribution * visibility;
}

// realistic.ts sunSpecular: fresnelSchlick(F0, V.H) x specularLobe x sun x N.L, H = normalize(L + V) (the normal when
// sun and view are opposed), every cosine clamped to 0..1.
// 1 - N.H^2 uses the clamped N.H, as the reference does: |N x H|^2 where N.H is above 0, and 1 where the clamp made it 0.
vec3 sunSpecular(vec3 f0, float roughness, vec3 n, vec3 v, vec3 sunDirection, vec3 sun) {
  vec3 h = normalizeOr(sunDirection + v, n);
  float nDotL = saturate(dot(n, sunDirection));
  float nDotV = saturate(dot(n, v));
  float nDotH = saturate(dot(n, h));
  float vDotH = saturate(dot(v, h));
  vec3 nCrossH = cross(n, h);
  float oneMinusNDotH2 = dot(n, h) > 0.0 ? dot(nCrossH, nCrossH) : 1.0;
  float lobe = specularLobe(roughness, roughnessFloor, nDotL, nDotV, nDotH, oneMinusNDotH2) * nDotL;
  return (fresnelSchlick(f0, vDotH) * lobe) * sun;
}

// realistic.ts environmentBrdf: r = roughness x (-1, -0.0275, -0.572, 0.022) + (1, 0.0425, 1.04, -0.04),
// a004 = min(r.x^2, 2^(-9.28 N.V)) x r.x + r.y, A = -1.04 a004 + r.z, B = 1.04 a004 + r.w, clamp(F0 x A + B, 0, 1).
vec3 environmentBrdf(vec3 f0, float roughness, float nDotV) {
  float rx = roughness * -1.0 + 1.0;
  float ry = roughness * -0.0275 + 0.0425;
  float rz = roughness * -0.572 + 1.04;
  float rw = roughness * 0.022 - 0.04;
  float a004 = min(rx * rx, exp2(-9.28 * nDotV)) * rx + ry;
  float a = -1.04 * a004 + rz;
  float b = 1.04 * a004 + rw;
  return clamp(f0 * a + b, 0.0, 1.0);
}

// realistic.ts environmentColor: mix(skyGradient(r), hemisphereAmbient(r), roughness).
vec3 environmentColor(vec3 r, float roughness) {
  return mix(skyGradient(r), hemisphereAmbient(r), roughness);
}

// realistic.ts environmentSpecular: environmentColor(reflectView(v, n), roughness) x environmentBrdf(F0, roughness, N.V)
// x mix(1, occlusion, specularOcclusion).
vec3 environmentSpecular(vec3 f0, float roughness, float occlusion, vec3 n, vec3 v) {
  vec3 environment = environmentColor(reflectView(v, n), roughness);
  vec3 brdf = environmentBrdf(f0, roughness, saturate(dot(n, v)));
  return (environment * brdf) * mix(1.0, occlusion, specularOcclusion);
}

// realistic.ts ambientDiffuse: albedo x hemisphereAmbient(n) x occlusion.
vec3 ambientDiffuse(vec3 albedo, vec3 n, float occlusion) {
  return (albedo * hemisphereAmbient(n)) * occlusion;
}

// realistic.ts shadeRealistic. Directions are normalised first; a normal or a sun direction with no length counts as
// up, a view with no length as the normal. Roughness, metallic and occlusion are clamped to 0..1.
Shaded shadeRealistic(Surface s, float sunVisibility, vec3 view, float distanceToEye, float height, float cameraHeight) {
  vec3 n = normalizeOr(s.normal, UP);
  vec3 v = normalizeOr(view, n);
  vec3 sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  float roughness = saturate(s.roughness);
  float metallic = saturate(s.metallic);
  float occlusion = saturate(s.occlusion);

  vec3 albedo = diffuseAlbedo(s.baseColor, metallic);
  vec3 f0 = specularF0(dielectricF0, s.baseColor, metallic);
  vec3 sun = sunLight(sunVisibility);

  vec3 direct = sunDiffuse(albedo, sun, dot(n, sunDirection));
  vec3 ambient = ambientDiffuse(albedo, n, occlusion);
  vec3 specular = sunSpecular(f0, roughness, n, v, sunDirection, sun) + environmentSpecular(f0, roughness, occlusion, n, v);
  return composeLit(direct, ambient, specular, fogAmount(distanceToEye, height, cameraHeight), s.emissive);
}

// shadeLit.ts shadeLit: this shader is the realistic look's.
Shaded shadeLit(Surface s, float sunVisibility, vec3 view, float distanceToEye, float height, float cameraHeight) {
  return shadeRealistic(s, sunVisibility, view, distanceToEye, height, cameraHeight);
}
`;

/* --------------------------------------------------------------------------------------- the stylised look */

/** `stylised.ts` and `distancePlanes` of `fog.ts`: every term of the stylised look, then `shadeLit` as that look. */
const STYLISED_TERMS = `
// fog.ts distancePlanes: x = clamp(amount, 0, 1) x fogPlanes, i = floor(x), f = x - i,
// (i + smoothstep(0.5 - w, 0.5 + w, f)) / fogPlanes, w = fogPlaneSoftness.
float distancePlanes(float amount) {
  float x = clamp(amount, 0.0, 1.0) * fogPlanes;
  float i = floor(x);
  float f = x - i;
  return (i + smoothstep(0.5 - fogPlaneSoftness, 0.5 + fogPlaneSoftness, f)) / fogPlanes;
}

// stylised.ts suppressDetail: mix(fine, coarse, amount).
vec3 suppressDetail(vec3 fine, vec3 coarse, float amount) {
  return mix(fine, coarse, amount);
}

// stylised.ts paletteResponse: max(mix(luma(c), c, paletteSaturation[slot]), 0) x paletteTint[slot], per channel.
vec3 paletteResponse(vec3 colour, int slot) {
  float grey = luma(colour);
  float saturation = paletteSaturation[slot];
  return max(mix(vec3(grey), colour, saturation), 0.0) * paletteTint[slot];
}

// stylised.ts bandNormal: normalize(mix(geometric, mapped, normalDetail)), or the geometric normal when the blend has no length.
vec3 bandNormal(vec3 geometric, vec3 mapped) {
  return normalizeOr(mix(geometric, mapped, normalDetail), geometric);
}

// stylised.ts bandLight: mid x smoothstep(t0 - w, t0 + w, q) + (top - mid) x smoothstep(t1 - w, t1 + w, q).
float bandLight(float q) {
  float w = bandSoftness;
  float lower = smoothstep(bandThresholds.x - w, bandThresholds.x + w, q);
  float upper = smoothstep(bandThresholds.y - w, bandThresholds.y + w, q);
  return bandLevels.x * lower + (bandLevels.y - bandLevels.x) * upper;
}

// stylised.ts shadowBand: smoothstep(shadowEdge - w, shadowEdge + w, visibility), w = shadowSoftness.
float shadowBand(float visibility) {
  return smoothstep(shadowEdge - shadowSoftness, shadowEdge + shadowSoftness, visibility);
}

// stylised.ts shadeLight: mix(ambient, luma(ambient) x shadeTint, shadeTintAmount).
vec3 shadeLight(vec3 ambient) {
  return mix(ambient, shadeTint * luma(ambient), shadeTintAmount);
}

// stylised.ts shadeForm: mix(shadeFormLevels[0] x shadeFormGroundTint, shadeFormLevels[1] x shadeFormSkyTint,
// smoothstep(t - w, t + w, N.y)), t = shadeFormThreshold, w = shadeFormSoftness.
vec3 shadeForm(float normalY) {
  float sky = smoothstep(shadeFormThreshold - shadeFormSoftness, shadeFormThreshold + shadeFormSoftness, normalY);
  return mix(shadeFormGroundTint * shadeFormLevels.x, shadeFormSkyTint * shadeFormLevels.y, sky);
}

// stylised.ts stylisedShade: shadeLight(hemisphereAmbient(n)) x shadeForm(n.y).
vec3 stylisedShade(vec3 n) {
  return shadeLight(hemisphereAmbient(n)) * shadeForm(n.y);
}

// stylised.ts stylisedSunLight: sunRadiance x sunElevationFade x shadowBand(clamp(sunVisibility, 0, 1)).
vec3 stylisedSunLight(float sunVisibility) {
  vec3 sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  return frame.sunRadiance.rgb * (sunElevationFade(sunDirection) * shadowBand(saturate(sunVisibility)));
}

// stylised.ts accentShape: smoothstep(edge - w, edge + w, N.H), edge = mix(accentEdge[0], accentEdge[1], roughness), w = accentSoftness.
float accentShape(float nDotH, float roughness) {
  float edge = mix(accentEdge.x, accentEdge.y, roughness);
  return smoothstep(edge - accentSoftness, edge + accentSoftness, nDotH);
}

// stylised.ts shadeStylised. Directions are normalised first; a geometric normal or a sun direction with no length
// counts as up, a mapped normal with no length as the geometric one, a view with no length as the band normal.
Shaded shadeStylised(Surface s, float sunVisibility, vec3 view, float distanceToEye, float height, float cameraHeight) {
  vec3 geometric = normalizeOr(s.geometricNormal, UP);
  vec3 n = bandNormal(geometric, normalizeOr(s.normal, geometric));
  vec3 v = normalizeOr(view, n);
  vec3 sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  float roughness = saturate(s.roughness);
  float metallic = saturate(s.metallic);
  float occlusion = saturate(s.occlusion);
  int slot = s.slot;

  vec3 palette = paletteResponse(suppressDetail(s.baseColor, s.baseColorCoarse, colourSuppression[slot]), slot);
  vec3 colour = palette * mix(1.0, metalBody, metallic);
  vec3 sun = stylisedSunLight(sunVisibility);

  float band = bandLight(dot(n, sunDirection));
  vec3 direct = (colour * sun) * band;
  vec3 ambient = (colour * stylisedShade(n)) * mix(1.0, occlusion, occlusionStrength);
  vec3 h = normalizeOr(sunDirection + v, n);
  float accent = accentStrength[slot] * accentShape(saturate(dot(n, h)), roughness) * saturate(band / bandLevels.x);
  vec3 specular = (sun * mix(vec3(1.0), palette, metallic)) * accent;
  return composeLit(direct, ambient, specular, distancePlanes(fogAmount(distanceToEye, height, cameraHeight)), s.emissive);
}

// shadeLit.ts shadeLit: this shader is the stylised look's.
Shaded shadeLit(Surface s, float sunVisibility, vec3 view, float distanceToEye, float height, float cameraHeight) {
  return shadeStylised(s, sunVisibility, view, distanceToEye, height, cameraHeight);
}
`;

/* ------------------------------------------------------------------- the boundary's rules (litRules.ts) */

/**
 * `litRules.ts`: which texel, factor, vertex and row value becomes which shading input. `u_flags` is the material's
 * (`FLAG` in `drawGroups.ts`).
 */
function ruleTerms(layout: MeshLayout): string {
  const pms1 = layout === 'pms1';
  return `
// shading.ts srgbToLinear, on a value in 0..1.
vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

// shading.ts linearToSrgb, on a value in 0..1, without the rounding.
vec3 linearToSrgb(vec3 l) {
  vec3 c = clamp(l, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

// The material names a texture in the role; that texture is sRGB.
bool has(int role) {
  return (u_flags & (2u << uint(role))) != 0u;
}
bool isSrgb(int role) {
  return (u_flags & (64u << uint(role))) != 0u;
}

// A role that holds colour (base colour, emissive), as linear RGB: an sRGB texture is decoded by the sampler, a linear one here.
vec3 colourOf(vec3 sampled, int role) {
  return isSrgb(role) ? sampled : srgbToLinear(sampled);
}

// A role that holds data (normal, ORM, light), as the stored bytes over 255: an sRGB texture's decoded sample is encoded back.
vec3 storedOf(vec3 sampled, int role) {
  return isSrgb(role) ? linearToSrgb(sampled) : sampled;
}

// litRules.ts fragmentAlpha: texel.a x factor.a x tint.a; no texture counts as 1.
float fragmentAlpha(float texelAlpha) {
  return (has(0) ? texelAlpha : 1.0) * v_factor.a * v_rowLight.x;
}

// litRules.ts covered, for a masked material: alpha at least alphaCutoff.
bool covered(float alpha) {
  return alpha >= u_alphaCutoff;
}

// litRules.ts baseColorOf: texel x factor x color0 x tint. The texel and the factor are decoded from sRGB, the row's
// tint arrives decoded (drawGroups.ts), color0 is a linear multiplier used only when vertexColor is 'tint'.
vec3 baseColorOf(vec3 sampled) {
  vec3 texel = has(0) ? colourOf(sampled, 0) : vec3(1.0);
  vec3 color0 = (u_flags & 1u) != 0u ? v_color0.rgb : vec3(1.0);
  return texel * srgbToLinear(v_factor.rgb) * color0 * v_rowTint;
}

// litRules.ts ormOf: r occlusion, g roughness, b metallic; without the texture 1, 1, 0; occlusion times the row's sky sample.
vec3 ormOf(vec3 sampled) {
  vec3 orm = has(2) ? storedOf(sampled, 2) : vec3(1.0, 1.0, 0.0);
  return vec3(orm.r * v_rowLight.z, orm.g, orm.b);
}

// litRules.ts emissiveOf: the emissive texel decoded from sRGB, as it is; black without the texture.
vec3 emissiveOf(vec3 sampled) {
  return has(3) ? colourOf(sampled, 3) : vec3(0.0);
}

// The interpolated vertex normal in world space, a unit vector, or world up on a layout without one (or where it has no length).
vec3 vertexNormal() {
  return ${pms1 ? 'normalizeOr(v_normal, UP)' : 'UP'};
}

// litRules.ts shadingNormal. A normal texel is v = bytes / 255 * 2 - 1. No normal texture, or normalSpace 'none': the
// vertex normal. 'world': normalize(v). 'tangent': normalize(T v.x + B v.y + N v.z), B = cross(N, T) x sign; without a
// tangent, N. A texel with no length gives the vertex normal.
vec3 shadingNormal(vec3 sampled, vec3 n) {
  uint space = (u_flags >> 11u) & 3u;
  if (!has(1) || space == 0u) return n;
  vec3 v = storedOf(sampled, 1) * 2.0 - 1.0;
  if (space == 1u) return normalizeOr(v, n);
${pms1 ? `  vec3 t = normalizeOr(v_tangent.xyz, vec3(0.0));
  vec3 b = cross(n, t) * v_tangent.w;
  return normalizeOr(t * v.x + b * v.y + n * v.z, n);` : '  return n;'}
}

${SHADOW_RECEIVE_TERMS}
// litRules.ts sunVisibilityOf. far is the far baked value: the light texel's g, or the row's sun sample. Without a
// shadow block (frame.shadow.x, the map size, is 0) it is far. With one the map decides near the camera: near is
// min(the light texel's r, the map's visibility) under a light texture and the map's visibility without one, and the
// result is near x (1 - fade) + far x fade with fade = shadowFade(edge, fadeStart), so beyond the map's edge it is far.
// lightTexture says whether the material's light texture enters (a water fragment's never does).
float sunVisibilityOf(vec3 sampled, bool lightTexture, vec3 position, vec3 geometricNormal) {
  float far = lightTexture ? storedOf(sampled, 4).g : v_rowLight.y;
  if (frame.shadow.x == 0.0) return far;
  vec2 received = shadowReceive(position, geometricNormal);
  float near = lightTexture ? min(storedOf(sampled, 4).r, received.x) : received.x;
  float fade = shadowFade(received.y, frame.shadow.w);
  return near * (1.0 - fade) + far * fade;
}
`;
}

/**
 * The shadow map's receiving terms of `litRules.ts` (`shadowFade`, `shadowDepthScale`, `shadowTexelLit`,
 * `shadowReceive`). The frame block carries the shadow block as it is: `shadowMatrix` its `viewProjection`, `shadow`
 * its map size, `depthBias`, `normalBias` and `fadeStart`. The map is `u_shadowMap`, a depth texture read texel by
 * texel (`texelFetch`, no filtering and no comparison by the sampler: the comparisons are the rule's own).
 */
const SHADOW_RECEIVE_TERMS = `
// litRules.ts shadowFade: clamp((edge - fadeStart) / (1 - fadeStart), 0, 1).
float shadowFade(float edge, float fadeStart) {
  return saturate((edge - fadeStart) / (1.0 - fadeStart));
}

// litRules.ts shadowDepthScale: depth units per metre along the light, the length of the projection's depth row
// (m[2], m[6], m[10]; GLSL's m[column][row]).
float shadowDepthScale() {
  return length(vec3(frame.shadowMatrix[0][2], frame.shadowMatrix[1][2], frame.shadowMatrix[2][2]));
}

// litRules.ts shadowTexelLit: lit unless the receiver's depth less the bias is GREATER than the stored depth; at equality lit.
bool shadowTexelLit(float receiverDepth, float biasDepth, float storedDepth) {
  return !(receiverDepth - biasDepth > storedDepth);
}

// The map's stored depth at texel (tx, ty) of the rule: column 0 at the projection's left, row 0 at its top. The map was
// drawn with WebGL's window y running up, so the rule's row ty is the texture's row mapSize - 1 - ty.
float storedShadowDepth(int tx, int ty, int mapSize) {
  return texelFetch(u_shadowMap, ivec2(tx, mapSize - 1 - ty), 0).r;
}

// litRules.ts shadowReceive: x the visibility after the 3 by 3 filter, y the edge (the fade weight's input).
//   own   = viewProjection x position (affine: no divide);  edge = max(|own.x|, |own.y|), at the receiver's own position
//   moved = position + geometricNormal x normalBias;  c = viewProjection x moved;  depth = c.z
//   depth outside 0..1: visibility 1
//   tx = floor((c.x x 0.5 + 0.5) x mapSize), ty = floor((0.5 - c.y x 0.5) x mapSize)
//   bias = depthBias x shadowDepthScale
//   visibility = the share of the nine texels (tx + -1..1, ty + -1..1) lit by shadowTexelLit; a texel outside the map is lit
// The texel column and row are clamped to -2 .. mapSize + 1 before they become integers: every tap of a receiver that far
// outside is outside the map either way, and the clamp keeps a far receiver's integer in range.
vec2 shadowReceive(vec3 position, vec3 geometricNormal) {
  vec3 own = (frame.shadowMatrix * vec4(position, 1.0)).xyz;
  float edge = max(abs(own.x), abs(own.y));
  vec3 c = (frame.shadowMatrix * vec4(position + geometricNormal * frame.shadow.z, 1.0)).xyz;
  float depth = c.z;
  if (!(depth >= 0.0 && depth <= 1.0)) return vec2(1.0, edge);
  float size = frame.shadow.x;
  int mapSize = int(size);
  int tx = int(clamp(floor((c.x * 0.5 + 0.5) * size), -2.0, size + 1.0));
  int ty = int(clamp(floor((0.5 - c.y * 0.5) * size), -2.0, size + 1.0));
  float bias = frame.shadow.y * shadowDepthScale();
  float lit = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      int x = tx + dx;
      int y = ty + dy;
      bool inside = x >= 0 && y >= 0 && x < mapSize && y < mapSize;
      if (!inside || shadowTexelLit(depth, bias, storedShadowDepth(x, y, mapSize))) lit += 1.0;
    }
  }
  return vec2(lit / 9.0, edge);
}
`;

/** The fragment inputs of a lit variant, as the vertex shader writes them. */
function fragmentInputs(layout: MeshLayout): string {
  return `in vec2 v_uv;
in vec4 v_color0;
in vec3 v_world;
flat in vec4 v_factor;
flat in uint v_entity;
flat in vec3 v_rowTint;
flat in vec3 v_rowLight;
${layout === 'pms1' ? 'in vec3 v_normal;\nin vec4 v_tangent;' : ''}
uniform sampler2D u_t0;
uniform sampler2D u_t1;
uniform sampler2D u_t2;
uniform sampler2D u_t3;
uniform sampler2D u_t4;
uniform sampler2D u_shadowMap;
uniform uint u_flags;
uniform float u_alphaCutoff;
`;
}

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const OUTPUTS: Record<DrawPass, string> = {
  capture: 'layout(location = 0) out vec4 o_color;\nlayout(location = 1) out uvec4 o_idDepth;',
  present: 'layout(location = 0) out vec4 o_color;',
};

export interface LitFragmentOptions { look: LookId; layout: MeshLayout; masked: boolean; pass: DrawPass }

/**
 * The fragment shader of a lit variant: `litFragment` of `litRules.ts`. It samples, decides coverage, builds the
 * surface (`surfaceOf`) and the light (`lightAt`), shades in the look, and writes `toDisplay` of the radiance, or the
 * frame's debug output: the shading normal as `n * 0.5 + 0.5`, the sun visibility, the ambient term, the roughness, or
 * the radiance over its range. The 8-bit target clamps to 0..1 and rounds to nearest, which is `toByte`.
 */
export function litFragmentGlsl(o: LitFragmentOptions, look: LookDefinition = LOOKS[o.look]): string {
  const stylised = look.id === 'stylised-v1';
  return `${HEAD}${FRAME_GLSL}${fragmentInputs(o.layout)}${OUTPUTS[o.pass]}
${lookConstantsGlsl(look)}
${SHARED_TERMS}${SURFACE_TERMS}${stylised ? STYLISED_TERMS : REALISTIC_TERMS}${ruleTerms(o.layout)}
void main() {
  // The look's sampling controls: the normal texture with normalMipBias added to its level, the coarse base colour
  // with colourMipBias added. A look whose colourMipBias is 0 has the fine colour as its coarse one.
  vec4 baseTexel = texture(u_t0, v_uv);
  ${stylised ? 'vec4 coarseTexel = texture(u_t0, v_uv, colourMipBias);' : ''}
  vec4 normalTexel = texture(u_t1, v_uv, normalMipBias);
  vec4 ormTexel = texture(u_t2, v_uv);
  vec4 emissiveTexel = texture(u_t3, v_uv);
  vec4 lightTexel = texture(u_t4, v_uv);
${o.masked ? '  if (!covered(fragmentAlpha(baseTexel.a))) discard;\n' : ''}
  // litRules.ts surfaceOf.
  vec3 n = vertexNormal();
  vec3 orm = ormOf(ormTexel.rgb);
  Surface s;
  s.baseColor = baseColorOf(baseTexel.rgb);
  s.baseColorCoarse = ${stylised ? 'baseColorOf(coarseTexel.rgb)' : 's.baseColor'};
  s.normal = shadingNormal(normalTexel.rgb, n);
  s.geometricNormal = ${o.layout === 'pms1' ? 'n' : 's.normal'};
  s.occlusion = orm.r;
  s.roughness = orm.g;
  s.metallic = orm.b;
  s.emissive = emissiveOf(emissiveTexel.rgb);
  s.slot = int((u_flags >> 13u) & 15u);

  // litRules.ts lightAt: view from the fragment to the camera, the distance its length, the heights as they are.
  float sunVisibility = sunVisibilityOf(lightTexel.rgb, has(4), v_world, s.geometricNormal);
  vec3 toEye = frame.eye.xyz - v_world;
  Shaded r = shadeLit(s, sunVisibility, toEye, length(toEye), v_world.y, frame.eye.y);

  // frame.debug.x: 0 the look's colour, then the debug outputs in the order of DEBUG_KINDS (frameBlock.ts debugCode).
  int code = int(frame.debug.x + 0.5);
  vec3 written;
  if (code == 0) written = toDisplay(r.radiance, frame.fog.z);
  else if (code == 1) written = s.normal * 0.5 + 0.5;
  else if (code == 2) written = vec3(sunVisibility);
  else if (code == 3) written = r.ambient;
  else if (code == 4) written = vec3(s.roughness);
  else written = r.radiance / frame.debug.y;
  o_color = vec4(written, 1.0);
${o.pass === 'capture' ? '  o_idDepth = uvec4(v_entity, floatBitsToUint(gl_FragCoord.z), 0u, 0u);\n' : ''}}
`;
}

/* ---------------------------------------------------------------------------------------------------- the sky */

/** The sky's vertex shader: one triangle that covers the viewport, from the vertex index alone. */
export const SKY_VERTEX_GLSL = `#version 300 es
void main() {
  gl_Position = vec4(float((gl_VertexID & 1) * 4 - 1), float((gl_VertexID >> 1) * 4 - 1), 0.0, 1.0);
}
`;

/**
 * The sky behind a lit frame: `background` of `litRules.ts`. The world direction of the view ray through the pixel's
 * centre (`viewRay`: the pixel unprojected at depth 0 and at depth 1 through the inverse of projection x view, each
 * divided by its w, and the difference normalised, so every pixel of a perspective frame has its own ray), then
 * `skyColor` through the frame's exposure and the look's display curve. No fog. A capture writes entity id 0 and depth 1
 * beside it, which is what the targets were cleared to. WebGL's window y runs up, as clip y does.
 */
export function skyFragmentGlsl(lookId: LookId, pass: DrawPass, look: LookDefinition = LOOKS[lookId]): string {
  return `${HEAD}${FRAME_GLSL}${OUTPUTS[pass]}
${lookConstantsGlsl(look)}
${SHARED_TERMS}
// litRules.ts viewRay: from the point the pixel sees on the near plane to the one on the far plane; world up when they coincide.
vec3 viewRay() {
  float nx = (gl_FragCoord.x / frame.viewport.x) * 2.0 - 1.0;
  float ny = (gl_FragCoord.y / frame.viewport.y) * 2.0 - 1.0;
  vec4 atNear = frame.skyInverse * vec4(nx, ny, 0.0, 1.0);
  vec4 atFar = frame.skyInverse * vec4(nx, ny, 1.0, 1.0);
  return normalizeOr(atFar.xyz / atFar.w - atNear.xyz / atNear.w, UP);
}

void main() {
  o_color = vec4(toDisplay(skyColor(viewRay()), frame.fog.z), 1.0);
${pass === 'capture' ? '  o_idDepth = uvec4(0u, 0x3f800000u, 0u, 0u);\n' : ''}}
`;
}

/* -------------------------------------------------------------------------------------------- the water path */

/** `water.ts` of `@pof-std/engine-materials`, and `lookFogAmount` of `fog.ts`, as each look evaluates them. */
function waterTerms(stylised: boolean): string {
  return `
// fog.ts lookFogAmount: ${stylised ? 'distancePlanes(fogAmount) in the stylised look' : 'fogAmount in the realistic look'}.
float lookFogAmount(float distanceToEye, float height, float cameraHeight) {
  return ${stylised ? 'distancePlanes(fogAmount(distanceToEye, height, cameraHeight))' : 'fogAmount(distanceToEye, height, cameraHeight)'};
}
${stylised ? `
// realistic.ts schlick: f0 + (1 - f0)(1 - cosine)^5, the fifth power by multiplication (water's reflectance, both looks).
float schlick(float f0, float cosine) {
  float m = 1.0 - cosine;
  float m2 = m * m;
  float weight = m2 * m2 * m;
  return f0 + (1.0 - f0) * weight;
}
` : ''}
// water.ts waterBodyLight: ${stylised ? 'stylisedSunLight x bandLight(N.L) + stylisedShade(N)' : 'sunLight x clamp(N.L, 0, 1) + hemisphereAmbient(N)'}.
vec3 waterBodyLight(vec3 n, float sunVisibility) {
  float nDotL = dot(n, normalizeOr(frame.sunDirection.xyz, UP));
  return ${stylised ? 'stylisedSunLight(sunVisibility) * bandLight(nDotL) + stylisedShade(n)' : 'sunLight(sunVisibility) * saturate(nDotL) + hemisphereAmbient(n)'};
}

// water.ts waterGlint, before the shore fade, H = normalize(L + V) (N when they are opposed), every cosine clamped to 0..1:
${stylised
    ? `// waterAccent x smoothstep(waterAccentEdge - w, waterAccentEdge + w, N.H) x stylisedSunLight, w = waterAccentSoftness.
vec3 waterGlint(vec3 n, vec3 v, float sunVisibility) {
  vec3 sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  vec3 h = normalizeOr(sunDirection + v, n);
  float nDotH = saturate(dot(n, h));
  float accent = waterAccent * smoothstep(waterAccentEdge - waterAccentSoftness, waterAccentEdge + waterAccentSoftness, nDotH);
  return stylisedSunLight(sunVisibility) * accent;
}`
    : `// schlick(waterF0, V.H) x specularLobe(waterRoughness, roughnessFloor, N.L, N.V, N.H) x N.L x sunLight; 1 - N.H^2 as |N x H|^2
// where N.H is above 0 and 1 where the clamp made it 0, as sunSpecular does.
vec3 waterGlint(vec3 n, vec3 v, float sunVisibility) {
  vec3 sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  vec3 h = normalizeOr(sunDirection + v, n);
  float nDotH = saturate(dot(n, h));
  float nDotL = saturate(dot(n, sunDirection));
  vec3 nCrossH = cross(n, h);
  float oneMinusNDotH2 = dot(n, h) > 0.0 ? dot(nCrossH, nCrossH) : 1.0;
  float lobe = specularLobe(waterRoughness, roughnessFloor, nDotL, saturate(dot(n, v)), nDotH, oneMinusNDotH2) * nDotL;
  return sunLight(sunVisibility) * (schlick(waterF0, saturate(dot(v, h))) * lobe);
}`}

// water.ts waterColor: d = max(depth, 0); colour = mix(waterDeep, waterShallow, exp(-waterExtinction d));
// body = colour x waterBodyLight(N); shore = 1 - exp(-waterShoreFade d); F = schlick(waterF0, clamp(N.V, 0, 1));
// surface = mix(body, skyGradient(reflectView(V, N)), F x shore); lit = surface + waterGlint x shore;
// result = mix(lit, fogColor, lookFogAmount). A normal with no length counts as up, a view with no length as the normal.
vec3 waterColor(float depth, vec3 normal, float sunVisibility, vec3 view, float distanceToEye, float height, float cameraHeight) {
  vec3 n = normalizeOr(normal, UP);
  vec3 v = normalizeOr(view, n);
  float d = max(depth, 0.0);
  vec3 colour = mix(waterDeep, waterShallow, exp(-waterExtinction * d));
  vec3 body = colour * waterBodyLight(n, sunVisibility);
  float shore = 1.0 - exp(-waterShoreFade * d);
  float reflectance = schlick(waterF0, saturate(dot(n, v)));
  vec3 surface = mix(body, skyGradient(reflectView(v, n)), reflectance * shore);
  vec3 lit = surface + waterGlint(n, v, sunVisibility) * shore;
  return applyFog(lit, fogColor(), lookFogAmount(distanceToEye, height, cameraHeight));
}
`;
}

/** `waterUv` and `waterNormal` of `litRules.ts`, with the contract's scroll and scale constants. */
const WATER_RULE_TERMS = `
const vec2 WATER_SCROLL_A = ${vec([...WATER_SCROLL_A])};
const vec2 WATER_SCROLL_B = ${vec([...WATER_SCROLL_B])};
const float WATER_SCALE_B = ${f(WATER_SCALE_B)};
const float WATER_DEPTH_RANGE = ${f(WATER_DEPTH_RANGE)};

// litRules.ts waterUv: a = uv + t x WATER_SCROLL_A / 60 (xy), b = uv x WATER_SCALE_B + t x WATER_SCROLL_B / 60 (zw).
vec4 waterUv(vec2 uv, float t) {
  return vec4(uv + (t * WATER_SCROLL_A) / 60.0, uv * WATER_SCALE_B + (t * WATER_SCROLL_B) / 60.0);
}

// litRules.ts waterNormal: each sample decoded as a tangent-space texel (bytes / 255 x 2 - 1), the whiteout blend
// normalize(a.x + b.x, a.y + b.y, a.z x b.z) ((0, 0, 1) when it has no length), then to world space by the row's tangent
// frame as shadingNormal does: normalize(T n.x + B n.y + N n.z), B = cross(N, T) x sign. Without a normal texture: N.
vec3 waterNormal(vec3 sampledA, vec3 sampledB, vec3 n) {
  if (!has(1)) return n;
  vec3 a = storedOf(sampledA, 1) * 2.0 - 1.0;
  vec3 b = storedOf(sampledB, 1) * 2.0 - 1.0;
  vec3 ts = normalizeOr(vec3(a.x + b.x, a.y + b.y, a.z * b.z), vec3(0.0, 0.0, 1.0));
  vec3 t = normalizeOr(v_tangent.xyz, vec3(0.0));
  vec3 bitangent = cross(n, t) * v_tangent.w;
  return normalizeOr(t * ts.x + bitangent * ts.y + n * ts.z, n);
}
`;

export interface WaterFragmentOptions { look: LookId; masked: boolean; pass: DrawPass }

/**
 * The fragment shader of the water path (`waterFragment` of `litRules.ts`), on the `pms1` layout (water needs a vertex
 * tangent): the normal texture sampled at `waterUv`'s two places with the look's `normalMipBias`, the wave normal, the
 * depth from the vertex colour's alpha, the sun visibility of a placed row (`sunVisibilityOf` without a light texture),
 * `waterColor`, and `toDisplay` of it or the frame's debug output: the wave normal, the visibility, `waterBodyLight` with
 * sun visibility 0, the look's `waterRoughness` (0 in a look without one) or the radiance over its range.
 */
export function waterFragmentGlsl(o: WaterFragmentOptions, look: LookDefinition = LOOKS[o.look]): string {
  const stylised = look.id === 'stylised-v1';
  const roughness = 'waterRoughness' in look.params ? 'waterRoughness' : '0.0';
  return `${HEAD}${FRAME_GLSL}${fragmentInputs('pms1')}${OUTPUTS[o.pass]}
${lookConstantsGlsl(look)}
${SHARED_TERMS}${SURFACE_TERMS}${stylised ? STYLISED_TERMS : REALISTIC_TERMS}${waterTerms(stylised)}${ruleTerms('pms1')}${WATER_RULE_TERMS}
void main() {
  // Every sample first: the base colour (a masked material's cut) and the normal texture at the two scrolled places.
  vec4 baseTexel = texture(u_t0, v_uv);
  vec4 uvs = waterUv(v_uv, frame.material.x);
  vec4 waveA = texture(u_t1, uvs.xy, normalMipBias);
  vec4 waveB = texture(u_t1, uvs.zw, normalMipBias);
${o.masked ? '  if (!covered(fragmentAlpha(baseTexel.a))) discard;\n' : ''}
  vec3 n = vertexNormal();
  vec3 wave = waterNormal(waveA.rgb, waveB.rgb, n);
  // A placed row's sun visibility: no light texture, the map received at the vertex normal, faded to the row's sun sample.
  float sunVisibility = sunVisibilityOf(vec3(0.0), false, v_world, n);
  float depth = v_color0.a * WATER_DEPTH_RANGE;
  vec3 toEye = frame.eye.xyz - v_world;
  vec3 radiance = waterColor(depth, wave, sunVisibility, toEye, length(toEye), v_world.y, frame.eye.y);

  int code = int(frame.debug.x + 0.5);
  vec3 written;
  if (code == 0) written = toDisplay(radiance, frame.fog.z);
  else if (code == 1) written = wave * 0.5 + 0.5;
  else if (code == 2) written = vec3(sunVisibility);
  else if (code == 3) written = waterBodyLight(wave, 0.0);
  else if (code == 4) written = vec3(${roughness});
  else written = radiance / frame.debug.y;
  o_color = vec4(written, 1.0);
${o.pass === 'capture' ? '  o_idDepth = uvec4(v_entity, floatBitsToUint(gl_FragCoord.z), 0u, 0u);\n' : ''}}
`;
}
