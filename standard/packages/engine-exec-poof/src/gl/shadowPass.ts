/**
 * The WebGL2 backend's shadow pass (boundary version 3, the shadow map of `executor.ts`): its shaders, its target and
 * the pass itself. A frame with a shadow block draws the map first, in `render` and in `capture` alike.
 *
 * The map. One square depth texture of `mapSize` texels a side (`DEPTH_COMPONENT32F`, which WebGL2 renders to and
 * reads with `texelFetch` without an extension), cleared to depth 1 and drawn under the block's `viewProjection` (the
 * frame block's `shadowMatrix`), with the depth remap of WebGL (z as 2z - w, so the window depth is the projection's
 * own 0..1 depth, as in the colour pass). It is created by the first frame that carries a shadow block, kept for the
 * executor's life and made again only when a frame asks for another size; `destroy` and a lost context release it.
 * Its bytes are `ResourceBytes.shadowMapGpu`.
 *
 * The pass draws exactly the frame's caster list as `planDraw` plans it (`ShadowPlan`): each caster at its listed LOD
 * and through its listed part (`ROW_PART` already resolved to the row's own). No face is culled: a triangle casts
 * whichever way it faces the light. An opaque caster runs no fragment work. A masked caster cuts a fragment whose alpha
 * (the base-colour texel's times the factor's times the row tint's) is below its cutoff, as in the colour pass.
 */
import type { MeshLayout } from '@pof-std/engine-render3d';
import { FRAME_BLOCK } from '../lit/frameBlock.ts';
import { FRAME_BLOCK_NAME } from './litShaders.ts';
import { SKIN_GLSL } from './skin.ts';

/** Bytes per texel of the map: `DEPTH_COMPONENT32F`. */
export const SHADOW_TEXEL_BYTES = 4;
/** The texture unit the lit programs read the map from (units 0..4 are the material's roles). */
export const SHADOW_UNIT = 5;

const FRAME_GLSL = `layout(std140) uniform ${FRAME_BLOCK_NAME} {
${FRAME_BLOCK.map(([name, type]) => `  ${type} ${name};`).join('\n')}
} frame;
`;

/**
 * The shadow pass's vertex shader of a layout: `world = model * local`, then `clip = shadowMatrix * world` (the block's
 * projection, affine), depth remapped as everywhere in this backend. The uv and the alpha's two per-instance factors go
 * on for a masked caster's cut. `skin1` is `pms1`'s with the decoded position skinned first (`SKIN_GLSL` of `skin.ts`),
 * so a posed caster casts the posed shape.
 */
export function shadowVertexGlsl(layout: MeshLayout): string {
  const skin = layout === 'skin1';
  const pms1 = layout === 'pms1' || skin;
  return `#version 300 es
${FRAME_GLSL}
layout(location = 1) in vec4 a_model0;
layout(location = 2) in vec4 a_model1;
layout(location = 3) in vec4 a_model2;
layout(location = 4) in vec4 a_model3;
layout(location = 5) in vec4 a_color;
layout(location = 10) in vec4 a_rowLight;
uniform vec4 u_uvTransform;
out vec2 v_uv;
flat out float v_alpha;
void place(vec3 local, vec2 uv) {
  vec4 world = mat4(a_model0, a_model1, a_model2, a_model3) * vec4(local, 1.0);
  vec4 clip = frame.shadowMatrix * world;
  clip.z = 2.0 * clip.z - clip.w;
  gl_Position = clip;
  v_uv = uv * u_uvTransform.xy + u_uvTransform.zw;
  v_alpha = a_color.a * a_rowLight.x;
}
${pms1 ? `layout(location = 0) in vec4 a_position;
layout(location = 7) in vec2 a_uv;
uniform vec3 u_positionOffset;
uniform vec3 u_positionScale;
uniform vec4 u_uvDecode;
${skin ? SKIN_GLSL : ''}void main() {
${skin ? `  fetchJoints();
  place(skinPoint(u_positionOffset + a_position.xyz * u_positionScale), u_uvDecode.xy + a_uv * u_uvDecode.zw);` : '  place(u_positionOffset + a_position.xyz * u_positionScale, u_uvDecode.xy + a_uv * u_uvDecode.zw);'}
}` : `layout(location = 0) in vec3 a_position;
layout(location = 7) in vec2 a_uv;
void main() {
  place(a_position, a_uv);
}`}
`;
}

/**
 * The shadow pass's fragment shader. Opaque: nothing (the depth is the rasteriser's). Masked: `covered` of
 * `litRules.ts`, the alpha `texel.a x factor.a x tint.a` (no texture counts as 1) at least the cutoff, else the
 * fragment is cut, so it leaves no depth.
 */
export function shadowFragmentGlsl(masked: boolean): string {
  if (!masked) return '#version 300 es\nprecision highp float;\nvoid main() {}\n';
  return `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 v_uv;
flat in float v_alpha;
uniform sampler2D u_t0;
uniform uint u_flags;
uniform float u_alphaCutoff;
void main() {
  float texel = texture(u_t0, v_uv).a;
  float alpha = ((u_flags & 2u) != 0u ? texel : 1.0) * v_alpha;
  if (alpha < u_alphaCutoff) discard;
}
`;
}

/** The map: its depth texture and the framebuffer that draws into it. */
export interface GlShadowMap { texture: WebGLTexture; fbo: WebGLFramebuffer; size: number }

/**
 * Makes the map of `size` texels a side: a `DEPTH_COMPONENT32F` texture of one level, read texel by texel (nearest, no
 * comparison mode), and a framebuffer with it as its only attachment (no colour buffer: draw and read buffers none).
 * Throws, deleting what it made, when the framebuffer is not complete.
 */
export function createShadowMap(g: WebGL2RenderingContext, size: number): GlShadowMap {
  const texture = g.createTexture();
  if (!texture) throw new Error('createTexture returned null');
  const fbo = g.createFramebuffer();
  if (!fbo) {
    g.deleteTexture(texture);
    throw new Error('createFramebuffer returned null');
  }
  g.bindTexture(g.TEXTURE_2D, texture);
  g.texStorage2D(g.TEXTURE_2D, 1, g.DEPTH_COMPONENT32F, size, size);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_COMPARE_MODE, g.NONE);
  g.bindTexture(g.TEXTURE_2D, null);
  g.bindFramebuffer(g.FRAMEBUFFER, fbo);
  g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, texture, 0);
  g.drawBuffers([g.NONE]);
  g.readBuffer(g.NONE);
  const status = g.checkFramebufferStatus(g.FRAMEBUFFER);
  g.bindFramebuffer(g.FRAMEBUFFER, null);
  if (status !== g.FRAMEBUFFER_COMPLETE) {
    deleteShadowMap(g, { texture, fbo, size });
    throw new Error(`shadow map framebuffer DEPTH_COMPONENT32F is incomplete at ${size}x${size}: 0x${status.toString(16)}`);
  }
  return { texture, fbo, size };
}

export function deleteShadowMap(g: WebGL2RenderingContext, m: GlShadowMap): void {
  g.deleteFramebuffer(m.fbo);
  g.deleteTexture(m.texture);
}
