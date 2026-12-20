//! The kernel's renderer on wgpu (WebAssembly only), at boundary version 2: opaque unlit textured triangles, instanced
//! by (mesh, LOD, part, material) as `plan_draw` groups them. The model matrix, entity id and base colour of each
//! instance are instance-step vertex attributes in one shared buffer; each group is one `draw_indexed` over its own
//! slice of that buffer (no `first_instance`, which WebGL2 lacks).
//!
//! Resources. A mesh keeps its vertex bytes as they arrive in one buffer and each LOD's indices, at the width they
//! arrive with (u16 or u32), in a buffer of its own; a pms1 mesh also gets a 48-byte uniform with its decode. Buffers
//! are allocated in whole 4-byte words (a WebGPU rule) and at least 4 bytes. A texture is created with exactly its level
//! count in the sRGB or linear format of its target, and every level is written with its own layout
//! (`textures::level_copy`). A material holds a 32-byte uniform (uv transform and flags) and a bind group of its
//! sampler (repeat or clamp: trilinear, no anisotropy) and its five role textures (a 1 x 1 white texture where a role is
//! empty), rebuilt when a texture it names is replaced. `meshGpu` is the vertex bytes plus every LOD's index bytes and
//! `textureGpu` the sum of the level bytes, as they arrived; the uniforms, the samplers, the blank texture and the word
//! padding are counted in no entry (no `ResourceBytes` entry has their scope), so the runtime's reconcile stays exact.
//! The device is created with every compressed-texture feature the adapter offers, and a target is reported only when
//! the device was granted its feature.
//!
//! Drawing. Four pipelines (a vertex entry per mesh layout, a fragment entry per pass) are created in `Gpu::create`;
//! nothing is compiled in `render` or `capture`. The vertex stage is plan decision D6 (`world = model * local`, then
//! `clip = projection * (view * world)`, in f32, the position `@invariant`); back faces are culled with
//! counter-clockwise as the front. `render` draws colour only into the canvas surface, with a `Depth32Float` buffer of
//! its own, at the frame's viewport: the canvas backing store is resized and the surface reconfigured first when they
//! differ. The surface's format is the canvas's preferred one on WebGPU (`bgra8unorm` or `rgba8unorm`, as the browser
//! says through `navigator.gpu.getPreferredCanvasFormat()`, which wgpu lists first in the surface's capabilities), the
//! policy of the two TypeScript executors, so the browser composites the canvas without converting it; on WebGL2 it is
//! `Rgba8Unorm`. The present pipelines are built for that format, and the shader writes the same encoded sRGB values
//! whichever it is. A capture never draws to the surface, so its colour target stays `Rgba8Unorm` on both APIs. A viewport side of 0 or above the device's largest texture side is refused,
//! never clamped. `capture` draws into four offscreen targets created on the first capture: colour `Rgba8Unorm`, entity
//! ids `R32Uint`, depth as a colour `R32Float` (the fragment's `position.z`, so one readback serves WebGPU and WebGL2,
//! where a depth texture cannot be copied to a buffer), and a `Depth32Float` depth buffer.
//!
//! Errors. Resource batches are staged: every object of a batch is created inside validation and out-of-memory error
//! scopes and committed only when both come back clean; a buffer that would exceed `max_buffer_size` is refused before
//! wgpu sees it. A render's validation error arrives after `render` has answered; it is kept in `lastRenderError` under
//! the frame that submitted it, and only while no newer render has been issued. wgpu's uncaptured-error handler is
//! replaced, so a GPU validation error never panics the instance. A loss is remembered and never cleared.

use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};
use std::rc::Rc;
use std::sync::{Arc, Mutex};

use wasm_bindgen::{JsCast, JsValue};

use crate::codec::{Frame, Kind, Layout, MaterialCommand, MeshCommand, ResourceBatch, ResourceCommand, Target, TextureCommand, VertexColor, Wrap, ROLES};
use crate::readback::{Readback, ScopeFuture};
use crate::textures::level_copy;
use crate::world::{
    instance_bytes, instance_capacity, material_ready, pack_instances, plan_draw, viewport_error, DrawPlan, Held, Ledger, Limits, MeshShape, World,
    INSTANCE_BYTES,
};

/// The capture's colour target, and the surface format on WebGL2.
const COLOR_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;
const ID_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::R32Uint;
const DEPTHV_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::R32Float;
const DEPTH_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;
/// Bytes per pixel across the four capture targets.
const CAPTURE_BYTES_PER_PIXEL: u64 = 16;
/// Bytes per pixel of render's depth buffer.
const PRESENT_DEPTH_BYTES_PER_PIXEL: u64 = 4;
/// Two matrices and the debug role, padded to the struct's 16-byte alignment.
const FRAME_UNIFORM_BYTES: u64 = 144;
/// uv transform and flags, padded.
const MATERIAL_UNIFORM_BYTES: u64 = 32;
/// position offset, position scale, uv offset and scale.
const DECODE_UNIFORM_BYTES: u64 = 48;
const FORCED_WEBGPU: &str = "forceLoss() destroyed the device";
const FORCED_WEBGL2: &str = "forceLoss() lost the WebGL2 context";
/// The detail of `init-failed` on a canvas whose WebGL2 context is lost: the text of the two TypeScript executors.
const LOST_CANVAS: &str = "the canvas's WebGL2 context is lost (an executor destroyed on it released it): give a new canvas";

pub const FEATURES: [&str; 5] = ["opaque-triangles", "unlit-textured", "instanced", "back-face-cull", "no-transparency"];

/// The shader: the WGSL of Poof's WebGPU backend (`engine-exec-poof/src/gpu/shaders.ts`), plus the depth output of the
/// capture pass. Material flags: bit 0 the vertex colour tints; bits 1..5 the material names a texture in role 0..4;
/// bits 6..10 that role's held texture is sRGB (its sample is encoded back for the debug role, and a linear base-colour
/// texel is decoded here). Every branch depends on uniform values only, so the samples sit in uniform control flow.
const WGSL: &str = r#"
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
  @location(2) depth: f32,
};

@fragment
fn fs(v: VsOut) -> FsOut {
  var out: FsOut;
  out.color = shaded(v);
  out.entity = v.entity;
  out.depth = v.position.z;
  return out;
}

@fragment
fn fs_present(v: VsOut) -> @location(0) vec4<f32> {
  return shaded(v);
}
"#;

/// The wgpu format of a target in its linear or sRGB form.
fn format_of(target: Target, srgb: bool) -> wgpu::TextureFormat {
    use wgpu::TextureFormat as F;
    match (target, srgb) {
        (Target::Bc7, false) => F::Bc7RgbaUnorm,
        (Target::Bc7, true) => F::Bc7RgbaUnormSrgb,
        (Target::Astc4x4, false) => F::Astc { block: wgpu::AstcBlock::B4x4, channel: wgpu::AstcChannel::Unorm },
        (Target::Astc4x4, true) => F::Astc { block: wgpu::AstcBlock::B4x4, channel: wgpu::AstcChannel::UnormSrgb },
        (Target::Etc2, false) => F::Etc2Rgba8Unorm,
        (Target::Etc2, true) => F::Etc2Rgba8UnormSrgb,
        (Target::Rgba8, false) => F::Rgba8Unorm,
        (Target::Rgba8, true) => F::Rgba8UnormSrgb,
    }
}

/// The device feature a target needs; None for rgba8, which is core.
fn feature_of(target: Target) -> Option<wgpu::Features> {
    match target {
        Target::Bc7 => Some(wgpu::Features::TEXTURE_COMPRESSION_BC),
        Target::Astc4x4 => Some(wgpu::Features::TEXTURE_COMPRESSION_ASTC),
        Target::Etc2 => Some(wgpu::Features::TEXTURE_COMPRESSION_ETC2),
        Target::Rgba8 => None,
    }
}

struct GpuLod {
    index: wgpu::Buffer,
    format: wgpu::IndexFormat,
    /// first, count pairs.
    parts: Vec<u32>,
}

