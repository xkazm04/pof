/**
 * WGSL source of the WebGPU backend's lit drawing (boundary version 3): the module of each lit variant and the sky
 * behind a lit frame. One source per variant, assembled from terms; the twin of `gl/litShaders.ts`, written in WGSL by
 * hand, not generated from the GLSL.
 *
 * A port, line by line. Every term below is one function named after the function of `@pof-std/engine-materials` (or
 * of `litRules.ts` in `@pof-std/engine-render3d`) it ports, with that function's formula, so a reader can lay the two
 * side by side. Where the port's text differs from the reference's, the comment says how and why:
 *  - `specularLobe` takes `1 - N.H^2` as an argument, computed as `|N x H|^2` (the header of `engine-materials` asks
 *    for the form without cancellation);
 *  - a function that reads the frame's light reads the frame uniform, which is in scope everywhere, instead of taking
 *    a `LightInputs`; the per-pixel members (sun visibility, view, distance, height) are arguments;
 *  - a look's parameters are constants of the module (`lookConstants.ts`), named as in `LookDefinition.params`; a list
 *    that a slot indexes at run time is a `var<private>` array, which WGSL indexes by reference;
 *  - `saturate` is WGSL's built-in, which is `clamp(x, 0, 1)` as `vec.ts` defines it.
 *
 * WGSL's `f32` is 32 bits everywhere, so there is no precision qualifier to state. Every texture is sampled first, in
 * uniform control flow (the branches on `material.flags` read a uniform only), then coverage is decided, then the
 * arithmetic runs.
 */
import { LOOKS } from '@pof-std/engine-materials';
import type { LookDefinition, LookId } from '@pof-std/engine-materials';
import type { MeshLayout } from '@pof-std/engine-render3d';
import { WATER_DEPTH_RANGE, WATER_SCALE_B, WATER_SCROLL_A, WATER_SCROLL_B } from '@pof-std/engine-render3d';
import { FRAME_BLOCK } from '../lit/frameBlock.ts';
import { floatLiteral, lookConstants, type LookConstant } from '../lit/lookConstants.ts';
import type { DrawPass } from '../lit/variants.ts';

/** Vertex attribute locations of the lit modules beyond the unlit ones (`shaders.ts` `LOC`): the vertex normal and tangent of `pms1`. */
export const LIT_LOC = { normal: 11, tangent: 12 } as const;

/** The frame block as a uniform struct (`frameBlock.ts` is its layout; every member is a mat4 or a vec4, so the offsets agree). */
const FRAME_WGSL = `struct Frame {
${FRAME_BLOCK.map(([name, type]) => `  ${name}: ${type === 'mat4' ? 'mat4x4<f32>' : 'vec4<f32>'},`).join('\n')}
};
@group(0) @binding(0) var<uniform> frame: Frame;
`;

/** The shadow map a lit module reads (`shadowReceive`), beside the frame uniform. */
const SHADOW_MAP_WGSL = '@group(0) @binding(1) var shadowMap: texture_depth_2d;\n';

const f = floatLiteral;
const vec = (values: readonly number[]): string => `vec${values.length}<f32>(${values.map(f).join(', ')})`;

/** One look constant as a WGSL declaration. */
function declare(c: LookConstant): string {
  if (c.shape === 'float') return `const ${c.name}: f32 = ${f(c.values[0])};`;
  if (c.shape === 'vec2' || c.shape === 'vec3') return `const ${c.name} = ${vec(c.values)};`;
  if (c.shape === 'floats') return `var<private> ${c.name}: array<f32, ${c.values.length}> = array<f32, ${c.values.length}>(${c.values.map(f).join(', ')});`;
  const n = c.values.length / 3;
  const entries = Array.from({ length: n }, (_, i) => vec(c.values.slice(i * 3, i * 3 + 3)));
  return `var<private> ${c.name}: array<vec3<f32>, ${n}> = array<vec3<f32>, ${n}>(${entries.join(', ')});`;
}

/** The constants of a look's modules, one per line. */
export function lookConstantsWgsl(look: LookDefinition): string {
  return lookConstants(look).map(declare).join('\n');
}

/* ------------------------------------------------------------------------------------------- the vertex stage */

/** What the lit vertex stage hands the fragment stage. `pms1` adds the vertex normal and tangent in world space. */
function litOutput(layout: MeshLayout): string {
  return `struct LitOut {
  @builtin(position) @invariant position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) color0: vec4<f32>,
  @location(2) world: vec3<f32>,
  @location(3) @interpolate(flat) factor: vec4<f32>,
  @location(4) @interpolate(flat) entity: u32,
  @location(5) @interpolate(flat) rowTint: vec3<f32>,
  @location(6) @interpolate(flat) rowLight: vec3<f32>,
${layout === 'pms1' ? '  @location(7) normal: vec3<f32>,\n  @location(8) tangent: vec4<f32>,\n' : ''}};
`;
}

/**
 * The vertex entry of a lit variant. As the unlit one (`shaders.ts`): `world = model * local`, then
 * `clip = projection * (view * world)` with the position `@invariant`, and no depth remap (WebGPU's depth is 0..1, the
 * frame projection's convention). It also passes on the world position, the row's tint and light sample, and on `pms1`
 * the vertex normal and tangent taken to world space by the row: `normalize(mat3(model) x n)` (the row is a rotation
 * and a uniform scale). A normal with no length stays the zero vector here; the fragment stage gives it its fallback.
 */
