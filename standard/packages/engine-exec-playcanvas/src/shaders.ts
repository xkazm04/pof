/**
 * The four ShaderMaterial programs (colour and ids, each for the two mesh layouts), in GLSL (WebGL2) and WGSL (WebGPU),
 * so PlayCanvas never needs its runtime GLSL-to-WGSL transpiler. No PlayCanvas chunk is included, so no lighting, fog,
 * gamma or tone mapping can reach the output.
 *
 * Uniforms, by who sets them:
 *  - the frame (device scope, once per pass): `poof_view`, `poof_projection` (the frame request's own matrices;
 *    PlayCanvas's camera matrices are not used) and `poof_role` (the debug role's index, -1 for none);
 *  - the draw group (its MeshInstance's parameters): the material's base colour factor (`poof_factor`, sRGB bytes / 255),
 *    uv transform (`poof_uv`: scale x, y, offset x, y), flags (`poof_flags`, `FLAG`) and its five role textures
 *    (`poof_t0` .. `poof_t4`, a 1 x 1 white texture where a role is empty); a pms1 mesh's decode (`poof_positionOffset`,
 *    `poof_positionScale`, `poof_uvDecode`: offset x, y, scale x, y). Integers travel as floats (exact below 2^24).
 *
 * Per instance (one instance vertex buffer per draw group): the model matrix as four vec4 columns (ATTR11..ATTR14) and
 * the entity id as a u32 (ATTR15).
 *
 * Vertex stage (plan decision D6): `world = model * local` first, then `clip = projection * (view * world)`, in 32-bit
 * float. GLSL marks the position `invariant gl_Position`. In WGSL, PlayCanvas 2.25 generates a VertexOutput struct whose
 * position is not `@invariant` (WebgpuShaderProcessorWGSL.processVaryings), but it passes the rest of the source through
 * unchanged, entry signature included. So each vertex shader keeps its `varying` lines (they give the fragment its
 * FragmentInput, at locations 0, 1, ... in declaration order) and returns its own `PoofVertexOut` with the same
 * locations and `@invariant @builtin(position)`; the generated VertexOutput goes unused. `test/shaders.test.ts` checks the
 * locations match the varying order. The frame's projection maps depth to 0 (near) .. 1 (far); WebGPU clips z to 0..w
 * and takes it as is, WebGL clips z to -w..w and maps it to (z/w + 1) / 2, so GLSL rewrites z as 2z - w.
 *
 * Colour: `shade()` of engine-render3d, written to an 8-bit target as encoded sRGB values:
 * encode(linear(base texel, white without one) * linear(factor) * tint). An sRGB texture is decoded by the sampler; a
 * linear one holding base colour is decoded here. With a debug role the output is that role's stored bytes (an sRGB
 * sample encoded back) or 255, 0, 255 where the material has no texture in it. Every branch depends on uniforms only,
 * so the samples sit in uniform control flow. Ids: (entity id, the window depth's f32 bits, 0, 0) into an RGBA32U
 * target, read back exactly.
 */
import { SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR13, SEMANTIC_ATTR14, SEMANTIC_ATTR15, SEMANTIC_COLOR, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0 } from 'playcanvas';
import type { MeshLayout } from '@pof-std/engine-render3d';

/** The bits of `poof_flags`: bit 0 the vertex colour tints; bits 1..5 the material fills role 0..4; bits 6..10 that role's texture is sRGB. */
export const FLAG = {
  tint: 1,
  present: (role: number): number => 2 << role,
  srgb: (role: number): number => 64 << role,
} as const;

export const ROLE_TEXTURES = ['poof_t0', 'poof_t1', 'poof_t2', 'poof_t3', 'poof_t4'] as const;

const INSTANCE_ATTRIBUTES = { aModel0: SEMANTIC_ATTR11, aModel1: SEMANTIC_ATTR12, aModel2: SEMANTIC_ATTR13, aModel3: SEMANTIC_ATTR14 };

