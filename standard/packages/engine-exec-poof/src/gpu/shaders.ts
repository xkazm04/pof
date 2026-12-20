/**
 * WGSL source for the WebGPU backend's unlit drawing: one module with a vertex entry per mesh layout and a fragment
 * entry per pass and coverage. The four opaque pipelines are built at init, the masked ones the first time a frame draws
 * a masked material (`pipelines.ts`). The lit sources are in `litShaders.ts`.
 *
 * Bind groups (explicit layouts, shared by every pipeline):
 *  - group 0, the frame: projection, view and the debug role (-1 for none);
 *  - group 1, the material: the sampler of its wrap, the five role textures (a 1 x 1 white texture where a role is
 *    empty) and its uv transform, flags (`FLAG` in `drawGroups.ts`) and alpha cutoff;
 *  - group 2, a pms1 or skin1 mesh's decode (position offset and scale, uv offset and scale); terrain needs none;
 *  - group 3, a skin1 pipeline's palettes, in the module of its own (`SKIN1_WGSL` below).
 *
 * Vertex stage (plan decision D6): `world = model * local` first, then `clip = projection * (view * world)`, in 32-bit
 * float, with the position `@invariant`. WebGPU clips z to 0..w and maps z/w straight to depth 0..1, which is already
 * the frame projection's convention, so no remap.
 *
 * Fragment: the unlit rule (`unlitFragment` of engine-render3d), written to an `rgba8unorm` target as encoded sRGB
 * values: encode(linear(base texel, white without one) * linear(factor) * vertex colour * the row's tint). It is version
 * 2's `shade()` times the row's tint, which arrives decoded and is exactly 1 for a white tint, so such a row draws the
 * bytes it drew before rows had tints. An sRGB texture is decoded by the sampler; a linear one holding base colour is
 * decoded here. With a debug role the output is that role's stored bytes (an sRGB
 * sample encoded back) or 255, 0, 255 where the material has no texture in it. Every branch depends on uniform-buffer
 * values only, so the samples sit in uniform control flow. `fs` (capture) also writes the entity id to an `r32uint`
 * target; `fs_present` (render) writes the colour only. `fs_masked` and `fs_present_masked` add the coverage cut of a
 * masked material (`covered` of engine-render3d): a fragment whose alpha, the base-colour texel's times the factor's
 * times the row tint's (no texture counts as 1), is below the material's cutoff is cut from the colour, the entity id
 * and the depth alike. The cut comes after every texture sample.
 */
import { SKIN_INPUTS_WGSL, SKIN_WGSL } from './skin.ts';

/** Vertex attribute locations shared by the shader and the pipelines' vertex buffer layouts. */
export const LOC = {
  position: 0,
  /** Four consecutive vec4 columns of the model matrix: 1, 2, 3, 4. */
  model: 1,
  color: 5,
  entity: 6,
  uv: 7,
  tint: 8,
  /** The row's tint, per instance: three floats, already linear. */
  rowTint: 9,
  /** Per instance, normalised bytes: the row tint's alpha, then the row's sun and sky samples. */
  rowLight: 10,
} as const;

/** Bytes of the frame uniform (two matrices and the role, padded to the struct's 16-byte alignment). */
export const FRAME_UNIFORM_BYTES = 144;
/** Bytes of a material's uniform: uv transform, flags and alpha cutoff, padded. */
export const MATERIAL_UNIFORM_BYTES = 32;
/** Bytes of a pms1 mesh's decode uniform. */
export const DECODE_UNIFORM_BYTES = 48;