function litVertex(layout: MeshLayout): string {
  const head = `struct Material { uvTransform: vec4<f32>, flags: u32, alphaCutoff: f32 };
@group(1) @binding(0) var samp: sampler;
@group(1) @binding(1) var t0: texture_2d<f32>;
@group(1) @binding(2) var t1: texture_2d<f32>;
@group(1) @binding(3) var t2: texture_2d<f32>;
@group(1) @binding(4) var t3: texture_2d<f32>;
@group(1) @binding(5) var t4: texture_2d<f32>;
@group(1) @binding(6) var<uniform> material: Material;

fn place(local: vec3<f32>, uv: vec2<f32>, color0: vec4<f32>, m0: vec4<f32>, m1: vec4<f32>, m2: vec4<f32>, m3: vec4<f32>, factor: vec4<f32>, entity: u32, rowTint: vec3<f32>, rowLight: vec4<f32>) -> LitOut {
  var out: LitOut;
  let world = mat4x4<f32>(m0, m1, m2, m3) * vec4<f32>(local, 1.0);
  out.position = frame.projection * (frame.view * world);
  out.world = world.xyz;
  out.uv = uv * material.uvTransform.xy + material.uvTransform.zw;
  out.color0 = color0;
  out.factor = factor;
  out.entity = entity;
  out.rowTint = rowTint;
  out.rowLight = rowLight.xyz;
  return out;
}
`;
  if (layout === 'terrain') {
    return `${head}
@vertex
fn vs(
  @location(0) position: vec3<f32>,
  @location(1) m0: vec4<f32>,
  @location(2) m1: vec4<f32>,
  @location(3) m2: vec4<f32>,
  @location(4) m3: vec4<f32>,
  @location(5) factor: vec4<f32>,
  @location(6) entity: u32,
  @location(7) uv: vec2<f32>,
  @location(9) rowTint: vec3<f32>,
  @location(10) rowLight: vec4<f32>,
) -> LitOut {
  return place(position, uv, vec4<f32>(1.0), m0, m1, m2, m3, factor, entity, rowTint, rowLight);
}
`;
  }
  return `${head}
struct Decode { positionOffset: vec4<f32>, positionScale: vec4<f32>, uv: vec4<f32> };
@group(2) @binding(0) var<uniform> decode: Decode;

fn turned(v: vec3<f32>, m0: vec4<f32>, m1: vec4<f32>, m2: vec4<f32>) -> vec3<f32> {
  let w = mat3x3<f32>(m0.xyz, m1.xyz, m2.xyz) * v;
  let lengthSquared = dot(w, w);
  return select(vec3<f32>(0.0), w * inverseSqrt(lengthSquared), lengthSquared > 1e-12);
}

@vertex
fn vs(
  @location(0) q: vec4<f32>,
  @location(1) m0: vec4<f32>,
  @location(2) m1: vec4<f32>,
  @location(3) m2: vec4<f32>,
  @location(4) m3: vec4<f32>,
  @location(5) factor: vec4<f32>,
  @location(6) entity: u32,
  @location(7) uvq: vec2<f32>,
  @location(8) tint: vec4<f32>,
  @location(9) rowTint: vec3<f32>,
  @location(10) rowLight: vec4<f32>,
  @location(${LIT_LOC.normal}) normal: vec4<f32>,
  @location(${LIT_LOC.tangent}) tangent: vec4<f32>,
) -> LitOut {
  let local = decode.positionOffset.xyz + q.xyz * decode.positionScale.xyz;
  var out = place(local, decode.uv.xy + uvq * decode.uv.zw, tint, m0, m1, m2, m3, factor, entity, rowTint, rowLight);
  out.normal = turned(normal.xyz, m0, m1, m2);
  out.tangent = vec4<f32>(turned(tangent.xyz, m0, m1, m2), tangent.w);
  return out;
}
`;
}

/* -------------------------------------------------------------------------------- terms shared by both looks */

/** `vec.ts`, `display.ts` and `sky.ts` of `@pof-std/engine-materials`. */
const SHARED_TERMS = `
const UP = vec3<f32>(0.0, 1.0, 0.0);
const LUMA = vec3<f32>(0.2126, 0.7152, 0.0722);

// vec.ts saturate is WGSL's built-in saturate: clamp(x, 0, 1).

// vec.ts luma: dot(c, LUMA).
fn luma(c: vec3<f32>) -> f32 {
  return dot(c, LUMA);
}

// vec.ts normalizeOr: v / length(v), or fallback when dot(v, v) is not above 1e-12.
fn normalizeOr(v: vec3<f32>, fallback: vec3<f32>) -> vec3<f32> {
  let lengthSquared = dot(v, v);
  return select(fallback, v * (1.0 / sqrt(lengthSquared)), lengthSquared > 1e-12);
}

// vec.ts reflectView: 2 (n . v) n - v, with view pointing from the surface to the camera.
fn reflectView(view: vec3<f32>, normal: vec3<f32>) -> vec3<f32> {
  let twice = 2.0 * dot(normal, view);
  return twice * normal - view;
}

// display.ts filmicCurve: y = x(ax + b) / (x(cx + d) + e), x clamped to 0..1024 first and y to 0..1.
fn filmicCurve(x: f32) -> f32 {
  let v = clamp(x, 0.0, 1024.0);
  return saturate((v * (displayCurve[0] * v + displayCurve[1])) / (v * (displayCurve[2] * v + displayCurve[3]) + displayCurve[4]));
}

// display.ts srgbTransfer: 12.92 v up to 0.0031308, else 1.055 v^(1/2.4) - 0.055.
fn srgbTransfer(v: f32) -> f32 {
  return select(1.055 * pow(v, 1.0 / 2.4) - 0.055, 12.92 * v, v <= 0.0031308);
}

// display.ts applyExposure: radiance x max(exposure, 0).
fn applyExposure(radiance: vec3<f32>, exposure: f32) -> vec3<f32> {
  let e = max(exposure, 0.0);
  return radiance * e;
}

// display.ts toDisplay: applyExposure, then per channel srgbTransfer(filmicCurve(displayCurve, exposed)).
fn toDisplay(radiance: vec3<f32>, exposure: f32) -> vec3<f32> {
  let exposed = applyExposure(radiance, exposure);
  return vec3<f32>(srgbTransfer(filmicCurve(exposed.r)), srgbTransfer(filmicCurve(exposed.g)), srgbTransfer(filmicCurve(exposed.b)));
}

// sky.ts sunElevationFade: smoothstep(sunFade[0], sunFade[1], sunDirection.y).
fn sunElevationFade(sunDirection: vec3<f32>) -> f32 {
  return smoothstep(sunFade.x, sunFade.y, sunDirection.y);
}

// sky.ts hemisphereAmbient: sky = mix(skyHorizon, skyZenith, 0.5 + 0.2 max(n.y, 0)); mix(ground, sky, 0.5 + 0.5 n.y).
fn hemisphereAmbient(n: vec3<f32>) -> vec3<f32> {
  let sky = mix(frame.skyHorizon.rgb, frame.skyZenith.rgb, 0.5 + 0.2 * max(n.y, 0.0));
  return mix(frame.ground.rgb, sky, 0.5 + 0.5 * n.y);
}

// sky.ts skyGradient: sky = mix(skyHorizon, skyZenith, clamp(d.y, 0, 1) ^ skyExponent); mix(ground, sky, smoothstep(-horizonSoftness, horizonSoftness, d.y)).
fn skyGradient(d: vec3<f32>) -> vec3<f32> {
  let sky = mix(frame.skyHorizon.rgb, frame.skyZenith.rgb, pow(saturate(d.y), skyExponent));
  return mix(frame.ground.rgb, sky, smoothstep(-horizonSoftness, horizonSoftness, d.y));
}

// sky.ts sunGlow: sunRadiance x sunGlowStrength x max(d . sunDirection, 0) ^ sunGlowExponent x sunElevationFade.
fn sunGlow(d: vec3<f32>) -> vec3<f32> {
  let sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  let glow = sunGlowStrength * pow(max(dot(d, sunDirection), 0.0), sunGlowExponent) * sunElevationFade(sunDirection);
  return frame.sunRadiance.rgb * glow;
}

// sky.ts skyColor: skyGradient + sunGlow in the unit direction; a direction with no length counts as up.
fn skyColor(direction: vec3<f32>) -> vec3<f32> {
  let d = normalizeOr(direction, UP);
  return skyGradient(d) + sunGlow(d);
}
`;

