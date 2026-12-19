/**
 * WGSL source for the WebGPU backend: one module with a vertex entry per mesh layout and a fragment entry per pass,
 * turned into four pipelines at init, never per frame.
 *
 * Bind groups (explicit layouts, shared by every pipeline):
 *  - group 0, the frame: projection, view and the debug role (-1 for none);
 *  - group 1, the material: the sampler of its wrap, the five role textures (a 1 x 1 white texture where a role is
 *    empty) and its uv transform and flags (`FLAG` in `drawGroups.ts`);
 *  - group 2, a pms1 mesh's decode (position offset and scale, uv offset and scale); terrain needs none.
 *
 * Vertex stage (plan decision D6): `world = model * local` first, then `clip = projection * (view * world)`, in 32-bit
 * float, with the position `@invariant`. WebGPU clips z to 0..w and maps z/w straight to depth 0..1, which is already
 * the frame projection's convention, so no remap.
 *
 * Fragment: the shading rule of `shade()` (engine-render3d), written to an `rgba8unorm` target as encoded sRGB values:
 * encode(linear(base texel, white without one) * linear(factor) * tint). An sRGB texture is decoded by the sampler; a
 * linear one holding base colour is decoded here. With a debug role the output is that role's stored bytes (an sRGB
 * sample encoded back) or 255, 0, 255 where the material has no texture in it. Every branch depends on uniform-buffer
 * values only, so the samples sit in uniform control flow. `fs` (capture) also writes the entity id to an `r32uint`
 * target; `fs_present` (render) writes the colour only.
 */

/** Vertex attribute locations shared by the shader and the pipelines' vertex buffer layouts. */
export const LOC = {
  position: 0,
  /** Four consecutive vec4 columns of the model matrix: 1, 2, 3, 4. */
  model: 1,
  color: 5,
  entity: 6,
  uv: 7,
  tint: 8,
} as const;

/** Bytes of the frame uniform (two matrices and the role, padded to the struct's 16-byte alignment). */
export const FRAME_UNIFORM_BYTES = 144;
/** Bytes of a material's uniform: uv transform and flags, padded. */
export const MATERIAL_UNIFORM_BYTES = 32;
/** Bytes of a pms1 mesh's decode uniform. */
export const DECODE_UNIFORM_BYTES = 48;

export const WGSL = /* wgsl */ `
struct Frame { projection: mat4x4<f32>, view: mat4x4<f32>, role: i32 };
@group(0) @binding(0) var<uniform> frame: Frame;

struct Material { uvTransform: vec4<f32>, flags: u32 };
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
};

fn place(local: vec3<f32>, uv: vec2<f32>, tint: vec4<f32>, m0: vec4<f32>, m1: vec4<f32>, m2: vec4<f32>, m3: vec4<f32>, color: vec4<f32>, entity: u32) -> VsOut {
  var out: VsOut;
  let world = mat4x4<f32>(m0, m1, m2, m3) * vec4<f32>(local, 1.0);
  out.position = frame.projection * (frame.view * world);
  out.uv = uv * material.uvTransform.xy + material.uvTransform.zw;
  out.tint = tint;
  out.factor = color;
  out.entity = entity;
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
) -> VsOut {
  let local = decode.positionOffset.xyz + q.xyz * decode.positionScale.xyz;
  return place(local, decode.uv.xy + uvq * decode.uv.zw, tint, m0, m1, m2, m3, color, entity);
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
) -> VsOut {
  return place(position, uv, vec4<f32>(1.0), m0, m1, m2, m3, color, entity);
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
    return vec4<f32>(toSrgb(base * toLinear(v.factor.rgb) * tint), 1.0);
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
`;