struct GpuMesh {
    layout: Layout,
    vertex: wgpu::Buffer,
    lods: Vec<GpuLod>,
    decode: Option<(wgpu::Buffer, wgpu::BindGroup)>,
    /// Vertex bytes plus every LOD's index bytes, as they arrived.
    bytes: u64,
}

impl GpuMesh {
    fn destroy(&self) {
        self.vertex.destroy();
        for l in &self.lods {
            l.index.destroy();
        }
        if let Some((b, _)) = &self.decode {
            b.destroy();
        }
    }
}

struct GpuTexture {
    texture: wgpu::Texture,
    view: wgpu::TextureView,
    srgb: bool,
    /// The sum of the level bytes, as they arrived.
    bytes: u64,
    /// Unique for the kernel's life: a material's bind group remembers the serials it was built with.
    serial: u64,
}

struct GpuMaterial {
    color: [u8; 4],
    textures: [u32; ROLES],
    uv: [f32; 4],
    clamp: bool,
    tint: bool,
    uniform: wgpu::Buffer,
    /// The bind group and the texture serials (0 for an empty role) it was built with.
    group: Option<(wgpu::BindGroup, [u64; ROLES])>,
}

struct Targets {
    width: u32,
    height: u32,
    color: wgpu::Texture,
    ids: wgpu::Texture,
    depthv: wgpu::Texture,
    depth: wgpu::Texture,
}

#[derive(Default, Clone, Copy)]
struct Pass {
    draw_calls: usize,
    triangles: u64,
    instances: usize,
    skipped: usize,
    ignored: usize,
}

struct Presenter {
    surface: wgpu::Surface<'static>,
    canvas: web_sys::HtmlCanvasElement,
    config: wgpu::SurfaceConfiguration,
    depth: Option<wgpu::Texture>,
}

struct Pipelines {
    pms1: wgpu::RenderPipeline,
    terrain: wgpu::RenderPipeline,
}

impl Pipelines {
    fn of(&self, layout: Layout) -> &wgpu::RenderPipeline {
        match layout {
            Layout::Pms1 => &self.pms1,
            Layout::Terrain => &self.terrain,
        }
    }
}

/// One object a staged batch created, or a release, in command order.
enum Staged {
    Mesh(u32, GpuMesh),
    Texture(u32, GpuTexture),
    Material(u32, GpuMaterial),
    Release(Kind, u32),
}

/// A resource batch whose objects exist but are not in use yet: `commit_resources` or `abort_resources` it.
pub struct StagedResources {
    seq: u32,
    items: Vec<Staged>,
}

impl StagedResources {
    /// Frees what the batch created (for a kernel released while the batch was pending).
    pub fn destroy(self) {
        for s in &self.items {
            match s {
                Staged::Mesh(_, m) => m.destroy(),
                Staged::Texture(_, t) => t.texture.destroy(),
                Staged::Material(_, m) => m.uniform.destroy(),
                Staged::Release(..) => {}
            }
        }
    }
}

/// The last render error and the count of renders issued, shared with the futures that report late GPU errors.
#[derive(Default)]
struct RenderErrors {
    last: RefCell<Option<(u32, String)>>,
    renders: Cell<u64>,
}

pub struct Gpu {
    pub api: &'static str,
    pub adapter: String,
    pub backend: String,
    device: wgpu::Device,
    queue: wgpu::Queue,
    capture_pipelines: Pipelines,
    present_pipelines: Pipelines,
    material_layout: wgpu::BindGroupLayout,
    decode_layout: wgpu::BindGroupLayout,
    frame_group: wgpu::BindGroup,
    frame_uniform: wgpu::Buffer,
    repeat: wgpu::Sampler,
    clamp: wgpu::Sampler,
    blank: wgpu::Texture,
    blank_view: wgpu::TextureView,
    instance_buf: wgpu::Buffer,
    instance_cap: usize,
    staging: Vec<u8>,
    capture: Option<Targets>,
    meshes: HashMap<u32, GpuMesh>,
    textures: HashMap<u32, GpuTexture>,
    materials: HashMap<u32, GpuMaterial>,
    next_serial: u64,
    presenter: Option<Presenter>,
    /// Why there is no presenter, when there is none.
    no_surface: String,
    lost: Arc<Mutex<Option<String>>>,
    errors: Rc<RenderErrors>,
    /// A staged resource batch has not been committed or aborted yet.
    pending: bool,
    last: Pass,
    pub limits: Limits,
    /// `lastBatchCopyBytes`: bytes of the last resource batch that reached the kernel and crossed into WebAssembly memory,
    /// which is the encoded batch wasm-bindgen copied in. The decoder borrows from that copy and copies nothing more.
    pub copy_bytes: u64,
    /// `lastBatchStagedBytes`: further bytes the last batch's uploads copied inside WebAssembly memory on their way to
    /// the GPU, a lower bound. Counted:
    /// - on both APIs, the kernel's own 4-byte array for the last 1 to 3 bytes of a buffer that is not whole words;
    /// - on WebGL2 only, wgpu's staging copy of every `Queue::write_buffer` (vertex and index bytes, a pms1 mesh's
    ///   48-byte decode uniform, those tails): wgpu-core `Queue::write_buffer_inner` copies `data` into a
    ///   `StagingBuffer` of exactly `data.len()` bytes, which wgpu-hal's GLES backend keeps as a `Vec<u8>` in
    ///   WebAssembly memory because WebGL2 cannot map a buffer (`gles/device.rs` `create_buffer`, the
    ///   `EMULATE_BUFFER_MAP` / no `BUFFER_ALLOCATION` branch);
    /// - on WebGL2 only, wgpu's staging copy of every `Queue::write_texture` level: `write_texture_inner` takes its
    ///   "copy aligned" path (GLES `buffer_copy_pitch` is 4 and every level's row is a multiple of 4 bytes) and stages
    ///   `required_bytes_in_copy`, which is the level's `levelBytes`.
    ///
    /// Not counted: wgpu's own bookkeeping allocations, zero-fill of buffer bytes nobody wrote (none here: every
    /// buffer is written whole), and anything the browser copies outside WebAssembly memory. On WebGPU `write_buffer`
    /// and `write_texture` hand the slice straight to `writeBuffer` / `writeTexture` (wgpu 31 `backend/webgpu.rs`
    /// `WebQueue::write_buffer` and `write_texture`), so only the tails count.
    ///
    /// How long the WebGL2 staging copies live. `stage_resources` submits after a batch's creates, so the GL uploads
    /// are issued inside `applyResources` and the copies belong to that submission. wgpu frees a submission's
    /// temporaries in the `maintain` of a later submit, once the submission's GL fence has signalled, and a WebGL2 fence
    /// signals only after the page has returned to its event loop. So one transient copy per upload is inherent to wgpu
    /// on WebGL2, and the last batch's copies stay allocated until a later batch, render or capture submits; the kernel
    /// itself keeps no copy, which is what `meshCpu: 0` and `textureCpu: 0` say. The staging `Vec` is allocated
    /// infallibly by wgpu, so a batch too large for WebAssembly memory to grow aborts the instance. Reset to 0 with
    /// `copy_bytes` when a batch arrives, so a batch refused before any upload reports 0, not the batch before it.
    pub staged_bytes: u64,
    /// wgpu's GLES backend (WebGL2) draws, so uploads are staged in WebAssembly memory.
    gles: bool,
    /// The largest instance buffer, in bytes: the device's `max_buffer_size`, or a lower limit given at init (tests).
    instance_limit: u64,
    pub world: World,
    pub ledger: Ledger,
}

/// Where a create fails: the string prefixes the TypeScript adapter maps to `InitResult`.
pub fn unavailable(detail: impl AsRef<str>) -> String {
    format!("api-unavailable: {}", detail.as_ref())
}

pub fn init_failed(detail: impl AsRef<str>) -> String {
    format!("init-failed: {}", detail.as_ref())
}

fn has_navigator_gpu() -> bool {
    let nav = js_sys::Reflect::get(&js_sys::global(), &JsValue::from_str("navigator")).unwrap_or(JsValue::UNDEFINED);
    if nav.is_undefined() || nav.is_null() {
        return false;
    }
    js_sys::Reflect::get(&nav, &JsValue::from_str("gpu")).map(|g| !g.is_undefined() && !g.is_null()).unwrap_or(false)
}