/** `fog.ts` and `compose.ts`: read by the surface modules only (the sky is not fogged). */
const SURFACE_TERMS = `
// fog.ts fogOpticalDepth: fogDensity x distance x exp(-k cameraHeight) x g(k (height - cameraHeight)),
// g(x) = (1 - exp(-x)) / x, and 1 - x/2 where |x| < 0.001; exponents clamped to -50..50, distance to 0..1e7.
fn fogOpticalDepth(distanceToEye: f32, height: f32, cameraHeight: f32) -> f32 {
  let k = frame.fog.y;
  let x = clamp(k * (height - cameraHeight), -50.0, 50.0);
  let meanFactor = select((1.0 - exp(-x)) / x, 1.0 - 0.5 * x, abs(x) < 1e-3);
  let atCamera = exp(clamp(-k * cameraHeight, -50.0, 50.0));
  return max(frame.fog.x, 0.0) * clamp(distanceToEye, 0.0, 1e7) * atCamera * meanFactor;
}

// fog.ts fogAmount: 1 - exp(-min(fogOpticalDepth, 50)).
fn fogAmount(distanceToEye: f32, height: f32, cameraHeight: f32) -> f32 {
  return 1.0 - exp(-min(fogOpticalDepth(distanceToEye, height, cameraHeight), 50.0));
}

// fog.ts fogColor: skyHorizon x fogTint.
fn fogColor() -> vec3<f32> {
  return frame.skyHorizon.rgb * fogTint;
}

// fog.ts applyFog: mix(colour, fogColour, amount).
fn applyFog(colour: vec3<f32>, fogColour: vec3<f32>, amount: f32) -> vec3<f32> {
  return mix(colour, fogColour, amount);
}

// compose.ts addEmissive: reflected + emissive.
fn addEmissive(reflected: vec3<f32>, emissive: vec3<f32>) -> vec3<f32> {
  return reflected + emissive;
}

// What a shaded point gives back: the radiance after fog (ShadeResult.linear) and the ambient term (ShadeTerms.ambient).
struct Shaded {
  radiance: vec3<f32>,
  ambient: vec3<f32>,
};

// compose.ts composeLit: lit = addEmissive(direct + ambient + specular, emissive); linear = mix(lit, fogColor, fog).
// The display transform is applied where the output is written, because a debug output takes the radiance as it is.
fn composeLit(direct: vec3<f32>, ambient: vec3<f32>, specular: vec3<f32>, fog: f32, emissive: vec3<f32>) -> Shaded {
  let lit = addEmissive(direct + ambient + specular, emissive);
  return Shaded(applyFog(lit, fogColor(), fog), ambient);
}

// inputs.ts SurfaceInputs: the surface at the fragment, after sampling and the vertex colour.
struct Surface {
  baseColor: vec3<f32>,
  baseColorCoarse: vec3<f32>,
  normal: vec3<f32>,
  geometricNormal: vec3<f32>,
  roughness: f32,
  metallic: f32,
  occlusion: f32,
  emissive: vec3<f32>,
  slot: i32,
};
`;

/* -------------------------------------------------------------------------------------- the realistic look */

/** `realistic.ts`: every term of the realistic look, then `shadeLit` as that look. */
const REALISTIC_TERMS = `
// sky.ts sunLight: sunRadiance x clamp(sunVisibility, 0, 1) x sunElevationFade.
fn sunLight(sunVisibility: f32) -> vec3<f32> {
  let sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  return frame.sunRadiance.rgb * (saturate(sunVisibility) * sunElevationFade(sunDirection));
}

// realistic.ts diffuseAlbedo: baseColor x (1 - metallic).
fn diffuseAlbedo(baseColor: vec3<f32>, metallic: f32) -> vec3<f32> {
  return baseColor * (1.0 - metallic);
}

// realistic.ts specularF0: mix(dielectricF0, baseColor, metallic) per channel.
fn specularF0(dielectric: f32, baseColor: vec3<f32>, metallic: f32) -> vec3<f32> {
  return mix(vec3<f32>(dielectric), baseColor, metallic);
}

// realistic.ts sunDiffuse: albedo x sun x max(N.L, 0).
fn sunDiffuse(albedo: vec3<f32>, sun: vec3<f32>, nDotL: f32) -> vec3<f32> {
  return (albedo * sun) * max(nDotL, 0.0);
}

// realistic.ts schlick: f0 + (1 - f0)(1 - cosine)^5, the fifth power by multiplication.
fn schlick(f0: f32, cosine: f32) -> f32 {
  let m = 1.0 - cosine;
  let m2 = m * m;
  let weight = m2 * m2 * m;
  return f0 + (1.0 - f0) * weight;
}

// realistic.ts fresnelSchlick: schlick on each channel.
fn fresnelSchlick(f0: vec3<f32>, cosine: f32) -> vec3<f32> {
  return vec3<f32>(schlick(f0.r, cosine), schlick(f0.g, cosine), schlick(f0.b, cosine));
}

// realistic.ts specularLobe: r = max(roughness, floor), alpha = r^2, alpha2 = alpha^2,
// d = N.H^2 (alpha2 - 1) + 1, D = alpha2 / d^2, V = 0.5 / max(mix(2 N.L N.V, N.L + N.V, alpha), 1e-5), lobe = D x V.
// The port writes d = (1 - N.H^2) + N.H^2 alpha2 and takes 1 - N.H^2 as oneMinusNDotH2, which sunSpecular computes as
// |N x H|^2: the same value without the cancellation that costs float32 its digits at the lobe's peak.
fn specularLobe(roughness: f32, roughnessFloorOf: f32, nDotL: f32, nDotV: f32, nDotH: f32, oneMinusNDotH2: f32) -> f32 {
  let r = max(roughness, roughnessFloorOf);
  let alpha = r * r;
  let alpha2 = alpha * alpha;
  let d = oneMinusNDotH2 + nDotH * nDotH * alpha2;
  let distribution = alpha2 / (d * d);
  let visibility = 0.5 / max(mix(2.0 * nDotL * nDotV, nDotL + nDotV, alpha), 1e-5);
  return distribution * visibility;
}

// realistic.ts sunSpecular: fresnelSchlick(F0, V.H) x specularLobe x sun x N.L, H = normalize(L + V) (the normal when
// sun and view are opposed), every cosine clamped to 0..1.
// 1 - N.H^2 uses the clamped N.H, as the reference does: |N x H|^2 where N.H is above 0, and 1 where the clamp made it 0.
fn sunSpecular(f0: vec3<f32>, roughness: f32, n: vec3<f32>, v: vec3<f32>, sunDirection: vec3<f32>, sun: vec3<f32>) -> vec3<f32> {
  let h = normalizeOr(sunDirection + v, n);
  let nDotL = saturate(dot(n, sunDirection));
  let nDotV = saturate(dot(n, v));
  let nDotH = saturate(dot(n, h));
  let vDotH = saturate(dot(v, h));
  let nCrossH = cross(n, h);
  let oneMinusNDotH2 = select(1.0, dot(nCrossH, nCrossH), dot(n, h) > 0.0);
  let lobe = specularLobe(roughness, roughnessFloor, nDotL, nDotV, nDotH, oneMinusNDotH2) * nDotL;
  return (fresnelSchlick(f0, vDotH) * lobe) * sun;
}

// realistic.ts environmentBrdf: r = roughness x (-1, -0.0275, -0.572, 0.022) + (1, 0.0425, 1.04, -0.04),
// a004 = min(r.x^2, 2^(-9.28 N.V)) x r.x + r.y, A = -1.04 a004 + r.z, B = 1.04 a004 + r.w, clamp(F0 x A + B, 0, 1).
fn environmentBrdf(f0: vec3<f32>, roughness: f32, nDotV: f32) -> vec3<f32> {
  let rx = roughness * -1.0 + 1.0;
  let ry = roughness * -0.0275 + 0.0425;
  let rz = roughness * -0.572 + 1.04;
  let rw = roughness * 0.022 - 0.04;
  let a004 = min(rx * rx, exp2(-9.28 * nDotV)) * rx + ry;
  let a = -1.04 * a004 + rz;
  let b = 1.04 * a004 + rw;
  return clamp(f0 * a + b, vec3<f32>(0.0), vec3<f32>(1.0));
}

// realistic.ts environmentColor: mix(skyGradient(r), hemisphereAmbient(r), roughness).
fn environmentColor(r: vec3<f32>, roughness: f32) -> vec3<f32> {
  return mix(skyGradient(r), hemisphereAmbient(r), roughness);
}

// realistic.ts environmentSpecular: environmentColor(reflectView(v, n), roughness) x environmentBrdf(F0, roughness, N.V)
// x mix(1, occlusion, specularOcclusion).
fn environmentSpecular(f0: vec3<f32>, roughness: f32, occlusion: f32, n: vec3<f32>, v: vec3<f32>) -> vec3<f32> {
  let environment = environmentColor(reflectView(v, n), roughness);
  let brdf = environmentBrdf(f0, roughness, saturate(dot(n, v)));
  return (environment * brdf) * mix(1.0, occlusion, specularOcclusion);
}

// realistic.ts ambientDiffuse: albedo x hemisphereAmbient(n) x occlusion.
fn ambientDiffuse(albedo: vec3<f32>, n: vec3<f32>, occlusion: f32) -> vec3<f32> {
  return (albedo * hemisphereAmbient(n)) * occlusion;
}

// realistic.ts shadeRealistic. Directions are normalised first; a normal or a sun direction with no length counts as
// up, a view with no length as the normal. Roughness, metallic and occlusion are clamped to 0..1.
fn shadeRealistic(s: Surface, sunVisibility: f32, view: vec3<f32>, distanceToEye: f32, height: f32, cameraHeight: f32) -> Shaded {
  let n = normalizeOr(s.normal, UP);
  let v = normalizeOr(view, n);
  let sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  let roughness = saturate(s.roughness);
  let metallic = saturate(s.metallic);
  let occlusion = saturate(s.occlusion);

  let albedo = diffuseAlbedo(s.baseColor, metallic);
  let f0 = specularF0(dielectricF0, s.baseColor, metallic);
  let sun = sunLight(sunVisibility);

  let direct = sunDiffuse(albedo, sun, dot(n, sunDirection));
  let ambient = ambientDiffuse(albedo, n, occlusion);
  let specular = sunSpecular(f0, roughness, n, v, sunDirection, sun) + environmentSpecular(f0, roughness, occlusion, n, v);
  return composeLit(direct, ambient, specular, fogAmount(distanceToEye, height, cameraHeight), s.emissive);
}

// shadeLit.ts shadeLit: this module is the realistic look's.
fn shadeLit(s: Surface, sunVisibility: f32, view: vec3<f32>, distanceToEye: f32, height: f32, cameraHeight: f32) -> Shaded {
  return shadeRealistic(s, sunVisibility, view, distanceToEye, height, cameraHeight);
}
`;

