/**
 * The WebGPU backend's shadow pass (boundary version 3, the shadow map of `executor.ts`): its module, its map and its
 * pipelines' shape. The twin of `gl/shadowPass.ts`. A frame with a shadow block draws the map first, in its own render
 * pass in the same command encoder, in `render` and in `capture` alike.
 *
 * The map. One square `depth32float` texture of `mapSize` texels a side, cleared to depth 1 and drawn under the block's
 * `viewProjection` (the frame uniform's `shadowMatrix`); WebGPU's depth is the projection's own 0..1, so no remap. It is
 * created by the first frame that carries a shadow block, kept for the executor's life and made again only when a frame
 * asks for another size; `destroy` and a loss release it. Its bytes are `ResourceBytes.shadowMapGpu`. The lit modules
 * read it texel by texel (`textureLoad`) through the lit frame bind group; until a frame has drawn a map that group holds
 * a 1 x 1 placeholder, which no frame without a shadow block reads.
 *
 * The pass draws exactly the frame's caster list as `planDraw` plans it, each caster at its listed LOD and part. No face
 * is culled. An opaque caster's pipeline has no fragment stage; a masked caster's cuts a fragment whose alpha (the
 * base-colour texel's times the factor's times the row tint's) is below its cutoff, as in the colour pass. The pass binds
 * the frame uniform through a group of its own that holds no texture, so the map it draws into is never bound for reading
 * in the same pass.
 */
import type { MeshLayout } from '@pof-std/engine-render3d';
import { FRAME_BLOCK } from '../lit/frameBlock.ts';
import { SKIN_INPUTS_WGSL, SKIN_WGSL } from './skin.ts';
import { TEXTURE_USAGE } from './targets.ts';

export const SHADOW_FORMAT: GPUTextureFormat = 'depth32float';
/** Bytes per texel of the map. */
export const SHADOW_TEXEL_BYTES = 4;

const FRAME_WGSL = `struct Frame {
${FRAME_BLOCK.map(([name, type]) => `  ${name}: ${type === 'mat4' ? 'mat4x4<f32>' : 'vec4<f32>'},`).join('\n')}
};
@group(0) @binding(0) var<uniform> frame: Frame;
`;

/**
 * The shadow module of a layout and coverage: `vs`, `world = model * local` then `clip = shadowMatrix * world` (affine),
 * and for a masked caster `fs`, `covered` of `litRules.ts`. Group 0 is the frame uniform; group 1 the material (a masked
 * caster's; an opaque one's pipeline has an empty group there); group 2 a `pms1` mesh's decode. `skin1` is `pms1`'s
 * with the decoded position skinned first (`SKIN_WGSL` of `skin.ts`, the palette at group 3), so a posed caster casts
 * the posed shape.
 */
export function shadowModuleWgsl(layout: MeshLayout, masked: boolean): string {
  const skin = layout === 'skin1';
  const pms1 = layout === 'pms1' || skin;
  const material = `struct Material { uvTransform: vec4<f32>, flags: u32, alphaCutoff: f32 };
@group(1) @binding(0) var samp: sampler;
@group(1) @binding(1) var t0: texture_2d<f32>;
@group(1) @binding(6) var<uniform> material: Material;
`;
  return `${FRAME_WGSL}${masked ? material : ''}${pms1 ? 'struct Decode { positionOffset: vec4<f32>, positionScale: vec4<f32>, uv: vec4<f32> };\n@group(2) @binding(0) var<uniform> decode: Decode;\n' : ''}${skin ? SKIN_WGSL : ''}
struct ShadowOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) @interpolate(flat) alpha: f32,
};

fn place(local: vec3<f32>, uv: vec2<f32>, m0: vec4<f32>, m1: vec4<f32>, m2: vec4<f32>, m3: vec4<f32>, factor: vec4<f32>, rowLight: vec4<f32>) -> ShadowOut {
  var out: ShadowOut;
  let world = mat4x4<f32>(m0, m1, m2, m3) * vec4<f32>(local, 1.0);
  out.position = frame.shadowMatrix * world;
  out.uv = ${masked ? 'uv * material.uvTransform.xy + material.uvTransform.zw' : 'uv'};
  out.alpha = factor.a * rowLight.x;
  return out;
}

@vertex
fn vs(
  @location(0) position: ${pms1 ? 'vec4<f32>' : 'vec3<f32>'},
  @location(1) m0: vec4<f32>,
  @location(2) m1: vec4<f32>,
  @location(3) m2: vec4<f32>,
  @location(4) m3: vec4<f32>,
  @location(5) factor: vec4<f32>,
  @location(7) uv: vec2<f32>,
  @location(10) rowLight: vec4<f32>,
${skin ? SKIN_INPUTS_WGSL : ''}) -> ShadowOut {
  ${skin
    ? 'return place(skinPoint(skinOf(paletteBase, joints, weights), decode.positionOffset.xyz + position.xyz * decode.positionScale.xyz), decode.uv.xy + uv * decode.uv.zw, m0, m1, m2, m3, factor, rowLight);'
    : pms1
    ? 'return place(decode.positionOffset.xyz + position.xyz * decode.positionScale.xyz, decode.uv.xy + uv * decode.uv.zw, m0, m1, m2, m3, factor, rowLight);'
    : 'return place(position, uv, m0, m1, m2, m3, factor, rowLight);'}
}
${masked ? `
// litRules.ts covered: the alpha texel.a x factor.a x tint.a (no texture counts as 1) at least the cutoff, else cut.
@fragment
fn fs(v: ShadowOut) {
  let texel = textureSample(t0, samp, v.uv).a;
  let alpha = select(1.0, texel, (material.flags & 2u) != 0u) * v.alpha;
  if (alpha < material.alphaCutoff) { discard; }
}
` : ''}`;
}

/** The shadow map of `size` texels a side: drawn into as the pass's depth attachment, read by the lit modules. */
export function createShadowMapTexture(device: GPUDevice, size: number): GPUTexture {
  return device.createTexture({
    label: 'poof shadow map', size: [size, size], format: SHADOW_FORMAT, sampleCount: 1, mipLevelCount: 1,
    usage: TEXTURE_USAGE.RENDER_ATTACHMENT | TEXTURE_USAGE.TEXTURE_BINDING,
  });
}
