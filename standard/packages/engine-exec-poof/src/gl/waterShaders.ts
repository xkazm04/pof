/**
 * GLSL ES 3.00 source of the WebGL2 backend's water path (boundary version 3, "Water" in `executor.ts`): the fragment
 * shader of a `water` material in a lit frame, `waterFragment` of `litRules.ts` ported term by term, as
 * `litShaders.ts` ports the standard path (whose shared, surface and look terms it reuses). The twin of
 * `gpu/waterShaders.ts`. Water is opaque (`commandViolation` refuses a masked water material), so there is one variant
 * per look and pass and no coverage cut.
 */
import { LOOKS } from '@pof-std/engine-materials';
import type { LookDefinition, LookId } from '@pof-std/engine-materials';
import { WATER_DEPTH_RANGE, WATER_SCROLL_A, WATER_SCROLL_B, WATER_TRANSFORM_B } from '@pof-std/engine-render3d';
import { floatLiteral } from '../lit/lookConstants.ts';
import type { DrawPass } from '../lit/variants.ts';
import {
  FRAME_GLSL, HEAD, OUTPUTS, REALISTIC_TERMS, SHARED_TERMS, STYLISED_TERMS, SURFACE_TERMS, fragmentInputs, lookConstantsGlsl, ruleTerms,
} from './litShaders.ts';

const f = floatLiteral;
const vec = (values: readonly number[]): string => `vec${values.length}(${values.map(f).join(', ')})`;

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

// sky.ts skyReflection: mix(skyHorizon, skyZenith, clamp(d.y, 0, 1) ^ skyExponent): the sky without the ground, the
// horizon colour on and below the horizon.
vec3 skyReflection(vec3 d) {
  return mix(frame.skyHorizon.rgb, frame.skyZenith.rgb, pow(saturate(d.y), skyExponent));
}

// water.ts waterColor: d = max(depth, 0); colour = mix(waterDeep, waterShallow, exp(-waterExtinction d));
// body = colour x waterBodyLight(N); shore = 1 - exp(-waterShoreFade d); F = schlick(waterF0, clamp(N.V, 0, 1));
// surface = mix(body, skyReflection(reflectView(V, N)), F x shore); lit = surface + waterGlint x shore;
// result = mix(lit, fogColor, lookFogAmount). A normal with no length counts as up, a view with no length as the normal.
vec3 waterColor(float depth, vec3 normal, float sunVisibility, vec3 view, float distanceToEye, float height, float cameraHeight) {
  vec3 n = normalizeOr(normal, UP);
  vec3 v = normalizeOr(view, n);
  float d = max(depth, 0.0);
  vec3 colour = mix(waterDeep, waterShallow, exp(-waterExtinction * d));
  vec3 body = colour * waterBodyLight(n, sunVisibility);
  float shore = 1.0 - exp(-waterShoreFade * d);
  float reflectance = schlick(waterF0, saturate(dot(n, v)));
  vec3 surface = mix(body, skyReflection(reflectView(v, n)), reflectance * shore);
  vec3 lit = surface + waterGlint(n, v, sunVisibility) * shore;
  return applyFog(lit, fogColor(), lookFogAmount(distanceToEye, height, cameraHeight));
}
`;
}

/** `waterUv` and `waterNormal` of `litRules.ts`, with the contract's scroll constants and sample B's transform. */
const WATER_RULE_TERMS = `
const vec2 WATER_SCROLL_A = ${vec([...WATER_SCROLL_A])};
const vec2 WATER_SCROLL_B = ${vec([...WATER_SCROLL_B])};
// Sample B's transform, row by row: b = (T.x u + T.y v, T.z u + T.w v).
const vec4 WATER_TRANSFORM_B = ${vec([...WATER_TRANSFORM_B])};
const float WATER_DEPTH_RANGE = ${f(WATER_DEPTH_RANGE)};

// litRules.ts waterUv: a = uv + t x WATER_SCROLL_A / 60 (xy), b = (T0 u + T1 v, T2 u + T3 v) + t x WATER_SCROLL_B / 60 (zw).
vec4 waterUv(vec2 uv, float t) {
  vec2 turned = vec2(WATER_TRANSFORM_B.x * uv.x + WATER_TRANSFORM_B.y * uv.y, WATER_TRANSFORM_B.z * uv.x + WATER_TRANSFORM_B.w * uv.y);
  return vec4(uv + (t * WATER_SCROLL_A) / 60.0, turned + (t * WATER_SCROLL_B) / 60.0);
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

export interface WaterFragmentOptions { look: LookId; pass: DrawPass }

/**
 * The fragment shader of the water path (`waterFragment` of `litRules.ts`), on the `pms1` layout (water needs a vertex
 * tangent): the normal texture sampled at `waterUv`'s two places with the look's `normalMipBias`, the wave normal, the
 * depth from the vertex colour's alpha, the sun visibility of a placed row (`sunVisibilityOf` without a light texture),
 * `waterColor`, and `toDisplay` of it or the frame's debug output: the wave normal, the visibility, `waterBodyLight` with
 * sun visibility 0, the look's `waterRoughness` (1 in a look without one) or the radiance over its range.
 */
export function waterFragmentGlsl(o: WaterFragmentOptions, look: LookDefinition = LOOKS[o.look]): string {
  const stylised = look.id === 'stylised-v1';
  const roughness = 'waterRoughness' in look.params ? 'waterRoughness' : '1.0';
  return `${HEAD}${FRAME_GLSL}${fragmentInputs('pms1')}${OUTPUTS[o.pass]}
${lookConstantsGlsl(look)}
${SHARED_TERMS}${SURFACE_TERMS}${stylised ? STYLISED_TERMS : REALISTIC_TERMS}${waterTerms(stylised)}${ruleTerms('pms1')}${WATER_RULE_TERMS}
void main() {
  // Every sample first: the normal texture at the two scrolled places.
  vec4 uvs = waterUv(v_uv, frame.material.x);
  vec4 waveA = texture(u_t1, uvs.xy, normalMipBias);
  vec4 waveB = texture(u_t1, uvs.zw, normalMipBias);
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