/* --------------------------------------------------------------------------------------- the stylised look */

/** `stylised.ts` and `distancePlanes` of `fog.ts`: every term of the stylised look, then `shadeLit` as that look. */
const STYLISED_TERMS = `
// fog.ts distancePlanes: x = clamp(amount, 0, 1) x fogPlanes, i = floor(x), f = x - i,
// (i + smoothstep(0.5 - w, 0.5 + w, f)) / fogPlanes, w = fogPlaneSoftness.
fn distancePlanes(amount: f32) -> f32 {
  let x = clamp(amount, 0.0, 1.0) * fogPlanes;
  let i = floor(x);
  let f = x - i;
  return (i + smoothstep(0.5 - fogPlaneSoftness, 0.5 + fogPlaneSoftness, f)) / fogPlanes;
}

// stylised.ts suppressDetail: mix(fine, coarse, amount).
fn suppressDetail(fine: vec3<f32>, coarse: vec3<f32>, amount: f32) -> vec3<f32> {
  return mix(fine, coarse, amount);
}

// stylised.ts paletteResponse: max(mix(luma(c), c, paletteSaturation[slot]), 0) x paletteTint[slot], per channel.
fn paletteResponse(colour: vec3<f32>, slot: i32) -> vec3<f32> {
  let grey = luma(colour);
  let saturation = paletteSaturation[slot];
  return max(mix(vec3<f32>(grey), colour, saturation), vec3<f32>(0.0)) * paletteTint[slot];
}

// stylised.ts bandNormal: normalize(mix(geometric, mapped, normalDetail)), or the geometric normal when the blend has no length.
fn bandNormal(geometric: vec3<f32>, mapped: vec3<f32>) -> vec3<f32> {
  return normalizeOr(mix(geometric, mapped, normalDetail), geometric);
}

// stylised.ts bandLight: mid x smoothstep(t0 - w, t0 + w, q) + (top - mid) x smoothstep(t1 - w, t1 + w, q).
fn bandLight(q: f32) -> f32 {
  let w = bandSoftness;
  let lower = smoothstep(bandThresholds.x - w, bandThresholds.x + w, q);
  let upper = smoothstep(bandThresholds.y - w, bandThresholds.y + w, q);
  return bandLevels.x * lower + (bandLevels.y - bandLevels.x) * upper;
}

// stylised.ts shadowBand: smoothstep(shadowEdge - w, shadowEdge + w, visibility), w = shadowSoftness.
fn shadowBand(visibility: f32) -> f32 {
  return smoothstep(shadowEdge - shadowSoftness, shadowEdge + shadowSoftness, visibility);
}

// stylised.ts shadeLight: mix(ambient, luma(ambient) x shadeTint, shadeTintAmount).
fn shadeLight(ambient: vec3<f32>) -> vec3<f32> {
  return mix(ambient, shadeTint * luma(ambient), shadeTintAmount);
}

// stylised.ts shadeForm: mix(shadeFormLevels[0] x shadeFormGroundTint, shadeFormLevels[1] x shadeFormSkyTint,
// smoothstep(t - w, t + w, N.y)), t = shadeFormThreshold, w = shadeFormSoftness.
fn shadeForm(normalY: f32) -> vec3<f32> {
  let sky = smoothstep(shadeFormThreshold - shadeFormSoftness, shadeFormThreshold + shadeFormSoftness, normalY);
  return mix(shadeFormGroundTint * shadeFormLevels.x, shadeFormSkyTint * shadeFormLevels.y, sky);
}

// stylised.ts stylisedShade: shadeLight(hemisphereAmbient(n)) x shadeForm(n.y).
fn stylisedShade(n: vec3<f32>) -> vec3<f32> {
  return shadeLight(hemisphereAmbient(n)) * shadeForm(n.y);
}

// stylised.ts stylisedSunLight: sunRadiance x sunElevationFade x shadowBand(clamp(sunVisibility, 0, 1)).
fn stylisedSunLight(sunVisibility: f32) -> vec3<f32> {
  let sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  return frame.sunRadiance.rgb * (sunElevationFade(sunDirection) * shadowBand(saturate(sunVisibility)));
}

// stylised.ts accentShape: smoothstep(edge - w, edge + w, N.H), edge = mix(accentEdge[0], accentEdge[1], roughness), w = accentSoftness.
fn accentShape(nDotH: f32, roughness: f32) -> f32 {
  let edge = mix(accentEdge.x, accentEdge.y, roughness);
  return smoothstep(edge - accentSoftness, edge + accentSoftness, nDotH);
}

// stylised.ts shadeStylised. Directions are normalised first; a geometric normal or a sun direction with no length
// counts as up, a mapped normal with no length as the geometric one, a view with no length as the band normal.
fn shadeStylised(s: Surface, sunVisibility: f32, view: vec3<f32>, distanceToEye: f32, height: f32, cameraHeight: f32) -> Shaded {
  let geometric = normalizeOr(s.geometricNormal, UP);
  let n = bandNormal(geometric, normalizeOr(s.normal, geometric));
  let v = normalizeOr(view, n);
  let sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  let roughness = saturate(s.roughness);
  let metallic = saturate(s.metallic);
  let occlusion = saturate(s.occlusion);
  let slot = s.slot;

  let palette = paletteResponse(suppressDetail(s.baseColor, s.baseColorCoarse, colourSuppression[slot]), slot);
  let colour = palette * mix(1.0, metalBody, metallic);
  let sun = stylisedSunLight(sunVisibility);

  let band = bandLight(dot(n, sunDirection));
  let direct = (colour * sun) * band;
  let ambient = (colour * stylisedShade(n)) * mix(1.0, occlusion, occlusionStrength);
  let h = normalizeOr(sunDirection + v, n);
  let accent = accentStrength[slot] * accentShape(saturate(dot(n, h)), roughness) * saturate(band / bandLevels.x);
  let specular = (sun * mix(vec3<f32>(1.0), palette, metallic)) * accent;
  return composeLit(direct, ambient, specular, distancePlanes(fogAmount(distanceToEye, height, cameraHeight)), s.emissive);
}

// shadeLit.ts shadeLit: this module is the stylised look's.
fn shadeLit(s: Surface, sunVisibility: f32, view: vec3<f32>, distanceToEye: f32, height: f32, cameraHeight: f32) -> Shaded {
  return shadeStylised(s, sunVisibility, view, distanceToEye, height, cameraHeight);
}
`;

