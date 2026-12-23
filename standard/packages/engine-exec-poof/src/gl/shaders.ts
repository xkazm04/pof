/**
 * GLSL ES 3.00 source for the WebGL2 backend's unlit drawing: one vertex shader per mesh layout and one fragment shader
 * per pass and coverage. The four opaque programs are linked at init, the masked ones the first time a frame draws a
 * masked material (`programs.ts`). The lit sources are in `litShaders.ts`.
 *
 * Vertex stage (plan decision D6): `world = model * local` first, then `clip = projection * (view * world)`, in 32-bit
 * float, with `invariant gl_Position`, so two meshes that share an edge in world space get identical clip positions.
 * The frame's projection maps depth to 0 (near) .. 1 (far), but WebGL clips z to -w..w and maps it to window depth
 * (z/w + 1) / 2; rewriting z as 2z - w makes the window depth equal the projection's own 0..1 depth and clips exactly
 * at its near and far planes.
 *
 * `pms1` reads its position and uv as normalised u16 and applies the mesh's decode (offset + q * scale) here, and its
 * vertex colour as normalised u8; `terrain` reads float position and uv and has no vertex colour (white).
 * `skin1` is `pms1` with the decoded position skinned before the row places it (`skin.ts`); its fragment shaders are
 * `pms1`'s.
 */
import { SKIN_GLSL } from './skin.ts';

/** Attribute locations shared by the shaders and the vertex-array setup. */
export const LOC = {
  position: 0,
  /** Four consecutive vec4 columns of the model matrix: 1, 2, 3, 4. */
  model: 1,
  /** The material's base colour, per instance. */
  color: 5,
  entity: 6,
  uv: 7,
  /** pms1's vertex colour. */
  tint: 8,
  /** The row's tint, per instance: three floats, already linear. */
  rowTint: 9,
  /** Per instance, normalised bytes: the row tint's alpha, then the row's sun and sky samples. */
  rowLight: 10,
} as const;

/** Sampler uniforms, one per texture role, bound to texture units 0..4. */
export const ROLE_SAMPLERS = ['u_t0', 'u_t1', 'u_t2', 'u_t3', 'u_t4'] as const;

const VERTEX_HEAD = `#version 300 es
invariant gl_Position;
layout(location = 1) in vec4 a_model0;
layout(location = 2) in vec4 a_model1;
layout(location = 3) in vec4 a_model2;
layout(location = 4) in vec4 a_model3;
layout(location = 5) in vec4 a_color;
layout(location = 6) in uint a_entity;
layout(location = 9) in vec3 a_rowTint;
layout(location = 10) in vec4 a_rowLight;
uniform mat4 u_view;
uniform mat4 u_projection;
uniform vec4 u_uvTransform;
out vec2 v_uv;
out vec4 v_tint;
flat out vec4 v_factor;
flat out uint v_entity;
flat out vec3 v_rowTint;
flat out float v_rowAlpha;
void place(vec3 local, vec2 uv, vec4 tint) {
  vec4 world = mat4(a_model0, a_model1, a_model2, a_model3) * vec4(local, 1.0);
  vec4 clip = u_projection * (u_view * world);
  clip.z = 2.0 * clip.z - clip.w;
  gl_Position = clip;
  v_uv = uv * u_uvTransform.xy + u_uvTransform.zw;
  v_tint = tint;
  v_factor = a_color;
  v_entity = a_entity;
  v_rowTint = a_rowTint;
  v_rowAlpha = a_rowLight.x;
}
`;

export const PMS1_VERTEX_SHADER = `${VERTEX_HEAD}
layout(location = 0) in vec4 a_position;
layout(location = 7) in vec2 a_uv;
layout(location = 8) in vec4 a_tint;
uniform vec3 u_positionOffset;
uniform vec3 u_positionScale;
uniform vec4 u_uvDecode;
void main() {
  place(u_positionOffset + a_position.xyz * u_positionScale, u_uvDecode.xy + a_uv * u_uvDecode.zw, a_tint);
}
`;

/**
 * `skin1`: `pms1`'s vertex stage with the decoded position skinned in the row's object space (`SKIN_GLSL` of `skin.ts`)
 * before the row's transform places it. Under the identity palette the skinned position is the decoded one exactly.
 */
export const SKIN1_VERTEX_SHADER = `${VERTEX_HEAD}
layout(location = 0) in vec4 a_position;
layout(location = 7) in vec2 a_uv;
layout(location = 8) in vec4 a_tint;
uniform vec3 u_positionOffset;
uniform vec3 u_positionScale;
uniform vec4 u_uvDecode;
${SKIN_GLSL}void main() {
  fetchJoints();
  place(skinPoint(u_positionOffset + a_position.xyz * u_positionScale), u_uvDecode.xy + a_uv * u_uvDecode.zw, a_tint);
}
`;

