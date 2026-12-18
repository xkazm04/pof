/**
 * The two ShaderMaterial programs, in GLSL (WebGL2) and WGSL (WebGPU), so PlayCanvas never needs its runtime
 * GLSL-to-WGSL transpiler. Both take the frame's camera as one uniform, `poof_viewProj` = projection * view,
 * computed from the frame request's own matrices: PlayCanvas's camera matrices are not used, so nothing about the
 * camera is approximated by PlayCanvas camera parameters.
 *
 * Per instance (hardware instancing, one instance vertex buffer per draw group): the model matrix as four vec4
 * columns (ATTR11..ATTR14) and the entity id as a u32 (ATTR15).
 *
 * The frame's projection maps depth to 0 (near) .. 1 (far). WebGPU clips z to 0..w, so WGSL uses it as is. WebGL
 * clips z to -w..w and maps it to window depth (z/w + 1) / 2, so GLSL rewrites z as 2z - w, which makes the window
 * depth equal the projection's 0..1 depth on both APIs.
 *
 * Colour pass: writes the material colour as given (`poof_color`, n/255 into an RGBA8 unorm target, so exact). No
 * lighting, fog, gamma or tone-mapping chunk is included, so none can reach the output.
 * Id pass: writes (entity id, the window depth's f32 bits, 0, 0) into an RGBA32U target, both read back exactly.
 */
import { SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR13, SEMANTIC_ATTR14, SEMANTIC_ATTR15, SEMANTIC_POSITION } from 'playcanvas';

export const COLOR_ATTRIBUTES: Record<string, string> = {
  aPosition: SEMANTIC_POSITION,
  aModel0: SEMANTIC_ATTR11,
  aModel1: SEMANTIC_ATTR12,
  aModel2: SEMANTIC_ATTR13,
  aModel3: SEMANTIC_ATTR14,
};

export const ID_ATTRIBUTES: Record<string, string> = { ...COLOR_ATTRIBUTES, aEntity: SEMANTIC_ATTR15 };

const GLSL_VERTEX_HEAD = `
attribute vec3 aPosition;
attribute vec4 aModel0;
attribute vec4 aModel1;
attribute vec4 aModel2;
attribute vec4 aModel3;
uniform mat4 poof_viewProj;
vec4 poofClip() {
  vec4 clip = poof_viewProj * mat4(aModel0, aModel1, aModel2, aModel3) * vec4(aPosition, 1.0);
  clip.z = 2.0 * clip.z - clip.w;
  return clip;
}
`;

export const COLOR_GLSL = {
  vertex: `${GLSL_VERTEX_HEAD}
void main(void) {
  gl_Position = poofClip();
}
`,
  fragment: `
uniform vec4 poof_color;
void main(void) {
  gl_FragColor = poof_color;
}
`,
};

export const ID_GLSL = {
  vertex: `${GLSL_VERTEX_HEAD}
attribute uint aEntity;
flat varying uint vEntity;
void main(void) {
  gl_Position = poofClip();
  vEntity = aEntity;
}
`,
  fragment: `
flat varying uint vEntity;
void main(void) {
  gl_FragColor = uvec4(vEntity, floatBitsToUint(gl_FragCoord.z), 0u, 0u);
}
`,
};

const WGSL_VERTEX_HEAD = `
attribute aPosition: vec3f;
attribute aModel0: vec4f;
attribute aModel1: vec4f;
attribute aModel2: vec4f;
attribute aModel3: vec4f;
uniform poof_viewProj: mat4x4f;
`;

const WGSL_CLIP = 'uniform.poof_viewProj * mat4x4f(input.aModel0, input.aModel1, input.aModel2, input.aModel3) * vec4f(input.aPosition, 1.0)';

export const COLOR_WGSL = {
  vertex: `${WGSL_VERTEX_HEAD}
@vertex fn vertexMain(input: VertexInput) -> VertexOutput {
  var output: VertexOutput;
  output.position = ${WGSL_CLIP};
  return output;
}
`,
  fragment: `
uniform poof_color: vec4f;
@fragment fn fragmentMain(input: FragmentInput) -> FragmentOutput {
  var output: FragmentOutput;
  output.color = uniform.poof_color;
  return output;
}
`,
};

export const ID_WGSL = {
  vertex: `${WGSL_VERTEX_HEAD}
attribute aEntity: u32;
varying @interpolate(flat) vEntity: u32;
@vertex fn vertexMain(input: VertexInput) -> VertexOutput {
  var output: VertexOutput;
  output.position = ${WGSL_CLIP};
  output.vEntity = input.aEntity;
  return output;
}
`,
  fragment: `
varying @interpolate(flat) vEntity: u32;
@fragment fn fragmentMain(input: FragmentInput) -> FragmentOutput {
  var output: FragmentOutput;
  output.color = vec4u(input.vEntity, bitcast<u32>(input.position.z), 0u, 0u);
  return output;
}
`,
};