/* ------------------------------------------------------------------- the boundary's rules (litRules.ts) */

/** `litRules.ts`: which texel, factor, vertex and row value becomes which shading input. `material.flags` is `FLAG` of `drawGroups.ts`. */
function ruleTerms(layout: MeshLayout): string {
  const pms1 = layout === 'pms1';
  return `
// shading.ts srgbToLinear, on a value in 0..1.
fn srgbToLinear(c: vec3<f32>) -> vec3<f32> {
  return select(pow((c + 0.055) / 1.055, vec3<f32>(2.4)), c / 12.92, c <= vec3<f32>(0.04045));
}

// shading.ts linearToSrgb, on a value in 0..1, without the rounding.
fn linearToSrgb(l: vec3<f32>) -> vec3<f32> {
  let c = clamp(l, vec3<f32>(0.0), vec3<f32>(1.0));
  return select(1.055 * pow(c, vec3<f32>(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3<f32>(0.0031308));
}

// The material names a texture in the role; that texture is sRGB.
fn has(role: u32) -> bool {
  return (material.flags & (2u << role)) != 0u;
}
fn isSrgb(role: u32) -> bool {
  return (material.flags & (64u << role)) != 0u;
}

// A role that holds colour (base colour, emissive), as linear RGB: an sRGB texture is decoded by the sampler, a linear one here.
fn colourOf(sampled: vec3<f32>, role: u32) -> vec3<f32> {
  return select(srgbToLinear(sampled), sampled, isSrgb(role));
}

// A role that holds data (normal, ORM, light), as the stored bytes over 255: an sRGB texture's decoded sample is encoded back.
fn storedOf(sampled: vec3<f32>, role: u32) -> vec3<f32> {
  return select(sampled, linearToSrgb(sampled), isSrgb(role));
}

// litRules.ts fragmentAlpha: texel.a x factor.a x tint.a; no texture counts as 1.
fn fragmentAlpha(texelAlpha: f32, v: LitOut) -> f32 {
  return select(1.0, texelAlpha, has(0u)) * v.factor.a * v.rowLight.x;
}

// litRules.ts covered, for a masked material: alpha at least alphaCutoff.
fn covered(alpha: f32) -> bool {
  return alpha >= material.alphaCutoff;
}

// litRules.ts baseColorOf: texel x factor x color0 x tint. The texel and the factor are decoded from sRGB, the row's
// tint arrives decoded (drawGroups.ts), color0 is a linear multiplier used only when vertexColor is 'tint'.
fn baseColorOf(sampled: vec3<f32>, v: LitOut) -> vec3<f32> {
  let texel = select(vec3<f32>(1.0), colourOf(sampled, 0u), has(0u));
  let color0 = select(vec3<f32>(1.0), v.color0.rgb, (material.flags & 1u) != 0u);
  return texel * srgbToLinear(v.factor.rgb) * color0 * v.rowTint;
}

// litRules.ts ormOf: r occlusion, g roughness, b metallic; without the texture 1, 1, 0; occlusion times the row's sky sample.
fn ormOf(sampled: vec3<f32>, v: LitOut) -> vec3<f32> {
  let orm = select(vec3<f32>(1.0, 1.0, 0.0), storedOf(sampled, 2u), has(2u));
  return vec3<f32>(orm.r * v.rowLight.z, orm.g, orm.b);
}

// litRules.ts emissiveOf: the emissive texel decoded from sRGB, as it is; black without the texture.
fn emissiveOf(sampled: vec3<f32>) -> vec3<f32> {
  return select(vec3<f32>(0.0), colourOf(sampled, 3u), has(3u));
}

// The interpolated vertex normal in world space, a unit vector, or world up on a layout without one (or where it has no length).
fn vertexNormal(v: LitOut) -> vec3<f32> {
  return ${pms1 ? 'normalizeOr(v.normal, UP)' : 'UP'};
}

// litRules.ts shadingNormal. A normal texel is v = bytes / 255 * 2 - 1. No normal texture, or normalSpace 'none': the
// vertex normal. 'world': normalize(v). 'tangent': normalize(T v.x + B v.y + N v.z), B = cross(N, T) x sign; without a
// tangent, N. A texel with no length gives the vertex normal.
fn shadingNormal(sampled: vec3<f32>, n: vec3<f32>, v: LitOut) -> vec3<f32> {
  let space = (material.flags >> 11u) & 3u;
  if (!has(1u) || space == 0u) { return n; }
  let texel = storedOf(sampled, 1u) * 2.0 - 1.0;
  if (space == 1u) { return normalizeOr(texel, n); }
${pms1 ? `  let t = normalizeOr(v.tangent.xyz, vec3<f32>(0.0));
  let b = cross(n, t) * v.tangent.w;
  return normalizeOr(t * texel.x + b * texel.y + n * texel.z, n);` : '  return n;'}
}

${SHADOW_RECEIVE_TERMS}
// litRules.ts sunVisibilityOf. far is the far baked value: the light texel's g, or the row's sun sample. Without a
// shadow block (frame.shadow.x, the map size, is 0) it is far. With one the map decides near the camera: near is
// min(the light texel's r, the map's visibility) under a light texture and the map's visibility without one, and the
// result is near x (1 - fade) + far x fade with fade = shadowFade(edge, fadeStart), so beyond the map's edge it is far.
// lightTexture says whether the material's light texture enters (a water fragment's never does).
fn sunVisibilityOf(sampled: vec3<f32>, lightTexture: bool, v: LitOut, position: vec3<f32>, geometricNormal: vec3<f32>) -> f32 {
  let far = select(v.rowLight.y, storedOf(sampled, 4u).g, lightTexture);
  if (frame.shadow.x == 0.0) { return far; }
  let received = shadowReceive(position, geometricNormal);
  let near = select(received.x, min(storedOf(sampled, 4u).r, received.x), lightTexture);
  let fade = shadowFade(received.y, frame.shadow.w);
  return near * (1.0 - fade) + far * fade;
}
`;
}

