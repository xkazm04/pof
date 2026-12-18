/** WGSL source for the WebGPU backend. Turned into one pipeline at init, never per frame. */

/** Vertex attribute locations shared by the shader and the pipeline's vertex buffer layouts. */
export const LOC = {
  position: 0,
  /** Four consecutive vec4 columns of the model matrix: 1, 2, 3, 4. */
  model: 1,
  color: 5,
  entity: 6,
} as const;

/**
 * clip = viewProj * model * position. WebGPU clips z to 0..w and its viewport maps z/w straight to depth 0..1,
 * which is already the frame projection's convention, so no remap. Target 0 (rgba8unorm) takes the colour as given
 * (n/255 in and out, so exact); target 1 (r32uint) takes the entity id unchanged. `fs_present` is render's: the
 * colour only, to the canvas.
 */
export const WGSL = /* wgsl */ `
struct Frame { viewProj: mat4x4<f32> };
@group(0) @binding(0) var<uniform> frame: Frame;

struct VsOut {
  @builtin(position) position: vec4<f32>,
  @location(0) @interpolate(flat) color: vec4<f32>,
  @location(1) @interpolate(flat) entity: u32,
};

@vertex
fn vs(
  @location(0) position: vec3<f32>,
  @location(1) m0: vec4<f32>,
  @location(2) m1: vec4<f32>,
  @location(3) m2: vec4<f32>,
  @location(4) m3: vec4<f32>,
  @location(5) color: vec4<f32>,
  @location(6) entity: u32,
) -> VsOut {
  var out: VsOut;
  out.position = frame.viewProj * mat4x4<f32>(m0, m1, m2, m3) * vec4<f32>(position, 1.0);
  out.color = color;
  out.entity = entity;
  return out;
}

struct FsOut {
  @location(0) color: vec4<f32>,
  @location(1) entity: u32,
};

@fragment
fn fs(v: VsOut) -> FsOut {
  var out: FsOut;
  out.color = v.color;
  out.entity = v.entity;
  return out;
}

@fragment
fn fs_present(v: VsOut) -> @location(0) vec4<f32> {
  return v.color;
}
`;