export function attributesOf(layout: MeshLayout, ids: boolean): Record<string, string> {
  const mesh: Record<string, string> = layout === 'pms1'
    ? { aPosition: SEMANTIC_POSITION, aUv: SEMANTIC_TEXCOORD0, aTint: SEMANTIC_COLOR }
    : { aPosition: SEMANTIC_POSITION, aUv: SEMANTIC_TEXCOORD0 };
  return ids ? { aPosition: SEMANTIC_POSITION, ...INSTANCE_ATTRIBUTES, aEntity: SEMANTIC_ATTR15 } : { ...mesh, ...INSTANCE_ATTRIBUTES };
}

export interface ShaderSource { vertex: string; fragment: string }

// ---------------------------------------------------------------------------------------------------------------- GLSL

const GLSL_HEAD = `
invariant gl_Position;
attribute vec4 aModel0;
attribute vec4 aModel1;
attribute vec4 aModel2;
attribute vec4 aModel3;
uniform mat4 poof_view;
uniform mat4 poof_projection;
vec4 poofClip(vec3 local) {
  vec4 world = mat4(aModel0, aModel1, aModel2, aModel3) * vec4(local, 1.0);
  vec4 clip = poof_projection * (poof_view * world);
  clip.z = 2.0 * clip.z - clip.w;
  return clip;
}
`;

const GLSL_PMS1 = `
attribute vec4 aPosition;
uniform vec4 poof_positionOffset;
uniform vec4 poof_positionScale;
uniform vec4 poof_uvDecode;
vec3 poofLocal() { return poof_positionOffset.xyz + aPosition.xyz * poof_positionScale.xyz; }
`;

const GLSL_TERRAIN = `
attribute vec3 aPosition;
vec3 poofLocal() { return aPosition; }
`;

function glslColourVertex(layout: MeshLayout): string {
  const uv = layout === 'pms1' ? 'poof_uvDecode.xy + aUv * poof_uvDecode.zw' : 'aUv';
  const tint = layout === 'pms1' ? 'aTint' : 'vec4(1.0)';
  return `${GLSL_HEAD}${layout === 'pms1' ? GLSL_PMS1 : GLSL_TERRAIN}
attribute vec2 aUv;
${layout === 'pms1' ? 'attribute vec4 aTint;' : ''}
uniform vec4 poof_uv;
varying vec2 vUv;
varying vec4 vTint;
void main(void) {
  gl_Position = poofClip(poofLocal());
  vUv = (${uv}) * poof_uv.xy + poof_uv.zw;
  vTint = ${tint};
}
`;
}

/** PlayCanvas puts its own precision lines before this source, with none for `sampler2D`, whose default is `lowp`: an sRGB texel could arrive as a linear value in steps of 1/256. */
const GLSL_COLOUR_FRAGMENT = `
precision highp sampler2D;
varying vec2 vUv;
varying vec4 vTint;
uniform sampler2D poof_t0;
uniform sampler2D poof_t1;
uniform sampler2D poof_t2;
uniform sampler2D poof_t3;
uniform sampler2D poof_t4;
uniform vec4 poof_factor;
uniform float poof_flags;
uniform float poof_role;
vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
vec3 toSrgb(vec3 l) {
  l = clamp(l, 0.0, 1.0);
  return mix(l * 12.92, 1.055 * pow(l, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), l));
}
vec4 sampleRole(int r) {
  if (r == 0) return texture(poof_t0, vUv);
  if (r == 1) return texture(poof_t1, vUv);
  if (r == 2) return texture(poof_t2, vUv);
  if (r == 3) return texture(poof_t3, vUv);
  return texture(poof_t4, vUv);
}
vec4 shaded() {
  uint flags = uint(poof_flags);
  int role = int(poof_role);
  if (role < 0) {
    vec3 base = vec3(1.0);
    if ((flags & 2u) != 0u) {
      vec3 t = texture(poof_t0, vUv).rgb;
      base = (flags & 64u) != 0u ? t : toLinear(t);
    }
    vec3 tint = (flags & 1u) != 0u ? vTint.rgb : vec3(1.0);
    return vec4(toSrgb(base * toLinear(poof_factor.rgb) * tint), 1.0);
  }
  if ((flags & (2u << uint(role))) == 0u) return vec4(1.0, 0.0, 1.0, 1.0);
  vec3 s = sampleRole(role).rgb;
  return vec4((flags & (64u << uint(role))) != 0u ? toSrgb(s) : s, 1.0);
}
void main(void) {
  gl_FragColor = shaded();
}
`;