/**
 * The shadow map's receiving terms of `litRules.ts` (`shadowFade`, `shadowDepthScale`, `shadowTexelLit`,
 * `shadowReceive`). The frame uniform carries the shadow block as it is: `shadowMatrix` its `viewProjection`, `shadow`
 * its map size, `depthBias`, `normalBias` and `fadeStart`. The map is `shadowMap` (group 0, binding 1), a depth
 * texture read texel by texel (`textureLoad`, no sampler, no comparison: the comparisons are the rule's own).
 */
const SHADOW_RECEIVE_TERMS = `
// litRules.ts shadowFade: clamp((edge - fadeStart) / (1 - fadeStart), 0, 1).
fn shadowFade(edge: f32, fadeStart: f32) -> f32 {
  return saturate((edge - fadeStart) / (1.0 - fadeStart));
}

// litRules.ts shadowDepthScale: depth units per metre along the light, the length of the projection's depth row
// (m[2], m[6], m[10]; WGSL's m[column][row]).
fn shadowDepthScale() -> f32 {
  return length(vec3<f32>(frame.shadowMatrix[0][2], frame.shadowMatrix[1][2], frame.shadowMatrix[2][2]));
}

// litRules.ts shadowTexelLit: lit unless the receiver's depth less the bias is GREATER than the stored depth; at equality lit.
fn shadowTexelLit(receiverDepth: f32, biasDepth: f32, storedDepth: f32) -> bool {
  return !(receiverDepth - biasDepth > storedDepth);
}

// The map's stored depth at texel (tx, ty) of the rule: column 0 at the projection's left, row 0 at its top, which is
// WebGPU's texture row 0 (its framebuffer y runs down from clip y = +1).
fn storedShadowDepth(tx: i32, ty: i32) -> f32 {
  return textureLoad(shadowMap, vec2<i32>(tx, ty), 0);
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
fn shadowReceive(position: vec3<f32>, geometricNormal: vec3<f32>) -> vec2<f32> {
  let own = (frame.shadowMatrix * vec4<f32>(position, 1.0)).xyz;
  let edge = max(abs(own.x), abs(own.y));
  let c = (frame.shadowMatrix * vec4<f32>(position + geometricNormal * frame.shadow.z, 1.0)).xyz;
  let depth = c.z;
  if (!(depth >= 0.0 && depth <= 1.0)) { return vec2<f32>(1.0, edge); }
  let size = frame.shadow.x;
  let mapSize = i32(size);
  let tx = i32(clamp(floor((c.x * 0.5 + 0.5) * size), -2.0, size + 1.0));
  let ty = i32(clamp(floor((0.5 - c.y * 0.5) * size), -2.0, size + 1.0));
  let bias = frame.shadow.y * shadowDepthScale();
  var lit = 0.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let x = tx + dx;
      let y = ty + dy;
      let inside = x >= 0 && y >= 0 && x < mapSize && y < mapSize;
      if (!inside) {
        lit += 1.0;
      } else if (shadowTexelLit(depth, bias, storedShadowDepth(x, y))) {
        lit += 1.0;
      }
    }
  }
  return vec2<f32>(lit / 9.0, edge);
}
`;

const OUTPUTS: Record<DrawPass, string> = {
  capture: 'struct FsOut {\n  @location(0) color: vec4<f32>,\n  @location(1) entity: u32,\n};\n',
  present: '',
};

export interface LitModuleOptions { look: LookId; layout: MeshLayout; masked: boolean; pass: DrawPass }

/**
 * The module of a lit variant: its vertex entry `vs` and its fragment entry `fs`, which is `litFragment` of
 * `litRules.ts`. It samples, decides coverage, builds the surface (`surfaceOf`) and the light (`lightAt`), shades in the
 * look, and writes `toDisplay` of the radiance, or the frame's debug output: the shading normal as `n * 0.5 + 0.5`, the
 * sun visibility, the ambient term, the roughness, or the radiance over its range. The `rgba8unorm` target clamps to
 * 0..1 and rounds to nearest, which is `toByte`.
 */
export function litModuleWgsl(o: LitModuleOptions, look: LookDefinition = LOOKS[o.look]): string {
  const stylised = look.id === 'stylised-v1';
  const capture = o.pass === 'capture';
  return `${FRAME_WGSL}${SHADOW_MAP_WGSL}${litOutput(o.layout)}${OUTPUTS[o.pass]}
${lookConstantsWgsl(look)}
${litVertex(o.layout)}${SHARED_TERMS}${SURFACE_TERMS}${stylised ? STYLISED_TERMS : REALISTIC_TERMS}${ruleTerms(o.layout)}
@fragment
fn fs(v: LitOut) -> ${capture ? 'FsOut' : '@location(0) vec4<f32>'} {
  // The look's sampling controls: the normal texture with normalMipBias added to its level, the coarse base colour
  // with colourMipBias added. A look whose colourMipBias is 0 has the fine colour as its coarse one.
  let baseTexel = textureSample(t0, samp, v.uv);
  ${stylised ? 'let coarseTexel = textureSampleBias(t0, samp, v.uv, colourMipBias);' : ''}
  let normalTexel = textureSampleBias(t1, samp, v.uv, normalMipBias);
  let ormTexel = textureSample(t2, samp, v.uv);
  let emissiveTexel = textureSample(t3, samp, v.uv);
  let lightTexel = textureSample(t4, samp, v.uv);
${o.masked ? '  if (!covered(fragmentAlpha(baseTexel.a, v))) { discard; }\n' : ''}
  // litRules.ts surfaceOf.
  let n = vertexNormal(v);
  let orm = ormOf(ormTexel.rgb, v);
  var s: Surface;
  s.baseColor = baseColorOf(baseTexel.rgb, v);
  s.baseColorCoarse = ${stylised ? 'baseColorOf(coarseTexel.rgb, v)' : 's.baseColor'};
  s.normal = shadingNormal(normalTexel.rgb, n, v);
  s.geometricNormal = ${o.layout === 'pms1' ? 'n' : 's.normal'};
  s.occlusion = orm.r;
  s.roughness = orm.g;
  s.metallic = orm.b;
  s.emissive = emissiveOf(emissiveTexel.rgb);
  s.slot = i32((material.flags >> 13u) & 15u);

  // litRules.ts lightAt: view from the fragment to the camera, the distance its length, the heights as they are.
  let sunVisibility = sunVisibilityOf(lightTexel.rgb, has(4u), v, v.world, s.geometricNormal);
  let toEye = frame.eye.xyz - v.world;
  let r = shadeLit(s, sunVisibility, toEye, length(toEye), v.world.y, frame.eye.y);

  // frame.debug.x: 0 the look's colour, then the debug outputs in the order of DEBUG_KINDS (frameBlock.ts debugCode).
  let code = i32(frame.debug.x + 0.5);
  var written: vec3<f32>;
  if (code == 0) { written = toDisplay(r.radiance, frame.fog.z); }
  else if (code == 1) { written = s.normal * 0.5 + 0.5; }
  else if (code == 2) { written = vec3<f32>(sunVisibility); }
  else if (code == 3) { written = r.ambient; }
  else if (code == 4) { written = vec3<f32>(s.roughness); }
  else { written = r.radiance / frame.debug.y; }
${capture ? '  var out: FsOut;\n  out.color = vec4<f32>(written, 1.0);\n  out.entity = v.entity;\n  return out;' : '  return vec4<f32>(written, 1.0);'}
}
`;
}