export const WGSL = /* wgsl */ `
struct Frame { projection: mat4x4<f32>, view: mat4x4<f32>, role: i32 };
@group(0) @binding(0) var<uniform> frame: Frame;

struct Material { uvTransform: vec4<f32>, flags: u32, alphaCutoff: f32 };
@group(1) @binding(0) var samp: sampler;
@group(1) @binding(1) var t0: texture_2d<f32>;
@group(1) @binding(2) var t1: texture_2d<f32>;
@group(1) @binding(3) var t2: texture_2d<f32>;
@group(1) @binding(4) var t3: texture_2d<f32>;
@group(1) @binding(5) var t4: texture_2d<f32>;
@group(1) @binding(6) var<uniform> material: Material;

struct Decode { positionOffset: vec4<f32>, positionScale: vec4<f32>, uv: vec4<f32> };
@group(2) @binding(0) var<uniform> decode: Decode;

struct VsOut {
  @builtin(position) @invariant position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) tint: vec4<f32>,
  @location(2) @interpolate(flat) factor: vec4<f32>,
  @location(3) @interpolate(flat) entity: u32,
  @location(4) @interpolate(flat) rowTint: vec3<f32>,
  @location(5) @interpolate(flat) rowAlpha: f32,
};

fn place(local: vec3<f32>, uv: vec2<f32>, tint: vec4<f32>, m0: vec4<f32>, m1: vec4<f32>, m2: vec4<f32>, m3: vec4<f32>, color: vec4<f32>, entity: u32, rowTint: vec3<f32>, rowLight: vec4<f32>) -> VsOut {
  var out: VsOut;
  let world = mat4x4<f32>(m0, m1, m2, m3) * vec4<f32>(local, 1.0);
  out.position = frame.projection * (frame.view * world);
  out.uv = uv * material.uvTransform.xy + material.uvTransform.zw;
  out.tint = tint;
  out.factor = color;
  out.entity = entity;
  out.rowTint = rowTint;
  out.rowAlpha = rowLight.x;
  return out;
}

@vertex
fn vs_pms1(
  @location(0) q: vec4<f32>,
  @location(1) m0: vec4<f32>,
  @location(2) m1: vec4<f32>,
  @location(3) m2: vec4<f32>,
  @location(4) m3: vec4<f32>,
  @location(5) color: vec4<f32>,
  @location(6) entity: u32,
  @location(7) uvq: vec2<f32>,
  @location(8) tint: vec4<f32>,
  @location(9) rowTint: vec3<f32>,
  @location(10) rowLight: vec4<f32>,
) -> VsOut {
  let local = decode.positionOffset.xyz + q.xyz * decode.positionScale.xyz;
  return place(local, decode.uv.xy + uvq * decode.uv.zw, tint, m0, m1, m2, m3, color, entity, rowTint, rowLight);
}

@vertex
fn vs_terrain(
  @location(0) position: vec3<f32>,
  @location(1) m0: vec4<f32>,
  @location(2) m1: vec4<f32>,
  @location(3) m2: vec4<f32>,
  @location(4) m3: vec4<f32>,
  @location(5) color: vec4<f32>,
  @location(6) entity: u32,
  @location(7) uv: vec2<f32>,
  @location(9) rowTint: vec3<f32>,
  @location(10) rowLight: vec4<f32>,
) -> VsOut {
  return place(position, uv, vec4<f32>(1.0), m0, m1, m2, m3, color, entity, rowTint, rowLight);
}

fn toLinear(c: vec3<f32>) -> vec3<f32> {
  return select(pow((c + 0.055) / 1.055, vec3<f32>(2.4)), c / 12.92, c <= vec3<f32>(0.04045));
}

fn toSrgb(l0: vec3<f32>) -> vec3<f32> {
  let l = clamp(l0, vec3<f32>(0.0), vec3<f32>(1.0));
  return select(1.055 * pow(l, vec3<f32>(1.0 / 2.4)) - 0.055, l * 12.92, l <= vec3<f32>(0.0031308));
}

fn sampleRole(r: i32, uv: vec2<f32>) -> vec4<f32> {
  if (r == 0) { return textureSample(t0, samp, uv); }
  if (r == 1) { return textureSample(t1, samp, uv); }
  if (r == 2) { return textureSample(t2, samp, uv); }
  if (r == 3) { return textureSample(t3, samp, uv); }
  return textureSample(t4, samp, uv);
}

fn shaded(v: VsOut) -> vec4<f32> {
  let f = material.flags;
  let r = frame.role;
  if (r < 0) {
    var base = vec3<f32>(1.0);
    if ((f & 2u) != 0u) {
      let t = textureSample(t0, samp, v.uv).rgb;
      base = select(toLinear(t), t, (f & 64u) != 0u);
    }
    let tint = select(vec3<f32>(1.0), v.tint.rgb, (f & 1u) != 0u);
    let colour = base * toLinear(v.factor.rgb) * tint;
    return vec4<f32>(toSrgb(colour * v.rowTint), 1.0);
  }
  if ((f & (2u << u32(r))) == 0u) { return vec4<f32>(1.0, 0.0, 1.0, 1.0); }
  let s = sampleRole(r, v.uv).rgb;
  return vec4<f32>(select(s, toSrgb(s), (f & (64u << u32(r))) != 0u), 1.0);
}

struct FsOut {
  @location(0) color: vec4<f32>,
  @location(1) entity: u32,
};

@fragment
fn fs(v: VsOut) -> FsOut {
  var out: FsOut;
  out.color = shaded(v);
  out.entity = v.entity;
  return out;
}

@fragment
fn fs_present(v: VsOut) -> @location(0) vec4<f32> {
  return shaded(v);
}

/** Whether a masked material covers the fragment: its alpha at least the cutoff. Sampled unconditionally, so in uniform control flow. */
fn covered(v: VsOut) -> bool {
  let texel = textureSample(t0, samp, v.uv).a;
  let alpha = select(1.0, texel, (material.flags & 2u) != 0u) * v.factor.a * v.rowAlpha;
  return alpha >= material.alphaCutoff;
}

@fragment
fn fs_masked(v: VsOut) -> FsOut {
  var out: FsOut;
  out.color = shaded(v);
  if (!covered(v)) { discard; }
  out.entity = v.entity;
  return out;
}

@fragment
fn fs_present_masked(v: VsOut) -> @location(0) vec4<f32> {
  let colour = shaded(v);
  if (!covered(v)) { discard; }
  return colour;
}
`;

/**
 * The unlit module of `skin1`: `WGSL` as it is, then the skinning (`SKIN_WGSL` of `skin.ts`, the palette at group 3) and
 * a vertex entry `vs_skin1`, `vs_pms1`'s with the decoded position skinned in the row's object space before the row
 * places it. The fragment entries are `WGSL`'s own. A module of its own, so the module every unskinned pipeline is built
 * from is unchanged.
 */
export const SKIN1_WGSL = /* wgsl */ `${WGSL}
${SKIN_WGSL}
@vertex
fn vs_skin1(
  @location(0) q: vec4<f32>,
  @location(1) m0: vec4<f32>,
  @location(2) m1: vec4<f32>,
  @location(3) m2: vec4<f32>,
  @location(4) m3: vec4<f32>,
  @location(5) color: vec4<f32>,
  @location(6) entity: u32,
  @location(7) uvq: vec2<f32>,
  @location(8) tint: vec4<f32>,
  @location(9) rowTint: vec3<f32>,
  @location(10) rowLight: vec4<f32>,
${SKIN_INPUTS_WGSL}) -> VsOut {
  let local = skinPoint(skinOf(paletteBase, joints, weights), decode.positionOffset.xyz + q.xyz * decode.positionScale.xyz);
  return place(local, decode.uv.xy + uvq * decode.uv.zw, tint, m0, m1, m2, m3, color, entity, rowTint, rowLight);
}
`;