/// Whether the WebGL2 context the canvas already has is lost. Called only after wgpu created its surface, so
/// `getContext('webgl2')` answers that same context and creates nothing. Read through `Reflect`, so it needs no web-sys
/// feature and builds without the `webgl` feature too. A context that cannot be asked is not reported as lost.
fn webgl2_context_lost(canvas: &web_sys::HtmlCanvasElement) -> bool {
    let Ok(Some(context)) = canvas.get_context("webgl2") else { return false };
    let Ok(f) = js_sys::Reflect::get(&context, &JsValue::from_str("isContextLost")) else { return false };
    f.dyn_into::<js_sys::Function>().ok().and_then(|f| f.call0(&context).ok()).and_then(|v| v.as_bool()).unwrap_or(false)
}

/// Why the device cannot be used, if it cannot: wgpu's device-lost callback, a forced loss, or, on WebGL2, a lost
/// context, which wgpu 31's GLES backend does not report (its calls on a lost context silently do nothing). The first
/// loss seen is stored, so a context the browser restores later still reads as lost.
pub(crate) fn device_lost(device: &wgpu::Device, lost: &Arc<Mutex<Option<String>>>) -> Option<String> {
    if let Some(l) = lost.lock().ok().and_then(|l| l.clone()) {
        return Some(l);
    }
    #[cfg(feature = "webgl")]
    if let Some(gl) = device.as_webgl_context() {
        if gl.is_context_lost() {
            let l = "the WebGL2 context is lost".to_string();
            if let Ok(mut stored) = lost.lock() {
                stored.get_or_insert_with(|| l.clone());
            }
            return Some(l);
        }
    }
    #[cfg(not(feature = "webgl"))]
    let _ = device;
    None
}

/// Loses the device's WebGL2 context through `WEBGL_lose_context`; answers whether it could. wgpu has no call for it,
/// but it exposes the context it draws with.
#[cfg(feature = "webgl")]
fn lose_webgl_context(device: &wgpu::Device) -> bool {
    let Some(gl) = device.as_webgl_context() else { return false };
    if gl.is_context_lost() {
        return true;
    }
    let Ok(Some(ext)) = gl.get_extension("WEBGL_lose_context") else { return false };
    let Ok(f) = js_sys::Reflect::get(&ext, &JsValue::from_str("loseContext")) else { return false };
    f.dyn_into::<js_sys::Function>().is_ok_and(|f| f.call0(&ext).is_ok())
}

#[cfg(not(feature = "webgl"))]
fn lose_webgl_context(_device: &wgpu::Device) -> bool {
    false
}

/// wgpu 31 maps only `GPUAdapterInfo.description` into `AdapterInfo.name`, and Chrome leaves it empty; this reads
/// the device's `adapterInfo` (vendor, architecture, device) directly, as the TypeScript WebGPU executor does.
fn webgpu_adapter_name(device: &wgpu::Device) -> String {
    let Some(d) = device.as_webgpu() else { return String::new() };
    let js: &JsValue = d.as_ref();
    let Ok(ai) = js_sys::Reflect::get(js, &JsValue::from_str("adapterInfo")) else { return String::new() };
    ["description", "vendor", "architecture", "device"]
        .iter()
        .filter_map(|k| js_sys::Reflect::get(&ai, &JsValue::from_str(k)).ok().and_then(|v| v.as_string()))
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

pub(crate) const fn row_bytes_of(width: u32) -> u32 {
    (width * 4).div_ceil(256) * 256
}

fn texture(device: &wgpu::Device, label: &str, format: wgpu::TextureFormat, width: u32, height: u32, usage: wgpu::TextureUsages) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some(label),
        size: wgpu::Extent3d { width, height, depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage,
        view_formats: &[],
        texture_binding_view_dimension: None,
    })
}

/// A buffer holding `bytes`, allocated in whole 4-byte words and at least 4 bytes, filled with `Queue::write_buffer`:
/// the whole words straight from `bytes`, then the last 1 to 3 bytes from a zero-padded 4-byte array (the WebGPU
/// backend unwraps `writeBuffer`, which throws on a size that is not whole words). Not mapped at creation: on the
/// WebGPU backend a mapped range is first copied into a `Vec` in WebAssembly memory and back (wgpu 31
/// `backend/webgpu.rs` `WebBufferMappedRange::write_slice` and its `Drop`), while `write_buffer` hands the slice to
/// `writeBuffer` as it is (`WebQueue::write_buffer`). Adds to `staged` the bytes copied inside WebAssembly memory on the
/// way, as `Gpu::staged_bytes` describes.
fn buffer_with(device: &wgpu::Device, queue: &wgpu::Queue, label: &str, bytes: &[u8], usage: wgpu::BufferUsages, gles: bool, staged: &mut u64) -> wgpu::Buffer {
    let size = (bytes.len() as u64).div_ceil(4).max(1) * 4;
    let buffer = device.create_buffer(&wgpu::BufferDescriptor { label: Some(label), size, usage: usage | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });
    let whole = bytes.len() / 4 * 4;
    if whole > 0 {
        queue.write_buffer(&buffer, 0, &bytes[..whole]);
        if gles {
            *staged += whole as u64;
        }
    }
    if whole < bytes.len() {
        let mut tail = [0u8; 4];
        tail[..bytes.len() - whole].copy_from_slice(&bytes[whole..]);
        queue.write_buffer(&buffer, whole as u64, &tail);
        // The kernel's own 4-byte array, plus, on WebGL2, wgpu's staging copy of it.
        *staged += if gles { 8 } else { 4 };
    }
    buffer
}

fn uniform(device: &wgpu::Device, label: &str, size: u64) -> wgpu::Buffer {
    device.create_buffer(&wgpu::BufferDescriptor {
        label: Some(label),
        size,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

fn create_targets(device: &wgpu::Device, width: u32, height: u32) -> Targets {
    let usage = wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC;
    Targets {
        width,
        height,
        color: texture(device, "kernel color", COLOR_FORMAT, width, height, usage),
        ids: texture(device, "kernel entity ids", ID_FORMAT, width, height, usage),
        depthv: texture(device, "kernel depth value", DEPTHV_FORMAT, width, height, usage),
        depth: texture(device, "kernel depth", DEPTH_FORMAT, width, height, usage),
    }
}

fn destroy_targets(t: &Targets) {
    t.color.destroy();
    t.ids.destroy();
    t.depthv.destroy();
    t.depth.destroy();
}

fn entry(binding: u32, visibility: wgpu::ShaderStages, ty: wgpu::BindingType) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry { binding, visibility, ty, count: None }
}

const UNIFORM: wgpu::BindingType = wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None };

/// One pipeline: a mesh layout's vertex entry with the capture fragment (colour, ids, depth value) or, when `present`
/// names the surface's format, the present fragment (colour only) for that format. Back faces culled, counter-clockwise
/// front, depth test "nearer wins".
fn pipeline(device: &wgpu::Device, layout: &wgpu::PipelineLayout, module: &wgpu::ShaderModule, mesh: Layout, present: Option<wgpu::TextureFormat>) -> wgpu::RenderPipeline {
    use wgpu::VertexFormat as V;
    let attr = |format, offset, shader_location| wgpu::VertexAttribute { format, offset, shader_location };
    let pms1 = [attr(V::Unorm16x4, 0, 0), attr(V::Unorm16x2, 16, 7), attr(V::Unorm8x4, 20, 8)];
    let terrain = [attr(V::Float32x3, 0, 0), attr(V::Float32x2, 12, 7)];
    let instance = [
        attr(V::Float32x4, 0, 1),
        attr(V::Float32x4, 16, 2),
        attr(V::Float32x4, 32, 3),
        attr(V::Float32x4, 48, 4),
        attr(V::Uint32, 64, 6),
        attr(V::Unorm8x4, 68, 5),
    ];
    let vertex = match mesh {
        Layout::Pms1 => wgpu::VertexBufferLayout { array_stride: 24, step_mode: wgpu::VertexStepMode::Vertex, attributes: &pms1 },
        Layout::Terrain => wgpu::VertexBufferLayout { array_stride: 20, step_mode: wgpu::VertexStepMode::Vertex, attributes: &terrain },
    };
    let buffers = [
        Some(vertex),
        Some(wgpu::VertexBufferLayout { array_stride: INSTANCE_BYTES as u64, step_mode: wgpu::VertexStepMode::Instance, attributes: &instance }),
    ];
    let target = |format| Some(wgpu::ColorTargetState { format, blend: None, write_mask: wgpu::ColorWrites::ALL });
    let capture_targets = [target(COLOR_FORMAT), target(ID_FORMAT), target(DEPTHV_FORMAT)];
    let present_targets = [target(present.unwrap_or(COLOR_FORMAT))];
    let present = present.is_some();
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(if present { "kernel present" } else { "kernel capture" }),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module,
            entry_point: Some(match mesh {
                Layout::Pms1 => "vs_pms1",
                Layout::Terrain => "vs_terrain",
            }),
            compilation_options: Default::default(),
            buffers: &buffers,
        },
        primitive: wgpu::PrimitiveState {
            topology: wgpu::PrimitiveTopology::TriangleList,
            front_face: wgpu::FrontFace::Ccw,
            cull_mode: Some(wgpu::Face::Back),
            ..Default::default()
        },
        depth_stencil: Some(wgpu::DepthStencilState {
            format: DEPTH_FORMAT,
            depth_write_enabled: Some(true),
            depth_compare: Some(wgpu::CompareFunction::Less),
            stencil: Default::default(),
            bias: Default::default(),
        }),
        multisample: wgpu::MultisampleState { count: 1, ..Default::default() },
        fragment: Some(wgpu::FragmentState {
            module,
            entry_point: Some(if present { "fs_present" } else { "fs" }),
            compilation_options: Default::default(),
            targets: if present { &present_targets } else { &capture_targets },
        }),
        multiview_mask: None,
        cache: None,
    })
}