/* ---------------------------------------------------------------------------------------------------- the sky */

/**
 * The sky behind a lit frame: `background` of `litRules.ts`, one triangle over the viewport from the vertex index
 * alone. The world direction of the view ray through the pixel's centre (`viewRay`: the pixel unprojected at depth 0
 * and at depth 1 through the inverse of projection x view, each divided by its w, and the difference normalised, so
 * every pixel of a perspective frame has its own ray), then `skyColor` through the frame's exposure and the look's
 * display curve. No fog. A capture writes entity id 0 beside it; the pipeline writes no depth, so the depth target keeps
 * the 1 it was cleared to. WebGPU's framebuffer y runs down from the top row, so the pixel's clip y is `1 - 2 y / height`.
 */
export function skyModuleWgsl(lookId: LookId, pass: DrawPass, look: LookDefinition = LOOKS[lookId]): string {
  const capture = pass === 'capture';
  return `${FRAME_WGSL}${OUTPUTS[pass]}
${lookConstantsWgsl(look)}
${SHARED_TERMS}
@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  return vec4<f32>(f32((i & 1u) * 4u) - 1.0, f32((i >> 1u) * 4u) - 1.0, 0.0, 1.0);
}

// litRules.ts viewRay: from the point the pixel sees on the near plane to the one on the far plane; world up when they coincide.
fn viewRay(pixel: vec4<f32>) -> vec3<f32> {
  let nx = (pixel.x / frame.viewport.x) * 2.0 - 1.0;
  let ny = 1.0 - (pixel.y / frame.viewport.y) * 2.0;
  let atNear = frame.skyInverse * vec4<f32>(nx, ny, 0.0, 1.0);
  let atFar = frame.skyInverse * vec4<f32>(nx, ny, 1.0, 1.0);
  return normalizeOr(atFar.xyz / atFar.w - atNear.xyz / atNear.w, UP);
}

@fragment
fn fs(@builtin(position) pixel: vec4<f32>) -> ${capture ? 'FsOut' : '@location(0) vec4<f32>'} {
  let colour = vec4<f32>(toDisplay(skyColor(viewRay(pixel)), frame.fog.z), 1.0);
${capture ? '  var out: FsOut;\n  out.color = colour;\n  out.entity = 0u;\n  return out;' : '  return colour;'}
}
`;
}

/* -------------------------------------------------------------------------------------------- the water path */

/** `water.ts` of `@pof-std/engine-materials`, and `lookFogAmount` of `fog.ts`, as each look evaluates them; the twin of the GLSL. */
function waterTerms(stylised: boolean): string {
  return `
// fog.ts lookFogAmount: ${stylised ? 'distancePlanes(fogAmount) in the stylised look' : 'fogAmount in the realistic look'}.
fn lookFogAmount(distanceToEye: f32, height: f32, cameraHeight: f32) -> f32 {
  return ${stylised ? 'distancePlanes(fogAmount(distanceToEye, height, cameraHeight))' : 'fogAmount(distanceToEye, height, cameraHeight)'};
}
${stylised ? `
// realistic.ts schlick: f0 + (1 - f0)(1 - cosine)^5, the fifth power by multiplication (water's reflectance, both looks).
fn schlick(f0: f32, cosine: f32) -> f32 {
  let m = 1.0 - cosine;
  let m2 = m * m;
  let weight = m2 * m2 * m;
  return f0 + (1.0 - f0) * weight;
}
` : ''}
// water.ts waterBodyLight: ${stylised ? 'stylisedSunLight x bandLight(N.L) + stylisedShade(N)' : 'sunLight x clamp(N.L, 0, 1) + hemisphereAmbient(N)'}.
fn waterBodyLight(n: vec3<f32>, sunVisibility: f32) -> vec3<f32> {
  let nDotL = dot(n, normalizeOr(frame.sunDirection.xyz, UP));
  return ${stylised ? 'stylisedSunLight(sunVisibility) * bandLight(nDotL) + stylisedShade(n)' : 'sunLight(sunVisibility) * saturate(nDotL) + hemisphereAmbient(n)'};
}

// water.ts waterGlint, before the shore fade, H = normalize(L + V) (N when they are opposed), every cosine clamped to 0..1:
${stylised
    ? `// waterAccent x smoothstep(waterAccentEdge - w, waterAccentEdge + w, N.H) x stylisedSunLight, w = waterAccentSoftness.
fn waterGlint(n: vec3<f32>, v: vec3<f32>, sunVisibility: f32) -> vec3<f32> {
  let sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  let h = normalizeOr(sunDirection + v, n);
  let nDotH = saturate(dot(n, h));
  let accent = waterAccent * smoothstep(waterAccentEdge - waterAccentSoftness, waterAccentEdge + waterAccentSoftness, nDotH);
  return stylisedSunLight(sunVisibility) * accent;
}`
    : `// schlick(waterF0, V.H) x specularLobe(waterRoughness, roughnessFloor, N.L, N.V, N.H) x N.L x sunLight; 1 - N.H^2 as |N x H|^2
// where N.H is above 0 and 1 where the clamp made it 0, as sunSpecular does.
fn waterGlint(n: vec3<f32>, v: vec3<f32>, sunVisibility: f32) -> vec3<f32> {
  let sunDirection = normalizeOr(frame.sunDirection.xyz, UP);
  let h = normalizeOr(sunDirection + v, n);
  let nDotH = saturate(dot(n, h));
  let nDotL = saturate(dot(n, sunDirection));
  let nCrossH = cross(n, h);
  let oneMinusNDotH2 = select(1.0, dot(nCrossH, nCrossH), dot(n, h) > 0.0);
  let lobe = specularLobe(waterRoughness, roughnessFloor, nDotL, saturate(dot(n, v)), nDotH, oneMinusNDotH2) * nDotL;
  return sunLight(sunVisibility) * (schlick(waterF0, saturate(dot(v, h))) * lobe);
}`}

// water.ts waterColor: d = max(depth, 0); colour = mix(waterDeep, waterShallow, exp(-waterExtinction d));
// body = colour x waterBodyLight(N); shore = 1 - exp(-waterShoreFade d); F = schlick(waterF0, clamp(N.V, 0, 1));
// surface = mix(body, skyGradient(reflectView(V, N)), F x shore); lit = surface + waterGlint x shore;
// result = mix(lit, fogColor, lookFogAmount). A normal with no length counts as up, a view with no length as the normal.
fn waterColor(depth: f32, normal: vec3<f32>, sunVisibility: f32, view: vec3<f32>, distanceToEye: f32, height: f32, cameraHeight: f32) -> vec3<f32> {
  let n = normalizeOr(normal, UP);
  let v = normalizeOr(view, n);
  let d = max(depth, 0.0);
  let colour = mix(waterDeep, waterShallow, vec3<f32>(exp(-waterExtinction * d)));
  let body = colour * waterBodyLight(n, sunVisibility);
  let shore = 1.0 - exp(-waterShoreFade * d);
  let reflectance = schlick(waterF0, saturate(dot(n, v)));
  let surface = mix(body, skyGradient(reflectView(v, n)), vec3<f32>(reflectance * shore));
  let lit = surface + waterGlint(n, v, sunVisibility) * shore;
  return applyFog(lit, fogColor(), lookFogAmount(distanceToEye, height, cameraHeight));
}
`;
}