function glslIdVertex(layout: MeshLayout): string {
  return `${GLSL_HEAD}${layout === 'pms1' ? GLSL_PMS1 : GLSL_TERRAIN}
attribute uint aEntity;
flat varying uint vEntity;
void main(void) {
  gl_Position = poofClip(poofLocal());
  vEntity = aEntity;
}
`;
}

const GLSL_ID_FRAGMENT = `
flat varying uint vEntity;
void main(void) {
  gl_FragColor = uvec4(vEntity, floatBitsToUint(gl_FragCoord.z), 0u, 0u);
}
`;

// ---------------------------------------------------------------------------------------------------------------- WGSL

const WGSL_HEAD = `
attribute aModel0: vec4f;
attribute aModel1: vec4f;
attribute aModel2: vec4f;
attribute aModel3: vec4f;
uniform poof_view: mat4x4f;
uniform poof_projection: mat4x4f;
`;

const WGSL_PMS1 = `
attribute aPosition: vec4f;
uniform poof_positionOffset: vec4f;
uniform poof_positionScale: vec4f;
uniform poof_uvDecode: vec4f;
`;

const WGSL_TERRAIN = `
attribute aPosition: vec3f;
`;

const wgslLocal = (layout: MeshLayout): string => (layout === 'pms1'
  ? 'uniform.poof_positionOffset.xyz + input.aPosition.xyz * uniform.poof_positionScale.xyz'
  : 'input.aPosition');

const WGSL_CLIP = (layout: MeshLayout): string => `
  let world = mat4x4f(input.aModel0, input.aModel1, input.aModel2, input.aModel3) * vec4f(${wgslLocal(layout)}, 1.0);
  output.position = uniform.poof_projection * (uniform.poof_view * world);`;

function wgslColourVertex(layout: MeshLayout): string {
  const uv = layout === 'pms1' ? 'uniform.poof_uvDecode.xy + input.aUv * uniform.poof_uvDecode.zw' : 'input.aUv';
  const tint = layout === 'pms1' ? 'input.aTint' : 'vec4f(1.0)';
  return `${WGSL_HEAD}${layout === 'pms1' ? WGSL_PMS1 : WGSL_TERRAIN}
attribute aUv: vec2f;
${layout === 'pms1' ? 'attribute aTint: vec4f;' : ''}
uniform poof_uv: vec4f;
varying vUv: vec2f;
varying vTint: vec4f;
struct PoofVertexOut {
  @location(0) vUv: vec2f,
  @location(1) vTint: vec4f,
  @invariant @builtin(position) position: vec4f,
};
@vertex fn vertexMain(input: VertexInput) -> PoofVertexOut {
  var output: PoofVertexOut;${WGSL_CLIP(layout)}
  output.vUv = (${uv}) * uniform.poof_uv.xy + uniform.poof_uv.zw;
  output.vTint = ${tint};
  return output;
}
`;
}