fn surface_texture_failure(t: &wgpu::CurrentSurfaceTexture) -> &'static str {
    match t {
        wgpu::CurrentSurfaceTexture::Success(_) | wgpu::CurrentSurfaceTexture::Suboptimal(_) => "none",
        wgpu::CurrentSurfaceTexture::Timeout => "timeout",
        wgpu::CurrentSurfaceTexture::Occluded => "occluded",
        _ => "outdated, lost or unavailable",
    }
}

impl Gpu {
    /// Creates the device and the four pipelines. Err is `api-unavailable: ...` or `init-failed: ...`.
    /// `max_instance_bytes` lowers the instance buffer limit below the device's `max_buffer_size` (0 keeps the device's);
    /// tests use it to reach the limit with a small frame.
    pub async fn create(canvas: JsValue, api: &str, width: u32, height: u32, capacity: usize, max_instance_bytes: u64) -> Result<Gpu, String> {
        let (api, backends): (&'static str, wgpu::Backends) = match api {
            "webgpu" => ("webgpu", wgpu::Backends::BROWSER_WEBGPU),
            "webgl2" => ("webgl2", wgpu::Backends::GL),
            other => return Err(unavailable(format!("the wgpu kernel draws api 'webgpu' and 'webgl2', not '{other}'"))),
        };
        if width == 0 || height == 0 {
            return Err(init_failed("width and height must be positive"));
        }
        if api == "webgpu" && !has_navigator_gpu() {
            return Err(unavailable("navigator.gpu is missing: this browser exposes no WebGPU"));
        }
        let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
        desc.backends = backends;
        let instance = wgpu::Instance::new(desc);

        let html_canvas = canvas.dyn_into::<web_sys::HtmlCanvasElement>().ok();
        let mut no_surface = "no canvas was given, so there is no presentation surface".to_string();
        let surface = match html_canvas.clone() {
            Some(c) => match instance.create_surface(wgpu::SurfaceTarget::Canvas(c.clone())) {
                // The surface holds the canvas's WebGL2 context. On a lost one (every executor loses its context at
                // destroy, so destroy then init on the same canvas reaches this) `request_adapter` would trap: glow
                // unwraps `getSupportedExtensions()`, which is null on a lost context, and the trap aborts the instance
                // with `init` never settling. Answer as the other executors do instead.
                Ok(_) if api == "webgl2" && webgl2_context_lost(&c) => return Err(init_failed(LOST_CANVAS)),
                Ok(s) => Some(s),
                // A null WebGL2 context is the API being absent.
                Err(e) if api == "webgl2" => return Err(unavailable(format!("wgpu could not create a WebGL2 surface: {e}"))),
                Err(e) => {
                    no_surface = format!("wgpu could not create a WebGPU surface on the canvas: {e}");
                    None
                }
            },
            None if api == "webgl2" => return Err(unavailable("wgpu's WebGL2 backend needs an HTMLCanvasElement")),
            None => None,
        };

        let adapter = instance
            .request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::HighPerformance,
                force_fallback_adapter: false,
                compatible_surface: surface.as_ref(),
                ..Default::default()
            })
            .await
            .map_err(|e| unavailable(format!("wgpu found no {api} adapter: {e}")))?;
        // The format render presents in: on WebGPU the canvas's preferred format, which wgpu puts first in the surface's
        // capabilities (it asks the browser), kept to the two 8-bit unorm formats a canvas prefers; on WebGL2, and without
        // a surface, COLOR_FORMAT. Asked before the device exists because the present pipelines are built for it.
        let present_format = match &surface {
            Some(s) if api == "webgpu" => s
                .get_capabilities(&adapter)
                .formats
                .iter()
                .copied()
                .find(|f| matches!(f, wgpu::TextureFormat::Bgra8Unorm | wgpu::TextureFormat::Rgba8Unorm))
                .unwrap_or(COLOR_FORMAT),
            _ => COLOR_FORMAT,
        };
        // Every compressed-texture feature the adapter offers; the targets reported are what the device was granted.
        let offered = adapter.features();
        let wanted = Target::ALL.iter().filter_map(|t| feature_of(*t)).filter(|f| offered.contains(*f)).fold(wgpu::Features::empty(), |a, f| a | f);
        let base = if api == "webgl2" { wgpu::Limits::downlevel_webgl2_defaults() } else { wgpu::Limits::default() };
        let (device, queue) = adapter
            .request_device(&wgpu::DeviceDescriptor {
                label: Some("poof kernel"),
                required_features: wanted,
                required_limits: base.using_resolution(adapter.limits()),
                ..Default::default()
            })
            .await
            .map_err(|e| init_failed(format!("request_device failed: {e}")))?;

        let lost: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
        let on_lost = lost.clone();
        device.set_device_lost_callback(move |reason, message| {
            if let Ok(mut l) = on_lost.lock() {
                l.get_or_insert(format!("{reason:?}: {message}"));
            }
        });
        // Replace the default handler, which panics: an error outside a scope is logged, never fatal.
        device.on_uncaptured_error(Arc::new(|e: wgpu::Error| {
            web_sys::console::error_1(&JsValue::from_str(&format!("poof kernel: uncaptured wgpu error: {e}")));
        }));

        let granted = device.features();
        let texture_targets: Vec<Target> = Target::ALL.iter().copied().filter(|t| feature_of(*t).is_none_or(|f| granted.contains(f))).collect();
        let limits = Limits { max_texture_size: device.limits().max_texture_dimension_2d, texture_targets };

        let scope = device.push_error_scope(wgpu::ErrorFilter::Validation);
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("kernel wgsl"), source: wgpu::ShaderSource::Wgsl(WGSL.into()) });
        let both = wgpu::ShaderStages::VERTEX | wgpu::ShaderStages::FRAGMENT;
        let frame_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor { label: Some("kernel frame"), entries: &[entry(0, both, UNIFORM)] });
        let mut material_entries = vec![entry(0, wgpu::ShaderStages::FRAGMENT, wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering))];
        for r in 0..ROLES as u32 {
            material_entries.push(entry(
                r + 1,
                wgpu::ShaderStages::FRAGMENT,
                wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: true },
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
            ));
        }
        material_entries.push(entry(6, both, UNIFORM));
        let material_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor { label: Some("kernel material"), entries: &material_entries });
        let decode_layout =
            device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor { label: Some("kernel decode"), entries: &[entry(0, wgpu::ShaderStages::VERTEX, UNIFORM)] });
        let pms1_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("kernel pms1"),
            bind_group_layouts: &[Some(&frame_layout), Some(&material_layout), Some(&decode_layout)],
            immediate_size: 0,
        });
        let terrain_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("kernel terrain"),
            bind_group_layouts: &[Some(&frame_layout), Some(&material_layout)],
            immediate_size: 0,
        });
        let capture_pipelines = Pipelines {
            pms1: pipeline(&device, &pms1_layout, &module, Layout::Pms1, None),
            terrain: pipeline(&device, &terrain_layout, &module, Layout::Terrain, None),
        };
        let present_pipelines = Pipelines {
            pms1: pipeline(&device, &pms1_layout, &module, Layout::Pms1, Some(present_format)),
            terrain: pipeline(&device, &terrain_layout, &module, Layout::Terrain, Some(present_format)),
        };
        let frame_uniform = uniform(&device, "kernel frame", FRAME_UNIFORM_BYTES);
        let frame_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("kernel frame"),
            layout: &frame_layout,
            entries: &[wgpu::BindGroupEntry { binding: 0, resource: frame_uniform.as_entire_binding() }],
        });
        let sampler = |mode| {
            device.create_sampler(&wgpu::SamplerDescriptor {
                label: Some("kernel sampler"),
                address_mode_u: mode,
                address_mode_v: mode,
                address_mode_w: mode,
                mag_filter: wgpu::FilterMode::Linear,
                min_filter: wgpu::FilterMode::Linear,
                mipmap_filter: wgpu::MipmapFilterMode::Linear,
                anisotropy_clamp: 1,
                ..Default::default()
            })
        };
        let repeat = sampler(wgpu::AddressMode::Repeat);
        let clamp = sampler(wgpu::AddressMode::ClampToEdge);
        let blank = texture(&device, "kernel blank", wgpu::TextureFormat::Rgba8Unorm, 1, 1, wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST);
        queue.write_texture(
            blank.as_image_copy(),
            &[255, 255, 255, 255],
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(4), rows_per_image: Some(1) },
            wgpu::Extent3d { width: 1, height: 1, depth_or_array_layers: 1 },
        );
        let blank_view = blank.create_view(&Default::default());
        let max_buffer = device.limits().max_buffer_size;
        let instance_limit = if max_instance_bytes > 0 { max_instance_bytes.min(max_buffer) } else { max_buffer };
        let cap = instance_capacity(0, instance_limit.max(64 * INSTANCE_BYTES as u64)).unwrap_or(64);
        let instance_buf = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("kernel instances"),
            size: (cap * INSTANCE_BYTES) as u64,
            usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        if let Some(e) = scope.pop().await {
            device.destroy();
            return Err(init_failed(format!("validation: {e}")));
        }
        if let Some(l) = lost.lock().ok().and_then(|l| l.clone()) {
            return Err(init_failed(format!("the device was lost during init: {l}")));
        }

        // The presentation surface: a canvas whose surface renders `present_format`. render resizes it per frame.
        let presenter = match (surface, html_canvas) {
            (Some(s), Some(canvas)) => {
                let caps = s.get_capabilities(&adapter);
                match s.get_default_config(&adapter, width, height) {
                    Some(mut config) if caps.formats.contains(&present_format) && caps.usages.contains(wgpu::TextureUsages::RENDER_ATTACHMENT) => {
                        config.format = present_format;
                        config.usage = wgpu::TextureUsages::RENDER_ATTACHMENT;
                        config.view_formats = vec![];
                        if caps.alpha_modes.contains(&wgpu::CompositeAlphaMode::Opaque) {
                            config.alpha_mode = wgpu::CompositeAlphaMode::Opaque;
                        }
                        s.configure(&device, &config);
                        Some(Presenter { surface: s, canvas, config, depth: None })
                    }
                    _ => {
                        no_surface = format!("the canvas surface cannot render {present_format:?}");
                        None
                    }
                }
            }
            _ => None,
        };

        let info = adapter.get_info();
        let mut named = [info.name.as_str(), info.driver.as_str(), info.driver_info.as_str()]
            .iter()
            .filter(|s| !s.is_empty())
            .copied()
            .collect::<Vec<_>>()
            .join(" ");
        if named.is_empty() {
            named = webgpu_adapter_name(&device);
        }
        Ok(Gpu {
            api,
            adapter: if named.is_empty() { api.to_string() } else { named },
            backend: format!("{:?}", info.backend),
            device,
            queue,
            capture_pipelines,
            present_pipelines,
            material_layout,
            decode_layout,
            frame_group,
            frame_uniform,
            repeat,
            clamp,
            blank,
            blank_view,
            instance_buf,
            instance_cap: cap,
            staging: vec![0; cap * INSTANCE_BYTES],
            capture: None,
            meshes: HashMap::new(),
            textures: HashMap::new(),
            materials: HashMap::new(),
            next_serial: 1,
            presenter,
            no_surface,
            lost,
            errors: Rc::new(RenderErrors::default()),
            pending: false,
            last: Pass::default(),
            limits,
            copy_bytes: 0,
            staged_bytes: 0,
            gles: api == "webgl2",
            instance_limit,
            world: World::new(capacity),
            ledger: Ledger::new(),
        })
    }

    pub fn lost(&self) -> Option<String> {
        device_lost(&self.device, &self.lost)
    }

    fn lost_detail(&self) -> Option<String> {
        self.lost().map(|l| format!("the {} device is lost: {l}", self.api))
    }

    /// Loses the device on purpose: WebGPU `device.destroy()`, WebGL2 `WEBGL_lose_context`. The loss is recorded first,
    /// so `is_lost` is true as soon as this returns, whatever the browser does next.
    pub fn force_loss(&mut self) {
        let forced = if self.api == "webgpu" { FORCED_WEBGPU } else { FORCED_WEBGL2 };
        if let Ok(mut l) = self.lost.lock() {
            l.get_or_insert_with(|| forced.to_string());
        }
        if self.api == "webgpu" {
            self.device.destroy();
        } else if !lose_webgl_context(&self.device) {
            web_sys::console::error_1(&JsValue::from_str("poof kernel: forceLoss: WEBGL_lose_context is not available; the kernel refuses as lost"));
        }
    }

    fn held(&self) -> Held {
        Held {
            meshes: self.meshes.keys().copied().collect::<HashSet<_>>(),
            materials: self.materials.keys().copied().collect::<HashSet<_>>(),
            textures: self.textures.keys().copied().collect::<HashSet<_>>(),
        }
    }

    /// Checks a batch and creates its objects inside validation and out-of-memory scopes, without touching the maps.
    /// Returns the staged batch and the scopes' result; Err is `failed: <detail>`, and then nothing was created.
    pub fn stage_resources(&mut self, b: &ResourceBatch<'_>) -> Result<(StagedResources, ScopeFuture), String> {
        if let Some(l) = self.lost_detail() {
            return Err(format!("failed: {l}"));
        }
        if self.pending {
            return Err("failed: an earlier resource batch is still being created".to_string());
        }
        self.ledger.check(b, &self.held(), Some(&self.limits)).map_err(|(reason, detail)| format!("failed: {reason}: {detail}"))?;
        // A buffer past the device limit would make wgpu abort the instance: refuse it before wgpu sees it.
        let max = self.device.limits().max_buffer_size;
        for (i, c) in b.commands.iter().enumerate() {
            if let ResourceCommand::CreateMesh(m) = c {
                let largest = m.lods.iter().map(|l| l.index_bytes.len()).chain([m.vertices.len()]).max().unwrap_or(0) as u64;
                if largest > max {
                    return Err(format!("failed: command {i}: a mesh buffer of {largest} bytes exceeds max_buffer_size {max}"));
                }
            }
        }
        let oom = self.device.push_error_scope(wgpu::ErrorFilter::OutOfMemory);
        let validation = self.device.push_error_scope(wgpu::ErrorFilter::Validation);
        let mut items = Vec::with_capacity(b.commands.len());
        for c in &b.commands {
            items.push(match c {
                ResourceCommand::CreateMesh(m) => {
                    let made = self.create_mesh(m);
                    Staged::Mesh(m.id, made)
                }
                ResourceCommand::CreateTexture(t) => {
                    let made = self.create_texture(t);
                    Staged::Texture(t.id, made)
                }
                ResourceCommand::CreateMaterial(m) => Staged::Material(m.id, self.create_material(m)),
                ResourceCommand::Release { kind, id } => Staged::Release(*kind, *id),
            });
        }
        // Hand the batch's writes to the device now, inside the batch's error scopes. wgpu keeps every `write_buffer` and
        // `write_texture` as a pending write until the next `Queue::submit`, and the only other submits are in `render`
        // and `capture`. A caller that applies many batches before it draws (a settle) would otherwise leave them all
        // pending: on WebGL2 that is every batch's staging copy held in WebAssembly memory at once, and no GL upload
        // issued until the first frame. One code path for both APIs; on WebGPU it is an empty `GPUQueue.submit`.
        self.queue.submit([]);
        let (v, o) = (validation.pop(), oom.pop());
        self.pending = true;
        Ok((StagedResources { seq: b.seq, items }, Box::pin(async move { (v.await, o.await) })))
    }

    /// Puts a staged batch into use in command order (a create under a held id replaces it, a release drops it; what is
    /// replaced or dropped is destroyed) and advances the seq.
    pub fn commit_resources(&mut self, s: StagedResources) -> u32 {
        self.pending = false;
        for item in s.items {
            match item {
                Staged::Mesh(id, m) => {
                    if let Some(old) = self.meshes.insert(id, m) {
                        old.destroy();
                    }
                }
                Staged::Texture(id, t) => {
                    if let Some(old) = self.textures.insert(id, t) {
                        old.texture.destroy();
                    }
                }
                Staged::Material(id, m) => {
                    if let Some(old) = self.materials.insert(id, m) {
                        old.uniform.destroy();
                    }
                }
                Staged::Release(Kind::Mesh, id) => {
                    if let Some(old) = self.meshes.remove(&id) {
                        old.destroy();
                    }
                }
                Staged::Release(Kind::Texture, id) => {
                    if let Some(old) = self.textures.remove(&id) {
                        old.texture.destroy();
                    }
                }
                Staged::Release(Kind::Material, id) => {
                    if let Some(old) = self.materials.remove(&id) {
                        old.uniform.destroy();
                    }
                }
            }
        }
        self.ledger.commit_seq(s.seq);
        self.ledger.seq()
    }

    /// Frees a staged batch's objects; the maps and the seq never changed.
    pub fn abort_resources(&mut self, s: StagedResources) {
        self.pending = false;
        s.destroy();
    }

    fn create_mesh(&mut self, c: &MeshCommand<'_>) -> GpuMesh {
        let (device, queue, gles) = (&self.device, &self.queue, self.gles);
        let staged = &mut self.staged_bytes;
        let vertex = buffer_with(device, queue, "kernel vertices", c.vertices, wgpu::BufferUsages::VERTEX, gles, staged);
        let lods = c
            .lods
            .iter()
            .map(|l| GpuLod {
                index: buffer_with(device, queue, "kernel indices", l.index_bytes, wgpu::BufferUsages::INDEX, gles, staged),
                format: if c.wide { wgpu::IndexFormat::Uint32 } else { wgpu::IndexFormat::Uint16 },
                parts: l.parts.clone(),
            })
            .collect();
        let decode = (c.layout == Layout::Pms1).then(|| {
            let d = c.decode;
            let values = [d[0], d[1], d[2], 0.0, d[3], d[4], d[5], 0.0, d[6], d[7], d[8], d[9]];
            let mut bytes = [0u8; DECODE_UNIFORM_BYTES as usize];
            for (k, v) in values.iter().enumerate() {
                bytes[k * 4..k * 4 + 4].copy_from_slice(&v.to_le_bytes());
            }
            let buffer = buffer_with(device, queue, "kernel decode", &bytes, wgpu::BufferUsages::UNIFORM, gles, staged);
            let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("kernel decode"),
                layout: &self.decode_layout,
                entries: &[wgpu::BindGroupEntry { binding: 0, resource: buffer.as_entire_binding() }],
            });
            (buffer, group)
        });
        let bytes = c.vertices.len() as u64 + c.lods.iter().map(|l| l.index_bytes.len() as u64).sum::<u64>();
        GpuMesh { layout: c.layout, vertex, lods, decode, bytes }
    }

    fn create_texture(&mut self, c: &TextureCommand<'_>) -> GpuTexture {
        let texture = self.device.create_texture(&wgpu::TextureDescriptor {
            label: Some(c.target.name()),
            size: wgpu::Extent3d { width: c.width, height: c.height, depth_or_array_layers: 1 },
            mip_level_count: c.levels.len() as u32,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: format_of(c.target, c.srgb),
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
            texture_binding_view_dimension: None,
        });
        for (l, data) in c.levels.iter().enumerate() {
            let copy = level_copy(c.target, c.width, c.height, l as u32);
            self.queue.write_texture(
                wgpu::TexelCopyTextureInfo { texture: &texture, mip_level: l as u32, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
                data,
                wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(copy.bytes_per_row), rows_per_image: Some(copy.rows) },
                wgpu::Extent3d { width: copy.width, height: copy.height, depth_or_array_layers: 1 },
            );
            if self.gles {
                self.staged_bytes += data.len() as u64;
            }
        }
        let view = texture.create_view(&Default::default());
        let serial = self.next_serial;
        self.next_serial += 1;
        GpuTexture { texture, view, srgb: c.srgb, bytes: c.levels.iter().map(|l| l.len() as u64).sum(), serial }
    }

    fn create_material(&self, c: &MaterialCommand) -> GpuMaterial {
        GpuMaterial {
            color: c.base_color,
            textures: c.textures,
            uv: c.uv,
            clamp: c.wrap == Wrap::Clamp,
            tint: c.vertex_color == VertexColor::Tint,
            uniform: uniform(&self.device, "kernel material", MATERIAL_UNIFORM_BYTES),
            group: None,
        }
    }

    /// Builds (or keeps) the bind group of material `id` for the textures held now, writing its uniform when rebuilt.
    fn ensure_material_group(&mut self, id: u32) {
        let Some(m) = self.materials.get(&id) else { return };
        let held: Vec<Option<&GpuTexture>> = m.textures.iter().map(|t| if *t == 0 { None } else { self.textures.get(t) }).collect();
        let mut key = [0u64; ROLES];
        for (k, t) in held.iter().enumerate() {
            key[k] = t.map_or(0, |t| t.serial);
        }
        if m.group.as_ref().is_some_and(|(_, k)| *k == key) {
            return;
        }
        let mut flags = if m.tint { 1u32 } else { 0 };
        for (role, tid) in m.textures.iter().enumerate() {
            if *tid == 0 {
                continue;
            }
            flags |= 2 << role;
            if held[role].is_some_and(|t| t.srgb) {
                flags |= 64 << role;
            }
        }
        let mut data = [0u8; MATERIAL_UNIFORM_BYTES as usize];
        for (k, v) in m.uv.iter().enumerate() {
            data[k * 4..k * 4 + 4].copy_from_slice(&v.to_le_bytes());
        }
        data[16..20].copy_from_slice(&flags.to_le_bytes());
        self.queue.write_buffer(&m.uniform, 0, &data);
        let mut entries = vec![wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::Sampler(if m.clamp { &self.clamp } else { &self.repeat }) }];
        for (role, t) in held.iter().enumerate() {
            entries.push(wgpu::BindGroupEntry { binding: role as u32 + 1, resource: wgpu::BindingResource::TextureView(t.map_or(&self.blank_view, |t| &t.view)) });
        }
        entries.push(wgpu::BindGroupEntry { binding: 6, resource: m.uniform.as_entire_binding() });
        let group = self.device.create_bind_group(&wgpu::BindGroupDescriptor { label: Some("kernel material"), layout: &self.material_layout, entries: &entries });
        if let Some(m) = self.materials.get_mut(&id) {
            m.group = Some((group, key));
        }
    }

    /// Grows the instance buffer and its staging to hold `n` instances. Nothing changes unless the new size is known to be
    /// valid: the capacity is computed with checked arithmetic under `instance_limit`, and the staging is reserved
    /// fallibly (an allocation failure would otherwise abort the instance) before the old buffer is replaced.
    fn ensure_instances(&mut self, n: usize) -> Result<(), String> {
        if n <= self.instance_cap {
            return Ok(());
        }
        let cap = instance_capacity(n, self.instance_limit).ok_or_else(|| format!("{n} instances do not fit the instance buffer limit of {} bytes", self.instance_limit))?;
        let bytes = cap * INSTANCE_BYTES; // instance_capacity checked cap * INSTANCE_BYTES <= instance_limit in u64
        let mut staging = Vec::new();
        staging.try_reserve_exact(bytes).map_err(|e| format!("the instance staging of {bytes} bytes could not be allocated: {e}"))?;
        staging.resize(bytes, 0);
        self.instance_buf.destroy();
        self.instance_buf = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("kernel instances"),
            size: bytes as u64,
            usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        self.staging = staging;
        self.instance_cap = cap;
        Ok(())
    }

    /// What the frame draws, or why it cannot be drawn: a frame whose instances would need an instance buffer over the
    /// limit is refused here, before any GPU call, and the executor stays usable for the next frame.
    fn plan_frame(&self, f: &Frame) -> Result<DrawPlan, String> {
        let (meshes, materials, textures) = (&self.meshes, &self.materials, &self.textures);
        let list = f.draw.as_ref().map(|d| (d.handles.as_slice(), d.lods.as_slice()));
        let plan = plan_draw(
            &self.world,
            list,
            |id| meshes.get(&id).map(|m| MeshShape { lods: m.lods.len(), parts: m.lods.first().map_or(0, |l| l.parts.len() / 2) }),
            |id| materials.get(&id).map(|m| material_ready(&m.textures, |t| textures.contains_key(&t))),
        );
        instance_bytes(plan.instances, self.instance_limit)?;
        Ok(plan)
    }

    /// Builds the bind groups the plan needs and uploads its instances and the frame uniform.
    fn upload(&mut self, f: &Frame, plan: &DrawPlan) -> Result<(), String> {
        for g in &plan.groups {
            self.ensure_material_group(g.material);
        }
        self.ensure_instances(plan.instances)?;
        let materials = &self.materials;
        let bytes = pack_instances(&self.world, plan, |id| materials.get(&id).map_or([0; 4], |m| m.color), &mut self.staging);
        if let Some(data) = self.staging.get(..bytes).filter(|d| !d.is_empty()) {
            self.queue.write_buffer(&self.instance_buf, 0, data);
        }
        let mut frame = [0u8; FRAME_UNIFORM_BYTES as usize];
        for (k, v) in f.projection.iter().chain(f.view.iter()).enumerate() {
            frame[k * 4..k * 4 + 4].copy_from_slice(&v.to_le_bytes());
        }
        let role: i32 = f.debug_role.map_or(-1, |r| r as i32);
        frame[128..132].copy_from_slice(&role.to_le_bytes());
        self.queue.write_buffer(&self.frame_uniform, 0, &frame);
        Ok(())
    }

    /// Records the plan's draws into `pass` with `pipelines`; returns what was drawn.
    fn record(&self, pass: &mut wgpu::RenderPass<'_>, plan: &DrawPlan, pipelines: &Pipelines) -> Pass {
        pass.set_bind_group(0, &self.frame_group, &[]);
        let mut current: Option<Layout> = None;
        let mut triangles = 0u64;
        for g in &plan.groups {
            let (Some(mesh), Some(material)) = (self.meshes.get(&g.mesh), self.materials.get(&g.material)) else { continue };
            let Some((group, _)) = material.group.as_ref() else { continue };
            let Some(lod) = mesh.lods.get(g.lod) else { continue };
            let (from, count) = (lod.parts.get(g.part * 2).copied().unwrap_or(0), lod.parts.get(g.part * 2 + 1).copied().unwrap_or(0));
            if current != Some(mesh.layout) {
                pass.set_pipeline(pipelines.of(mesh.layout));
                current = Some(mesh.layout);
            }
            pass.set_bind_group(1, group, &[]);
            if let Some((_, decode)) = &mesh.decode {
                pass.set_bind_group(2, decode, &[]);
            }
            let n = g.rows.len() as u64;
            let start = g.first as u64 * INSTANCE_BYTES as u64;
            pass.set_vertex_buffer(0, mesh.vertex.slice(..));
            pass.set_vertex_buffer(1, self.instance_buf.slice(start..start + n * INSTANCE_BYTES as u64));
            if count > 0 {
                pass.set_index_buffer(lod.index.slice(..), lod.format);
                pass.draw_indexed(from..from + count, 0, 0..g.rows.len() as u32);
            }
            triangles += u64::from(count / 3) * n;
        }
        Pass { draw_calls: plan.groups.len(), triangles, instances: plan.instances, skipped: plan.skipped, ignored: plan.ignored }
    }

    /// Draws colour only to the canvas surface. true when a frame was submitted and presented; otherwise false, and
    /// `stats().lastRenderError` says why, under this frame's number.
    pub fn render(&mut self, f: &Frame) -> bool {
        let issued = self.errors.renders.get() + 1;
        self.errors.renders.set(issued);
        let result = self.present(f, issued);
        let ok = result.is_ok();
        *self.errors.last.borrow_mut() = result.err().map(|e| (f.frame, e));
        ok
    }

    fn present(&mut self, f: &Frame, issued: u64) -> Result<(), String> {
        if let Some(l) = self.lost_detail() {
            return Err(l);
        }
        if self.presenter.is_none() {
            return Err(self.no_surface.clone());
        }
        if let Some(e) = viewport_error(f.width, f.height, self.limits.max_texture_size) {
            return Err(e);
        }
        let plan = self.plan_frame(f)?;
        let (w, h) = (f.width, f.height);
        let device = self.device.clone();
        // The scope opens before the canvas resize, the surface configure, the depth texture and get_current_texture, so
        // an error from any of them reaches lastRenderError (if this call returns early, the guard's drop pops it).
        let validation = self.device.push_error_scope(wgpu::ErrorFilter::Validation);
        let Some(p) = self.presenter.as_mut() else { return Err("no presentation surface".to_string()) };
        if (p.config.width, p.config.height) != (w, h) || p.canvas.width() != w || p.canvas.height() != h {
            p.canvas.set_width(w);
            p.canvas.set_height(h);
            p.config.width = w;
            p.config.height = h;
            p.surface.configure(&device, &p.config);
        }
        if p.depth.as_ref().map(|d| (d.width(), d.height())) != Some((w, h)) {
            if let Some(d) = p.depth.take() {
                d.destroy();
            }
            p.depth = Some(texture(&device, "kernel present depth", DEPTH_FORMAT, w, h, wgpu::TextureUsages::RENDER_ATTACHMENT));
        }
        let out = match p.surface.get_current_texture() {
            wgpu::CurrentSurfaceTexture::Success(t) | wgpu::CurrentSurfaceTexture::Suboptimal(t) => t,
            other => return Err(format!("the canvas surface gave no texture: {}", surface_texture_failure(&other))),
        };
        let Some(zv) = p.depth.as_ref().map(|d| d.create_view(&Default::default())) else { return Err("render's depth buffer is missing".to_string()) };

        self.upload(f, &plan)?;
        let view = out.texture.create_view(&Default::default());
        let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("kernel render") });
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("kernel present pass"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &view,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color { r: 0.0, g: 0.0, b: 0.0, a: 1.0 }), store: wgpu::StoreOp::Store },
            })],
            depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                view: &zv,
                depth_ops: Some(wgpu::Operations { load: wgpu::LoadOp::Clear(1.0), store: wgpu::StoreOp::Discard }),
                stencil_ops: None,
            }),
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });
        let drawn = self.record(&mut pass, &plan, &self.present_pipelines);
        drop(pass);
        self.queue.submit([encoder.finish()]);
        self.queue.present(out);
        self.last = drawn;
        // A validation error surfaces after this call returns: it is kept under this frame's number, and only while no
        // newer render has been issued (a newer one has said what the last render did) and the device is not lost.
        let error = validation.pop();
        let errors = self.errors.clone();
        let (device, lost, frame) = (self.device.clone(), self.lost.clone(), f.frame);
        wasm_bindgen_futures::spawn_local(async move {
            if let Some(e) = error.await {
                if errors.renders.get() == issued && device_lost(&device, &lost).is_none() {
                    *errors.last.borrow_mut() = Some((frame, format!("render: {e}")));
                }
            }
        });
        Ok(())
    }

    /// Records the frame and the readback and submits them. Returns what `Readback::finish` needs.
    pub fn begin_capture(&mut self, f: &Frame) -> Result<Readback, String> {
        if let Some(l) = self.lost_detail() {
            return Err(format!("capture failed: {l}"));
        }
        if let Some(e) = viewport_error(f.width, f.height, self.limits.max_texture_size) {
            return Err(format!("capture failed: {e}"));
        }
        let plan = self.plan_frame(f).map_err(|e| format!("capture failed: {e}"))?;
        let (w, h) = (f.width, f.height);
        let oom = self.device.push_error_scope(wgpu::ErrorFilter::OutOfMemory);
        let validation = self.device.push_error_scope(wgpu::ErrorFilter::Validation);
        if self.capture.as_ref().map(|t| (t.width, t.height)) != Some((w, h)) {
            if let Some(t) = self.capture.take() {
                destroy_targets(&t);
            }
            self.capture = Some(create_targets(&self.device, w, h));
        }
        self.upload(f, &plan).map_err(|e| format!("capture failed: {e}"))?;
        let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("kernel capture") });
        let Some(t) = self.capture.as_ref() else { return Err("capture failed: no targets".to_string()) };
        let (cv, iv, dv, zv) = (
            t.color.create_view(&Default::default()),
            t.ids.create_view(&Default::default()),
            t.depthv.create_view(&Default::default()),
            t.depth.create_view(&Default::default()),
        );
        let attach = |view, clear| {
            Some(wgpu::RenderPassColorAttachment {
                view,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations { load: wgpu::LoadOp::Clear(clear), store: wgpu::StoreOp::Store },
            })
        };
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("kernel capture pass"),
            color_attachments: &[
                attach(&cv, wgpu::Color { r: 0.0, g: 0.0, b: 0.0, a: 1.0 }),
                attach(&iv, wgpu::Color::TRANSPARENT),
                attach(&dv, wgpu::Color { r: 1.0, g: 0.0, b: 0.0, a: 0.0 }),
            ],
            depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                view: &zv,
                depth_ops: Some(wgpu::Operations { load: wgpu::LoadOp::Clear(1.0), store: wgpu::StoreOp::Store }),
                stencil_ops: None,
            }),
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });
        let drawn = self.record(&mut pass, &plan, &self.capture_pipelines);
        drop(pass);
        let (width, height) = (t.width, t.height);
        let row_bytes = row_bytes_of(width);
        let section = u64::from(row_bytes) * u64::from(height);
        let buffer = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("kernel readback"),
            size: section * 3,
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let size = wgpu::Extent3d { width, height, depth_or_array_layers: 1 };
        for (k, tex) in [&t.color, &t.ids, &t.depthv].into_iter().enumerate() {
            encoder.copy_texture_to_buffer(
                tex.as_image_copy(),
                wgpu::TexelCopyBufferInfo {
                    buffer: &buffer,
                    layout: wgpu::TexelCopyBufferLayout { offset: section * k as u64, bytes_per_row: Some(row_bytes), rows_per_image: Some(height) },
                },
                size,
            );
        }
        self.queue.submit([encoder.finish()]);
        self.last = drawn;
        let scopes = (validation.pop(), oom.pop());
        Ok(Readback {
            device: self.device.clone(),
            buffer,
            width,
            height,
            scopes: Box::pin(async move { (scopes.0.await, scopes.1.await) }),
            lost: self.lost.clone(),
            api: self.api,
        })
    }

    /// JSON of ExecutorInfo.
    pub fn info_json(&self) -> String {
        let mut features: Vec<String> = FEATURES.iter().map(|f| crate::json_string(f)).collect();
        features.push(crate::json_string(&format!("wgpu-backend:{}", self.backend)));
        let targets: Vec<String> = self.limits.texture_targets.iter().map(|t| crate::json_string(t.name())).collect();
        format!(
            "{{\"executor\":\"wgpu\",\"api\":{},\"adapter\":{},\"features\":[{}],\"textureTargets\":[{}],\"maxTextureSize\":{}}}",
            crate::json_string(self.api),
            crate::json_string(&self.adapter),
            features.join(","),
            targets.join(","),
            self.limits.max_texture_size
        )
    }

    /// JSON of ExecutorStats (without wasmMemory, which the adapter reads from the instance's memory), with
    /// `lastBatchCopyBytes` and `lastBatchStagedBytes` as the fields `copy_bytes` and `staged_bytes` describe.
    pub fn stats_json(&self) -> String {
        let mesh_gpu: u64 = self.meshes.values().map(|m| m.bytes).sum();
        let texture_gpu: u64 = self.textures.values().map(|t| t.bytes).sum();
        let present = self
            .presenter
            .as_ref()
            .and_then(|p| p.depth.as_ref())
            .map_or(0, |d| u64::from(d.width()) * u64::from(d.height()) * PRESENT_DEPTH_BYTES_PER_PIXEL);
        let capture = self.capture.as_ref().map_or(0, |t| u64::from(t.width) * u64::from(t.height) * CAPTURE_BYTES_PER_PIXEL);
        let error = self.errors.last.borrow().clone();
        format!(
            "{{\"drawCalls\":{},\"triangles\":{},\"instances\":{},\"skippedInstances\":{},\"ignoredHandles\":{},\"resourceBytes\":{{\"meshGpu\":{},\"meshCpu\":0,\"textureGpu\":{},\"textureCpu\":0,\"instanceGpu\":{},\"instanceCpu\":{},\"worldCpu\":{},\"presentTargetsGpu\":{},\"captureTargetsGpu\":{}}},\"appliedRevision\":{},\"appliedResourceSeq\":{},\"lastBatchCopyBytes\":{},\"lastBatchStagedBytes\":{}{}}}",
            self.last.draw_calls,
            self.last.triangles,
            self.last.instances,
            self.last.skipped,
            self.last.ignored,
            mesh_gpu,
            texture_gpu,
            self.instance_cap * INSTANCE_BYTES,
            self.staging.capacity(),
            self.world.bytes(),
            present,
            capture,
            self.world.revision(),
            self.ledger.seq(),
            self.copy_bytes,
            self.staged_bytes,
            error.map_or(String::new(), |(frame, message)| format!(",\"lastRenderError\":{{\"frame\":{frame},\"message\":{}}}", crate::json_string(&message)))
        )
    }

    /// Destroys every GPU object this kernel created and the device, then, on WebGL2, loses the context through
    /// `WEBGL_lose_context` so the browser can reuse its slot (a page creates about a dozen executors in a row).
    pub fn release(&mut self) {
        for m in self.meshes.values() {
            m.destroy();
        }
        for t in self.textures.values() {
            t.texture.destroy();
        }
        for m in self.materials.values() {
            m.uniform.destroy();
        }
        self.meshes.clear();
        self.textures.clear();
        self.materials.clear();
        if let Some(t) = self.capture.take() {
            destroy_targets(&t);
        }
        if let Some(d) = self.presenter.as_mut().and_then(|p| p.depth.take()) {
            d.destroy();
        }
        self.instance_buf.destroy();
        self.frame_uniform.destroy();
        self.blank.destroy();
        self.presenter = None;
        self.device.destroy();
        if self.api == "webgl2" {
            lose_webgl_context(&self.device);
        }
    }
}