export const TERRAIN_VERTEX_SHADER = `${VERTEX_HEAD}
layout(location = 0) in vec3 a_position;
layout(location = 7) in vec2 a_uv;
void main() {
  place(a_position, a_uv, vec4(1.0));
}
`;

/**
 * The unlit rule (`unlitFragment` of engine-render3d): encode(linear(base texel, white without one) * linear(factor) *
 * vertex colour * the row's tint), written to an 8-bit target as encoded sRGB values. It is version 2's `shade()` times
 * the row's tint, which arrives decoded and is exactly 1 for a white tint, so such a row draws the bytes it drew before
 * rows had tints. An sRGB texture is decoded by the sampler; a linear one holding base colour is decoded here. With
 * `u_role` (the frame's stored-role debug output, -1 for none) the output is that role's stored bytes (an sRGB sample
 * encoded back), or 255, 0, 255 where the material has no texture in the role. Every branch below depends on uniforms
 * only, so the samples sit in uniform control flow. `u_flags`: see `FLAG`. The samplers are `highp`: WebGL2's default
 * for them is `lowp`, which may hand an sRGB texel over as a linear value in steps of 1/256.
 */
const FRAGMENT_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 v_uv;
in vec4 v_tint;
flat in vec4 v_factor;
flat in uint v_entity;
flat in vec3 v_rowTint;
flat in float v_rowAlpha;
uniform sampler2D u_t0;
uniform sampler2D u_t1;
uniform sampler2D u_t2;
uniform sampler2D u_t3;
uniform sampler2D u_t4;
uniform int u_role;
uniform uint u_flags;
uniform float u_alphaCutoff;
vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
vec3 toSrgb(vec3 l) {
  l = clamp(l, 0.0, 1.0);
  return mix(l * 12.92, 1.055 * pow(l, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), l));
}
vec4 sampleRole(int r) {
  if (r == 0) return texture(u_t0, v_uv);
  if (r == 1) return texture(u_t1, v_uv);
  if (r == 2) return texture(u_t2, v_uv);
  if (r == 3) return texture(u_t3, v_uv);
  return texture(u_t4, v_uv);
}
vec4 shaded() {
  if (u_role < 0) {
    vec3 base = vec3(1.0);
    if ((u_flags & 2u) != 0u) {
      vec3 t = texture(u_t0, v_uv).rgb;
      base = (u_flags & 64u) != 0u ? t : toLinear(t);
    }
    vec3 tint = (u_flags & 1u) != 0u ? v_tint.rgb : vec3(1.0);
    vec3 colour = base * toLinear(v_factor.rgb) * tint;
    return vec4(toSrgb(colour * v_rowTint), 1.0);
  }
  if ((u_flags & (2u << uint(u_role))) == 0u) return vec4(1.0, 0.0, 1.0, 1.0);
  vec3 s = sampleRole(u_role).rgb;
  return vec4((u_flags & (64u << uint(u_role))) != 0u ? toSrgb(s) : s, 1.0);
}
`;

/**
 * Coverage of a masked material (`covered` of engine-render3d): the fragment is cut when its alpha, the base-colour
 * texel's times the factor's times the row tint's (no texture counts as 1), is below the material's cutoff. It is cut
 * from the colour, the entity id and the depth alike, whatever the frame's output is. The cut comes after every
 * texture sample, so no sample's derivatives depend on a fragment that was cut.
 */
const MASKED_MAIN = `  vec4 colour = shaded();
  float alpha = ((u_flags & 2u) != 0u ? texture(u_t0, v_uv).a : 1.0) * v_factor.a * v_rowAlpha;
  if (alpha < u_alphaCutoff) discard;
  o_color = colour;
`;

/**
 * The unlit fragment shader of a pass. `capture`: target 0 the colour (RGBA8), target 1 (RG32UI) the entity id and the
 * window depth's float bits, both read back exactly. `present`: the colour only, to the canvas (no id target, no
 * readable depth). `masked` adds the coverage cut; an opaque material's shader has none of it.
 */
export function unlitFragmentShader(pass: 'capture' | 'present', masked: boolean): string {
  return `${FRAGMENT_HEAD}
layout(location = 0) out vec4 o_color;
${pass === 'capture' ? 'layout(location = 1) out uvec4 o_idDepth;\n' : ''}void main() {
${masked ? MASKED_MAIN : '  o_color = shaded();\n'}${pass === 'capture' ? '  o_idDepth = uvec4(v_entity, floatBitsToUint(gl_FragCoord.z), 0u, 0u);\n' : ''}}
`;
}
