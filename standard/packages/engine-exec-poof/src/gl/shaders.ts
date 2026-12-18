/** GLSL ES 3.00 source for the WebGL2 backend. Compiled once at init, never per frame. */

/** Attribute locations shared by the shader and the vertex-array setup. */
export const LOC = {
  position: 0,
  /** Four consecutive vec4 columns of the model matrix: 1, 2, 3, 4. */
  model: 1,
  color: 5,
  entity: 6,
} as const;

/**
 * clip = viewProj * model * position. The frame's projection maps depth to 0 (near) .. 1 (far), but WebGL clips
 * z to -w..w and maps it to window depth (z/w + 1) / 2. Rewriting z as 2z - w makes the window depth equal the
 * projection's own 0..1 depth and clips exactly at its near and far planes.
 */
export const VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec4 a_model0;
layout(location = 2) in vec4 a_model1;
layout(location = 3) in vec4 a_model2;
layout(location = 4) in vec4 a_model3;
layout(location = 5) in vec4 a_color;
layout(location = 6) in uint a_entity;
uniform mat4 u_viewProj;
flat out vec4 v_color;
flat out uint v_entity;
void main() {
  vec4 clip = u_viewProj * mat4(a_model0, a_model1, a_model2, a_model3) * vec4(a_position, 1.0);
  clip.z = 2.0 * clip.z - clip.w;
  gl_Position = clip;
  v_color = a_color;
  v_entity = a_entity;
}
`;

/**
 * Target 0: the colour as given (RGBA8 unorm, n/255 in and out, so exact). Target 1 (RG32UI): the entity id and
 * the window depth's float bits, both read back exactly.
 */
export const FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;
flat in vec4 v_color;
flat in uint v_entity;
layout(location = 0) out vec4 o_color;
layout(location = 1) out uvec4 o_idDepth;
void main() {
  o_color = v_color;
  o_idDepth = uvec4(v_entity, floatBitsToUint(gl_FragCoord.z), 0u, 0u);
}
`;

/** render's fragment shader: the colour only, to the canvas (no id target, no readable depth). */
export const PRESENT_FRAGMENT_SHADER = `#version 300 es
precision highp float;
flat in vec4 v_color;
layout(location = 0) out vec4 o_color;
void main() {
  o_color = v_color;
}
`;