const WGSL_COLOUR_FRAGMENT = `
varying vUv: vec2f;
varying vTint: vec4f;
var poof_t0: texture_2d<f32>;
var poof_t0Sampler: sampler;
var poof_t1: texture_2d<f32>;
var poof_t1Sampler: sampler;
var poof_t2: texture_2d<f32>;
var poof_t2Sampler: sampler;
var poof_t3: texture_2d<f32>;
var poof_t3Sampler: sampler;
var poof_t4: texture_2d<f32>;
var poof_t4Sampler: sampler;
uniform poof_factor: vec4f;
uniform poof_flags: f32;
uniform poof_role: f32;
fn toLinear(c: vec3f) -> vec3f {
  return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
}
fn toSrgb(l0: vec3f) -> vec3f {
  let l = clamp(l0, vec3f(0.0), vec3f(1.0));
  return select(1.055 * pow(l, vec3f(1.0 / 2.4)) - 0.055, l * 12.92, l <= vec3f(0.0031308));
}
fn sampleRole(r: i32, uv: vec2f) -> vec4f {
  if (r == 0) { return textureSample(poof_t0, poof_t0Sampler, uv); }
  if (r == 1) { return textureSample(poof_t1, poof_t1Sampler, uv); }
  if (r == 2) { return textureSample(poof_t2, poof_t2Sampler, uv); }
  if (r == 3) { return textureSample(poof_t3, poof_t3Sampler, uv); }
  return textureSample(poof_t4, poof_t4Sampler, uv);
}
fn shaded(uv: vec2f, vertexTint: vec4f) -> vec4f {
  let f = u32(uniform.poof_flags);
  let r = i32(uniform.poof_role);
  if (r < 0) {
    var base = vec3f(1.0);
    if ((f & 2u) != 0u) {
      let t = textureSample(poof_t0, poof_t0Sampler, uv).rgb;
      base = select(toLinear(t), t, (f & 64u) != 0u);
    }
    let tint = select(vec3f(1.0), vertexTint.rgb, (f & 1u) != 0u);
    return vec4f(toSrgb(base * toLinear(uniform.poof_factor.rgb) * tint), 1.0);
  }
  if ((f & (2u << u32(r))) == 0u) { return vec4f(1.0, 0.0, 1.0, 1.0); }
  let s = sampleRole(r, uv).rgb;
  return vec4f(select(s, toSrgb(s), (f & (64u << u32(r))) != 0u), 1.0);
}
@fragment fn fragmentMain(input: FragmentInput) -> FragmentOutput {
  var output: FragmentOutput;
  output.color = shaded(input.vUv, input.vTint);
  return output;
}
`;

function wgslIdVertex(layout: MeshLayout): string {
  return `${WGSL_HEAD}${layout === 'pms1' ? WGSL_PMS1 : WGSL_TERRAIN}
attribute aEntity: u32;
varying @interpolate(flat) vEntity: u32;
struct PoofVertexOut {
  @location(0) @interpolate(flat) vEntity: u32,
  @invariant @builtin(position) position: vec4f,
};
@vertex fn vertexMain(input: VertexInput) -> PoofVertexOut {
  var output: PoofVertexOut;${WGSL_CLIP(layout)}
  output.vEntity = input.aEntity;
  return output;
}
`;
}

const WGSL_ID_FRAGMENT = `
varying @interpolate(flat) vEntity: u32;
@fragment fn fragmentMain(input: FragmentInput) -> FragmentOutput {
  var output: FragmentOutput;
  output.color = vec4u(input.vEntity, bitcast<u32>(input.position.z), 0u, 0u);
  return output;
}
`;

export function glslOf(layout: MeshLayout, ids: boolean): ShaderSource {
  return ids ? { vertex: glslIdVertex(layout), fragment: GLSL_ID_FRAGMENT } : { vertex: glslColourVertex(layout), fragment: GLSL_COLOUR_FRAGMENT };
}

export function wgslOf(layout: MeshLayout, ids: boolean): ShaderSource {
  return ids ? { vertex: wgslIdVertex(layout), fragment: WGSL_ID_FRAGMENT } : { vertex: wgslColourVertex(layout), fragment: WGSL_COLOUR_FRAGMENT };
}