/** `waterUv` and `waterNormal` of `litRules.ts`, with the contract's scroll and scale constants. */
const WATER_RULE_TERMS = `
const WATER_SCROLL_A = ${vec([...WATER_SCROLL_A])};
const WATER_SCROLL_B = ${vec([...WATER_SCROLL_B])};
const WATER_SCALE_B: f32 = ${f(WATER_SCALE_B)};
const WATER_DEPTH_RANGE: f32 = ${f(WATER_DEPTH_RANGE)};

// litRules.ts waterUv: a = uv + t x WATER_SCROLL_A / 60 (xy), b = uv x WATER_SCALE_B + t x WATER_SCROLL_B / 60 (zw).
fn waterUv(uv: vec2<f32>, t: f32) -> vec4<f32> {
  return vec4<f32>(uv + (t * WATER_SCROLL_A) / 60.0, uv * WATER_SCALE_B + (t * WATER_SCROLL_B) / 60.0);
}

// litRules.ts waterNormal: each sample decoded as a tangent-space texel (bytes / 255 x 2 - 1), the whiteout blend
// normalize(a.x + b.x, a.y + b.y, a.z x b.z) ((0, 0, 1) when it has no length), then to world space by the row's tangent
// frame as shadingNormal does: normalize(T n.x + B n.y + N n.z), B = cross(N, T) x sign. Without a normal texture: N.
fn waterNormal(sampledA: vec3<f32>, sampledB: vec3<f32>, n: vec3<f32>, v: LitOut) -> vec3<f32> {
  if (!has(1u)) { return n; }
  let a = storedOf(sampledA, 1u) * 2.0 - 1.0;
  let b = storedOf(sampledB, 1u) * 2.0 - 1.0;
  let ts = normalizeOr(vec3<f32>(a.x + b.x, a.y + b.y, a.z * b.z), vec3<f32>(0.0, 0.0, 1.0));
  let t = normalizeOr(v.tangent.xyz, vec3<f32>(0.0));
  let bitangent = cross(n, t) * v.tangent.w;
  return normalizeOr(t * ts.x + bitangent * ts.y + n * ts.z, n);
}
`;

export interface WaterModuleOptions { look: LookId; masked: boolean; pass: DrawPass }

/**
 * The module of the water path (`waterFragment` of `litRules.ts`) on the `pms1` layout: the lit vertex entry `vs` and a
 * fragment entry `fs` that samples the normal texture at `waterUv`'s two places with the look's `normalMipBias`, builds
 * the wave normal, the depth from the vertex colour's alpha and a placed row's sun visibility, and writes `toDisplay` of
 * `waterColor` or the frame's debug output. The twin of `gl/litShaders.ts`'s `waterFragmentGlsl`.
 */
export function waterModuleWgsl(o: WaterModuleOptions, look: LookDefinition = LOOKS[o.look]): string {
  const stylised = look.id === 'stylised-v1';
  const capture = o.pass === 'capture';
  const roughness = 'waterRoughness' in look.params ? 'waterRoughness' : '0.0';
  return `${FRAME_WGSL}${SHADOW_MAP_WGSL}${litOutput('pms1')}${OUTPUTS[o.pass]}
${lookConstantsWgsl(look)}
${litVertex('pms1')}${SHARED_TERMS}${SURFACE_TERMS}${stylised ? STYLISED_TERMS : REALISTIC_TERMS}${waterTerms(stylised)}${ruleTerms('pms1')}${WATER_RULE_TERMS}
@fragment
fn fs(v: LitOut) -> ${capture ? 'FsOut' : '@location(0) vec4<f32>'} {
  // Every sample first: the base colour (a masked material's cut) and the normal texture at the two scrolled places.
  let baseTexel = textureSample(t0, samp, v.uv);
  let uvs = waterUv(v.uv, frame.material.x);
  let waveA = textureSampleBias(t1, samp, uvs.xy, normalMipBias);
  let waveB = textureSampleBias(t1, samp, uvs.zw, normalMipBias);
${o.masked ? '  if (!covered(fragmentAlpha(baseTexel.a, v))) { discard; }\n' : ''}
  let n = vertexNormal(v);
  let wave = waterNormal(waveA.rgb, waveB.rgb, n, v);
  // A placed row's sun visibility: no light texture, the map received at the vertex normal, faded to the row's sun sample.
  let sunVisibility = sunVisibilityOf(vec3<f32>(0.0), false, v, v.world, n);
  let depth = v.color0.a * WATER_DEPTH_RANGE;
  let toEye = frame.eye.xyz - v.world;
  let radiance = waterColor(depth, wave, sunVisibility, toEye, length(toEye), v.world.y, frame.eye.y);

  let code = i32(frame.debug.x + 0.5);
  var written: vec3<f32>;
  if (code == 0) { written = toDisplay(radiance, frame.fog.z); }
  else if (code == 1) { written = wave * 0.5 + 0.5; }
  else if (code == 2) { written = vec3<f32>(sunVisibility); }
  else if (code == 3) { written = waterBodyLight(wave, 0.0); }
  else if (code == 4) { written = vec3<f32>(${roughness}); }
  else { written = radiance / frame.debug.y; }
${capture ? '  var out: FsOut;\n  out.color = vec4<f32>(written, 1.0);\n  out.entity = v.entity;\n  return out;' : '  return vec4<f32>(written, 1.0);'}
}
`;
}
