//! The kernel's renderer on wgpu (WebAssembly only). Opaque flat-coloured triangles, instanced by (mesh, material):
//! the model matrix, entity id and colour of each instance are instance-step vertex attributes in one shared
//! buffer; each group is one `draw_indexed` over its own slice of that buffer (no `first_instance`, which WebGL2
//! lacks).
//!
//! `render` draws colour only into the canvas surface (`Rgba8Unorm`), with a `Depth32Float` buffer of its own for the
//! depth test, at the frame's viewport size: the canvas backing store is resized and the surface reconfigured first
//! when they differ. `capture` draws into four offscreen targets created on the first capture: colour `Rgba8Unorm`,
//! entity ids `R32Uint`, depth as a colour `R32Float` (the fragment's `position.z`, so the same readback serves
//! WebGPU and WebGL2, where a depth texture cannot be copied to a buffer), and a `Depth32Float` depth buffer; it copies
//! the three colour targets into one mappable buffer with rows padded to 256 bytes. Both pipelines are created in
//! `Gpu::create`; nothing is compiled in `render` or `capture`. wgpu's uncaptured-error handler is replaced, so a GPU
//! validation error never panics the instance.
//!
//! Resource batches are staged: every buffer of a batch is created inside validation and out-of-memory error scopes
//! and committed only when both come back clean; a mesh whose buffers would exceed `max_buffer_size` is refused
//! before wgpu is called. A loss is remembered and never cleared.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use wasm_bindgen::{JsCast, JsValue};
use wgpu::util::DeviceExt;

use crate::codec::{Frame, ResourceBatch, ResourceCommand};
use crate::readback::{Readback, ScopeFuture};
use crate::world::{mul, pack_instances, plan_draw, DrawPlan, Ledger, World, INSTANCE_BYTES};

const COLOR_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;
const ID_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::R32Uint;
const DEPTHV_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::R32Float;
const DEPTH_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;
/// Bytes per pixel across the four capture targets.
const CAPTURE_BYTES_PER_PIXEL: u64 = 16;
/// Bytes per pixel of render's depth buffer.
const PRESENT_DEPTH_BYTES_PER_PIXEL: u64 = 4;
const UNIFORM_BYTES: u64 = 64;

pub const FEATURES: [&str; 4] = ["opaque-triangles", "flat-color", "instanced", "no-transparency"];

const WGSL: &str = r#"
struct Frame { view_proj: mat4x4<f32> };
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
  out.position = frame.view_proj * mat4x4<f32>(m0, m1, m2, m3) * vec4<f32>(position, 1.0);
  out.color = color;
  out.entity = entity;
  return out;
}

struct FsOut {
  @location(0) color: vec4<f32>,
  @location(1) entity: u32,
  @location(2) depth: f32,
};

@fragment
fn fs(v: VsOut) -> FsOut {
  var out: FsOut;
  out.color = v.color;
  out.entity = v.entity;
  out.depth = v.position.z;
  return out;
}

@fragment
fn fs_present(v: VsOut) -> @location(0) vec4<f32> {
  return v.color;
}
"#;

struct GpuMesh {
    vertex: wgpu::Buffer,
    index: wgpu::Buffer,
    index_count: u32,
    bytes: u64,
}

impl GpuMesh {
    fn destroy(&self) {
        self.vertex.destroy();
        self.index.destroy();
    }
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
}

struct Presenter {
    surface: wgpu::Surface<'static>,
    canvas: web_sys::HtmlCanvasElement,
    config: wgpu::SurfaceConfiguration,
    depth: Option<wgpu::Texture>,
}

/// A resource batch whose buffers exist but are not in use yet: `commit_resources` or `abort_resources` it.
pub struct StagedResources {
    batch: ResourceBatch,
    created: Vec<GpuMesh>,
}

impl StagedResources {
    /// Frees what the batch created (for a kernel released while the batch was pending).
    pub fn destroy(self) {
        for m in &self.created {
            m.destroy();
        }
    }
}

