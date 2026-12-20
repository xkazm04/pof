/**
 * The WebGPU backend's skinning (Skinning in the executor contract), the twin of `gl/skin.ts`: the WGSL every skinned
 * vertex entry shares, and the vertex buffers a skinned pipeline reads.
 *
 * The palettes (ruling R4). One read-only storage buffer at group 3, `array<vec4<f32>>`, three vectors a joint: the 12
 * floats of a palette entry as PPP1 packs them (`packPalettes` of `../skin.ts`), written with one `writeBuffer` a frame
 * that draws a skinned row. The buffer is made by the first such frame and made again, larger, only when a frame needs
 * more; its bind group is made with it. A frame without a skinned row touches neither.
 *
 * The palette base. Each instance's first joint is an instance-step vertex attribute (`paletteBase`, u32, at
 * `SKIN_LOC.palette`) in a buffer of its own bound as vertex buffer 2, one u32 per instance, indexed as the shared
 * instance buffer is, so `drawIndexed`'s `firstInstance` reaches it as it reaches the instance attributes. A separate
 * buffer keeps the 88-byte instance layout and every unskinned pipeline exactly as they were.
 *
 * The arithmetic is the contract's delta form, `p + sum_i w_i (P_i p - p)` with the weights normalised by the vertex
 * fetch (unorm8, so w / 255), the four influences summed in slot order: under the identity palette every term is
 * exactly zero, so a `skin1` row draws byte for byte as its `pms1` twin. A slot of weight 0 is summed too (0 x a finite
 * number).
 */
import { LAYOUT_STRIDE, SKIN1_LAYOUT_OFFSETS } from '@pof-std/engine-render3d';
import { SKIN_LOC } from '../gl/skin.ts';

export { SKIN_LOC };

/** Bytes of one joint's palette entry in the storage buffer: three vec4<f32>. */
export const PALETTE_JOINT_BYTES = 48;
/** Bytes of one instance's palette base. */
export const PALETTE_BASE_BYTES = 4;

/** Declarations and functions of every skinned vertex entry: `skinOf(base, joints, weights)` reads the four palette entries once. */
export const SKIN_WGSL = `// skin begin
@group(3) @binding(0) var<storage, read> palette: array<vec4<f32>>;
struct Joint { x: vec3<f32>, y: vec3<f32>, z: vec3<f32>, t: vec3<f32> };
struct Skin { j0: Joint, j1: Joint, j2: Joint, j3: Joint, w: vec4<f32> };
// Joint j of the row's palette: three vectors from (base + j) x 3.
fn paletteEntry(base: u32, j: u32) -> Joint {
  let t = (base + j) * 3u;
  let a = palette[t];
  let b = palette[t + 1u];
  let c = palette[t + 2u];
  return Joint(a.xyz, vec3<f32>(a.w, b.xy), vec3<f32>(b.zw, c.x), c.yzw);
}
fn skinOf(base: u32, joints: vec4<u32>, weights: vec4<f32>) -> Skin {
  return Skin(paletteEntry(base, joints.x), paletteEntry(base, joints.y), paletteEntry(base, joints.z), paletteEntry(base, joints.w), weights);
}
fn pointTerm(m: Joint, w: f32, p: vec3<f32>) -> vec3<f32> {
  return w * (m.x * p.x + m.y * p.y + m.z * p.z + m.t - p);
}
fn directionTerm(m: Joint, w: f32, p: vec3<f32>) -> vec3<f32> {
  return w * (m.x * p.x + m.y * p.y + m.z * p.z - p);
}
// skinPositions: p + sum_i (w_i / 255) (P[j_i] p - p).
fn skinPoint(s: Skin, p: vec3<f32>) -> vec3<f32> {
  var sum = vec3<f32>(0.0);
  sum += pointTerm(s.j0, s.w.x, p);
  sum += pointTerm(s.j1, s.w.y, p);
  sum += pointTerm(s.j2, s.w.z, p);
  sum += pointTerm(s.j3, s.w.w, p);
  return p + sum;
}
// skinDirections: the rotations alone, not normalised (the row's turn normalises).
fn skinDirection(s: Skin, p: vec3<f32>) -> vec3<f32> {
  var sum = vec3<f32>(0.0);
  sum += directionTerm(s.j0, s.w.x, p);
  sum += directionTerm(s.j1, s.w.y, p);
  sum += directionTerm(s.j2, s.w.z, p);
  sum += directionTerm(s.j3, s.w.w, p);
  return p + sum;
}
// skin end
`;

/** The vertex entry's skinning inputs, after its others: the palette base (per instance), the joints and the weights. */
export const SKIN_INPUTS_WGSL = `  @location(${SKIN_LOC.palette}) paletteBase: u32,
  @location(${SKIN_LOC.joints}) joints: vec4<u32>,
  @location(${SKIN_LOC.weights}) weights: vec4<f32>,
`;

/** The joints and weights of a `skin1` vertex, beside `pms1`'s attributes in the mesh's buffer. */
export const SKIN_VERTEX_ATTRIBUTES: GPUVertexAttribute[] = [
  { shaderLocation: SKIN_LOC.joints, offset: SKIN1_LAYOUT_OFFSETS.joints, format: 'uint8x4' },
  { shaderLocation: SKIN_LOC.weights, offset: SKIN1_LAYOUT_OFFSETS.weights, format: 'unorm8x4' },
];

/** Vertex buffer 2 of a skinned pipeline: one palette base per instance. */
export const PALETTE_BASE_BUFFER: GPUVertexBufferLayout = {
  arrayStride: PALETTE_BASE_BYTES, stepMode: 'instance', attributes: [{ shaderLocation: SKIN_LOC.palette, offset: 0, format: 'uint32' }],
};

/** The stride of a `skin1` vertex. */
export const SKIN1_STRIDE = LAYOUT_STRIDE.skin1;
