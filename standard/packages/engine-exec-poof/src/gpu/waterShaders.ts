/**
 * WGSL source of the WebGPU backend's water path (boundary version 3, "Water" in `executor.ts`): the module of a
 * `water` material in a lit frame, `waterFragment` of `litRules.ts` ported term by term, as `litShaders.ts` ports the
 * standard path (whose vertex entry and shared, surface and look terms it reuses). The twin of `gl/waterShaders.ts`.
 * Water is opaque (`commandViolation` refuses a masked water material), so there is one variant per look and pass and
 * no coverage cut.
 */
import { LOOKS } from '@pof-std/engine-materials';
import type { LookDefinition, LookId } from '@pof-std/engine-materials';
import { WATER_DEPTH_RANGE, WATER_SCROLL_A, WATER_SCROLL_B, WATER_TRANSFORM_B } from '@pof-std/engine-render3d';
import { floatLiteral } from '../lit/lookConstants.ts';
import type { DrawPass } from '../lit/variants.ts';
import {
  FRAME_WGSL, OUTPUTS, REALISTIC_TERMS, SHADOW_MAP_WGSL, SHARED_TERMS, STYLISED_TERMS, SURFACE_TERMS, litOutput, litVertex, lookConstantsWgsl, ruleTerms,
} from './litShaders.ts';

const f = floatLiteral;
const vec = (values: readonly number[]): string => `vec${values.length}<f32>(${values.map(f).join(', ')})`;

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

// sky.ts skyReflection: mix(skyHorizon, skyZenith, clamp(d.y, 0, 1) ^ skyExponent): the sky without the ground, the
// horizon colour on and below the horizon.
fn skyReflection(d: vec3<f32>) -> vec3<f32> {
  return mix(frame.skyHorizon.rgb, frame.skyZenith.rgb, vec3<f32>(pow(saturate(d.y), skyExponent)));
}

// water.ts waterColor: d = max(depth, 0); colour = mix(waterDeep, waterShallow, exp(-waterExtinction d));
// body = colour x waterBodyLight(N); shore = 1 - exp(-waterShoreFade d); F = schlick(waterF0, clamp(N.V, 0, 1));
// surface = mix(body, skyReflection(reflectView(V, N)), F x shore); lit = surface + waterGlint x shore;
// result = mix(lit, fogColor, lookFogAmount). A normal with no length counts as up, a view with no length as the normal.
fn waterColor(depth: f32, normal: vec3<f32>, sunVisibility: f32, view: vec3<f32>, distanceToEye: f32, height: f32, cameraHeight: f32) -> vec3<f32> {
  let n = normalizeOr(normal, UP);
  let v = normalizeOr(view, n);
  let d = max(depth, 0.0);
  let colour = mix(waterDeep, waterShallow, vec3<f32>(exp(-waterExtinction * d)));
  let body = colour * waterBodyLight(n, sunVisibility);
  let shore = 1.0 - exp(-waterShoreFade * d);
  let reflectance = schlick(waterF0, saturate(dot(n, v)));
  let surface = mix(body, skyReflection(reflectView(v, n)), vec3<f32>(reflectance * shore));
  let lit = surface + waterGlint(n, v, sunVisibility) * shore;
  return applyFog(lit, fogColor(), lookFogAmount(distanceToEye, height, cameraHeight));
}
`;
}

/** `waterUv` and `waterNormal` of `litRules.ts`, with the contract's scroll constants and sample B's transform. */
const WATER_RULE_TERMS = `
const WATER_SCROLL_A = ${vec([...WATER_SCROLL_A])};
const WATER_SCROLL_B = ${vec([...WATER_SCROLL_B])};
// Sample B's transform, row by row: b = (T.x u + T.y v, T.z u + T.w v).
const WATER_TRANSFORM_B = ${vec([...WATER_TRANSFORM_B])};
const WATER_DEPTH_RANGE: f32 = ${f(WATER_DEPTH_RANGE)};

// litRules.ts waterUv: a = uv + t x WATER_SCROLL_A / 60 (xy), b = (T0 u + T1 v, T2 u + T3 v) + t x WATER_SCROLL_B / 60 (zw).
fn waterUv(uv: vec2<f32>, t: f32) -> vec4<f32> {
  let turned = vec2<f32>(WATER_TRANSFORM_B.x * uv.x + WATER_TRANSFORM_B.y * uv.y, WATER_TRANSFORM_B.z * uv.x + WATER_TRANSFORM_B.w * uv.y);
  return vec4<f32>(uv + (t * WATER_SCROLL_A) / 60.0, turned + (t * WATER_SCROLL_B) / 60.0);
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

/** `layout`: the mesh's, `pms1` when omitted; on `skin1` the vertex entry skins (`litVertex('skin1')`) and the fragment entry is the same. */
export interface WaterModuleOptions { look: LookId; pass: DrawPass; layout?: 'pms1' | 'skin1' }

/**
 * The module of the water path (`waterFragment` of `litRules.ts`) on the `pms1` layout: the lit vertex entry `vs` and a
 * fragment entry `fs` that samples the normal texture at `waterUv`'s two places with the look's `normalMipBias`, builds
 * the wave normal, the depth from the vertex colour's alpha and a placed row's sun visibility, and writes `toDisplay` of
 * `waterColor` or the frame's debug output. The twin of `gl/waterShaders.ts`'s `waterFragmentGlsl`.
 */
export function waterModuleWgsl(o: WaterModuleOptions, look: LookDefinition = LOOKS[o.look]): string {
  const stylised = look.id === 'stylised-v1';
  const capture = o.pass === 'capture';
  const roughness = 'waterRoughness' in look.params ? 'waterRoughness' : '1.0';
  return `${FRAME_WGSL}${SHADOW_MAP_WGSL}${litOutput('pms1')}${OUTPUTS[o.pass]}
${lookConstantsWgsl(look)}
${litVertex(o.layout ?? 'pms1')}${SHARED_TERMS}${SURFACE_TERMS}${stylised ? STYLISED_TERMS : REALISTIC_TERMS}${waterTerms(stylised)}${ruleTerms('pms1')}${WATER_RULE_TERMS}
@fragment
fn fs(v: LitOut) -> ${capture ? 'FsOut' : '@location(0) vec4<f32>'} {
  // Every sample first: the normal texture at the two scrolled places.
  let uvs = waterUv(v.uv, frame.material.x);
  let waveA = textureSampleBias(t1, samp, uvs.xy, normalMipBias);
  let waveB = textureSampleBias(t1, samp, uvs.zw, normalMipBias);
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