pub struct Gpu {
    pub api: &'static str,
    pub adapter: String,
    pub backend: String,
    device: wgpu::Device,
    queue: wgpu::Queue,
    capture_pipeline: wgpu::RenderPipeline,
    present_pipeline: wgpu::RenderPipeline,
    bind_group: wgpu::BindGroup,
    uniform: wgpu::Buffer,
    instance_buf: wgpu::Buffer,
    instance_cap: usize,
    staging: Vec<u8>,
    capture: Option<Targets>,
    width: u32,
    height: u32,
    meshes: HashMap<u32, GpuMesh>,
    materials: HashMap<u32, [u8; 4]>,
    presenter: Option<Presenter>,
    /// Why there is no presenter, when there is none.
    no_surface: String,
    lost: Arc<Mutex<Option<String>>>,
    last_render_error: Arc<Mutex<Option<String>>>,
    /// A staged resource batch has not been committed or aborted yet.
    pending: bool,
    last: Pass,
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

/// Why the device cannot be used, if it cannot: wgpu's device-lost callback, or, on WebGL2, a lost context, which
/// wgpu 31's GLES backend does not report (its calls on a lost context silently do nothing). The first loss seen is
/// stored, so a context the browser restores later still reads as lost.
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

/// Instances a growing instance buffer holds for `n`: at least 64, a power of two.
fn instance_capacity_for(n: usize) -> usize {
    n.max(1).next_power_of_two().max(64)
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

/// The capture pipeline (colour, ids, depth value) or the present pipeline (colour only), sharing one layout.
fn pipeline(device: &wgpu::Device, layout: &wgpu::PipelineLayout, module: &wgpu::ShaderModule, present: bool) -> wgpu::RenderPipeline {
    let instance_attrs = [
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 0, shader_location: 1 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 16, shader_location: 2 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 32, shader_location: 3 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 48, shader_location: 4 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Unorm8x4, offset: 68, shader_location: 5 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Uint32, offset: 64, shader_location: 6 },
    ];
    let position_attrs = [wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x3, offset: 0, shader_location: 0 }];
    let buffers = [
        Some(wgpu::VertexBufferLayout { array_stride: 12, step_mode: wgpu::VertexStepMode::Vertex, attributes: &position_attrs }),
        Some(wgpu::VertexBufferLayout {
            array_stride: INSTANCE_BYTES as u64,
            step_mode: wgpu::VertexStepMode::Instance,
            attributes: &instance_attrs,
        }),
    ];
    let target = |format| Some(wgpu::ColorTargetState { format, blend: None, write_mask: wgpu::ColorWrites::ALL });
    let capture_targets = [target(COLOR_FORMAT), target(ID_FORMAT), target(DEPTHV_FORMAT)];
    let present_targets = [target(COLOR_FORMAT)];
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(if present { "kernel present" } else { "kernel capture" }),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module,
            entry_point: Some("vs"),
            compilation_options: Default::default(),
            buffers: &buffers,
        },
        primitive: wgpu::PrimitiveState { topology: wgpu::PrimitiveTopology::TriangleList, cull_mode: None, ..Default::default() },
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
    /// Creates the device and both pipelines. Err is `api-unavailable: ...` or `init-failed: ...`.
    pub async fn create(canvas: JsValue, api: &str, width: u32, height: u32, capacity: usize) -> Result<Gpu, String> {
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
            Some(c) => match instance.create_surface(wgpu::SurfaceTarget::Canvas(c)) {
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
        let limits = if api == "webgl2" { wgpu::Limits::downlevel_webgl2_defaults() } else { wgpu::Limits::default() };
        let (device, queue) = adapter
            .request_device(&wgpu::DeviceDescriptor {
                label: Some("poof kernel"),
                required_limits: limits.using_resolution(adapter.limits()),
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

        let scope = device.push_error_scope(wgpu::ErrorFilter::Validation);
        let uniform = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("kernel view-projection"),
            size: UNIFORM_BYTES,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("kernel wgsl"),
            source: wgpu::ShaderSource::Wgsl(WGSL.into()),
        });
        let bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("kernel frame"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("kernel layout"),
            bind_group_layouts: &[Some(&bgl)],
            immediate_size: 0,
        });
        let capture_pipeline = pipeline(&device, &layout, &module, false);
        let present_pipeline = pipeline(&device, &layout, &module, true);
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("kernel frame"),
            layout: &bgl,
            entries: &[wgpu::BindGroupEntry { binding: 0, resource: uniform.as_entire_binding() }],
        });
        let cap = instance_capacity_for(0);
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

        // The presentation surface: a canvas whose surface renders Rgba8Unorm. render resizes it per frame.
        let presenter = match (surface, html_canvas) {
            (Some(s), Some(canvas)) => {
                let caps = s.get_capabilities(&adapter);
                match s.get_default_config(&adapter, width, height) {
                    Some(mut config) if caps.formats.contains(&COLOR_FORMAT) && caps.usages.contains(wgpu::TextureUsages::RENDER_ATTACHMENT) => {
                        config.format = COLOR_FORMAT;
                        config.usage = wgpu::TextureUsages::RENDER_ATTACHMENT;
                        config.view_formats = vec![];
                        s.configure(&device, &config);
                        Some(Presenter { surface: s, canvas, config, depth: None })
                    }
                    _ => {
                        no_surface = "the canvas surface cannot render rgba8unorm".to_string();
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
            capture_pipeline,
            present_pipeline,
            bind_group,
            uniform,
            instance_buf,
            instance_cap: cap,
            staging: vec![0; cap * INSTANCE_BYTES],
            capture: None,
            width,
            height,
            meshes: HashMap::new(),
            materials: HashMap::new(),
            presenter,
            no_surface,
            lost,
            last_render_error: Arc::new(Mutex::new(None)),
            pending: false,
            last: Pass::default(),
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

    /// Checks a batch and creates its buffers inside validation and out-of-memory scopes, without touching the
    /// maps. Returns the staged batch and the scopes' result; Err is `<reason>: <detail>` (seq-gap, unknown-id,
    /// failed), and then nothing was created.
    pub fn stage_resources(&mut self, b: ResourceBatch) -> Result<(StagedResources, ScopeFuture), String> {
        if let Some(l) = self.lost_detail() {
            return Err(format!("failed: {l}"));
        }
        if self.pending {
            return Err("failed: an earlier resource batch is still being created".to_string());
        }
        let held_meshes: Vec<u32> = self.meshes.keys().copied().collect();
        let held_materials: Vec<u32> = self.materials.keys().copied().collect();
        self.ledger.check(&b, &held_meshes, &held_materials).map_err(|(reason, detail)| format!("{reason}: {detail}"))?;
        // A buffer past the device limit would make wgpu abort the instance: refuse it before wgpu sees it.
        let max = self.device.limits().max_buffer_size;
        for (i, c) in b.commands.iter().enumerate() {
            if let ResourceCommand::CreateMesh { positions, indices, .. } = c {
                let largest = (positions.len() as u64).max(indices.len() as u64).saturating_mul(4);
                if largest > max {
                    return Err(format!("failed: command {i}: a mesh buffer of {largest} bytes exceeds max_buffer_size {max}"));
                }
            }
        }
        let oom = self.device.push_error_scope(wgpu::ErrorFilter::OutOfMemory);
        let validation = self.device.push_error_scope(wgpu::ErrorFilter::Validation);
        let created: Vec<GpuMesh> = b
            .commands
            .iter()
            .filter_map(|c| match c {
                ResourceCommand::CreateMesh { positions, indices, .. } => Some(self.create_mesh(positions, indices)),
                _ => None,
            })
            .collect();
        let (v, o) = (validation.pop(), oom.pop());
        self.pending = true;
        Ok((StagedResources { batch: b, created }, Box::pin(async move { (v.await, o.await) })))
    }

    /// Puts a staged batch into use and advances the seq.
    pub fn commit_resources(&mut self, s: StagedResources) -> u32 {
        self.pending = false;
        let mut created = s.created.into_iter();
        for c in &s.batch.commands {
            match c {
                ResourceCommand::CreateMesh { id, .. } => {
                    if let Some(old) = created.next().and_then(|m| self.meshes.insert(*id, m)) {
                        old.destroy();
                    }
                }
                ResourceCommand::CreateMaterial { id, color } => {
                    self.materials.insert(*id, *color);
                }
                ResourceCommand::Release { mesh: true, id } => {
                    if let Some(old) = self.meshes.remove(id) {
                        old.destroy();
                    }
                }
                ResourceCommand::Release { mesh: false, id } => {
                    self.materials.remove(id);
                }
            }
        }
        self.ledger.commit(&s.batch);
        self.ledger.seq()
    }

    /// Frees a staged batch's buffers; the maps and the seq never changed.
    pub fn abort_resources(&mut self, s: StagedResources) {
        self.pending = false;
        s.destroy();
    }

    fn create_mesh(&self, positions: &[f32], indices: &[u32]) -> GpuMesh {
        // A zero-length index buffer is padded to 4 bytes so every mesh has both buffers.
        let pos: Vec<u8> = positions.iter().flat_map(|v| v.to_le_bytes()).collect();
        let idx: Vec<u8> = indices.iter().flat_map(|v| v.to_le_bytes()).chain(std::iter::repeat_n(0, if indices.is_empty() { 4 } else { 0 })).collect();
        let vertex = self.device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("kernel positions"),
            contents: &pos,
            usage: wgpu::BufferUsages::VERTEX,
        });
        let index = self.device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("kernel indices"),
            contents: &idx,
            usage: wgpu::BufferUsages::INDEX,
        });
        GpuMesh { bytes: vertex.size() + index.size(), vertex, index, index_count: u32::try_from(indices.len()).unwrap_or(0) }
    }

    fn ensure_instances(&mut self, n: usize) {
        if n <= self.instance_cap {
            return;
        }
        let cap = instance_capacity_for(n);
        self.instance_buf.destroy();
        self.instance_buf = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("kernel instances"),
            size: (cap * INSTANCE_BYTES) as u64,
            usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        self.staging = vec![0; cap * INSTANCE_BYTES];
        self.instance_cap = cap;
    }

    /// The frame's size: its viewport, or the init size where it is 0, within the device's texture limit.
    fn size_of(&self, f: &Frame) -> (u32, u32) {
        let w = if f.width > 0 { f.width } else { self.width };
        let h = if f.height > 0 { f.height } else { self.height };
        let max = self.device.limits().max_texture_dimension_2d;
        (w.min(max), h.min(max))
    }

    /// Plans the frame and uploads its instances and view-projection.
    fn prepare(&mut self, f: &Frame) -> DrawPlan {
        let meshes = &self.meshes;
        let materials = &self.materials;
        let plan = plan_draw(&self.world, f.draw.as_deref(), |m| meshes.contains_key(&m), |m| materials.get(&m).copied());
        self.ensure_instances(plan.instances);
        let bytes = pack_instances(&self.world, &plan, &mut self.staging);
        if let Some(data) = self.staging.get(..bytes).filter(|d| !d.is_empty()) {
            self.queue.write_buffer(&self.instance_buf, 0, data);
        }
        let vp = mul(&f.projection, &f.view);
        let vp_bytes: Vec<u8> = vp.iter().flat_map(|v| v.to_le_bytes()).collect();
        self.queue.write_buffer(&self.uniform, 0, &vp_bytes);
        plan
    }

    /// Records the plan's draws into `pass` with `pipeline`; returns what was drawn.
    fn record(&self, pass: &mut wgpu::RenderPass<'_>, plan: &DrawPlan, pipeline: &wgpu::RenderPipeline) -> Pass {
        pass.set_pipeline(pipeline);
        pass.set_bind_group(0, &self.bind_group, &[]);
        let mut triangles = 0u64;
        for g in &plan.groups {
            let Some(mesh) = self.meshes.get(&g.mesh) else { continue };
            let n = g.rows.len() as u64;
            let start = g.first as u64 * INSTANCE_BYTES as u64;
            pass.set_vertex_buffer(0, mesh.vertex.slice(..));
            pass.set_vertex_buffer(1, self.instance_buf.slice(start..start + n * INSTANCE_BYTES as u64));
            pass.set_index_buffer(mesh.index.slice(..), wgpu::IndexFormat::Uint32);
            if mesh.index_count > 0 {
                pass.draw_indexed(0..mesh.index_count, 0, 0..g.rows.len() as u32);
            }
            triangles += u64::from(mesh.index_count / 3) * n;
        }
        Pass { draw_calls: plan.groups.len(), triangles, instances: plan.instances, skipped: plan.skipped }
    }

    /// Draws colour only to the canvas surface. Ok when a frame was submitted and presented; Err says why not, and
    /// is kept for `stats().lastRenderError`.
    pub fn render(&mut self, f: &Frame) -> bool {
        let result = self.present(f);
        let ok = result.is_ok();
        if let Ok(mut e) = self.last_render_error.lock() {
            *e = result.err();
        }
        ok
    }

    fn present(&mut self, f: &Frame) -> Result<(), String> {
        if let Some(l) = self.lost_detail() {
            return Err(l);
        }
        let (w, h) = self.size_of(f);
        let device = &self.device;
        let Some(p) = self.presenter.as_mut() else { return Err(self.no_surface.clone()) };
        if (p.config.width, p.config.height) != (w, h) {
            p.canvas.set_width(w);
            p.canvas.set_height(h);
            p.config.width = w;
            p.config.height = h;
            p.surface.configure(device, &p.config);
        }
        if p.depth.as_ref().map(|d| (d.width(), d.height())) != Some((w, h)) {
            if let Some(d) = p.depth.take() {
                d.destroy();
            }
            p.depth = Some(texture(device, "kernel present depth", DEPTH_FORMAT, w, h, wgpu::TextureUsages::RENDER_ATTACHMENT));
        }
        let out = match p.surface.get_current_texture() {
            wgpu::CurrentSurfaceTexture::Success(t) | wgpu::CurrentSurfaceTexture::Suboptimal(t) => t,
            other => return Err(format!("the canvas surface gave no texture: {}", surface_texture_failure(&other))),
        };
        let zv = p.depth.as_ref().map(|d| d.create_view(&Default::default()));
        let Some(zv) = zv else { return Err("render's depth buffer is missing".to_string()) };

        let validation = self.device.push_error_scope(wgpu::ErrorFilter::Validation);
        let plan = self.prepare(f);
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
        let drawn = self.record(&mut pass, &plan, &self.present_pipeline);
        drop(pass);
        self.queue.submit([encoder.finish()]);
        self.queue.present(out);
        self.last = drawn;
        // A validation error surfaces after this call returns: it is remembered for stats().lastRenderError.
        let error = validation.pop();
        let remember = self.last_render_error.clone();
        wasm_bindgen_futures::spawn_local(async move {
            if let Some(e) = error.await {
                if let Ok(mut r) = remember.lock() {
                    *r = Some(format!("render: {e}"));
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
        let oom = self.device.push_error_scope(wgpu::ErrorFilter::OutOfMemory);
        let validation = self.device.push_error_scope(wgpu::ErrorFilter::Validation);
        let (w, h) = self.size_of(f);
        if self.capture.as_ref().map(|t| (t.width, t.height)) != Some((w, h)) {
            if let Some(t) = self.capture.take() {
                destroy_targets(&t);
            }
            self.capture = Some(create_targets(&self.device, w, h));
        }
        let plan = self.prepare(f);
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
        let drawn = self.record(&mut pass, &plan, &self.capture_pipeline);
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
                    layout: wgpu::TexelCopyBufferLayout {
                        offset: section * k as u64,
                        bytes_per_row: Some(row_bytes),
                        rows_per_image: Some(height),
                    },
                },
                size,
            );
        }
        self.queue.submit([encoder.finish()]);
        self.last = drawn;
        let scopes = (validation.pop(), oom.pop());
        Ok(Readback { device: self.device.clone(), buffer, width, height, scopes: Box::pin(async move { (scopes.0.await, scopes.1.await) }), lost: self.lost.clone(), api: self.api })
    }

    pub fn stats_json(&self) -> String {
        let mesh_gpu: u64 = self.meshes.values().map(|m| m.bytes).sum();
        let present = self
            .presenter
            .as_ref()
            .and_then(|p| p.depth.as_ref())
            .map_or(0, |d| u64::from(d.width()) * u64::from(d.height()) * PRESENT_DEPTH_BYTES_PER_PIXEL);
        let capture = self.capture.as_ref().map_or(0, |t| u64::from(t.width) * u64::from(t.height) * CAPTURE_BYTES_PER_PIXEL);
        let error = self.last_render_error.lock().ok().and_then(|e| e.clone());
        format!(
            "{{\"drawCalls\":{},\"triangles\":{},\"instances\":{},\"skippedInstances\":{},\"resourceBytes\":{{\"meshGpu\":{},\"meshCpu\":0,\"instanceGpu\":{},\"instanceCpu\":{},\"worldCpu\":{},\"presentTargetsGpu\":{},\"captureTargetsGpu\":{}}},\"appliedRevision\":{},\"appliedResourceSeq\":{}{}}}",
            self.last.draw_calls,
            self.last.triangles,
            self.last.instances,
            self.last.skipped,
            mesh_gpu,
            self.instance_cap * INSTANCE_BYTES,
            self.staging.capacity(),
            self.world.bytes(),
            present,
            capture,
            self.world.revision(),
            self.ledger.seq(),
            error.map_or(String::new(), |e| format!(",\"lastRenderError\":{}", crate::json_string(&e)))
        )
    }

    /// Destroys every GPU object this kernel created, the device last.
    pub fn release(&mut self) {
        for m in self.meshes.values() {
            m.destroy();
        }
        self.meshes.clear();
        self.materials.clear();
        if let Some(t) = self.capture.take() {
            destroy_targets(&t);
        }
        if let Some(d) = self.presenter.as_mut().and_then(|p| p.depth.take()) {
            d.destroy();
        }
        self.instance_buf.destroy();
        self.uniform.destroy();
        self.presenter = None;
        self.device.destroy();
    }
}
