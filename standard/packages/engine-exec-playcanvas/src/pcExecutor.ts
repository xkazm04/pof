/**
 * PlayCanvas Engine behind the render boundary. Poof decides what is drawn (`planDraw`); PlayCanvas's forward
 * renderer draws it, on a WebglGraphicsDevice or a WebgpuGraphicsDevice.
 *
 * What carries it (all public PlayCanvas API; the one internal read is in `pcShim.ts`):
 *  - an `AppBase` with only the camera component system: PlayCanvas renders a layer through a CameraComponent,
 *    and a CameraComponent needs an application. `autoRender` is false, `start()` is never called, so no tick loop
 *    runs and nothing advances time: each `render` / `capture` calls `app.render()` once per pass (through `pcShim.renderFrame`: it is `@ignore`);
 *  - one camera entity, re-pointed between passes (target, layer, clear colour); gamma GAMMA_NONE, tone mapping
 *    TONEMAP_NONE, frustum culling off; its own matrices are unused (see `shaders.ts`);
 *  - two layers in a composition of their own: the colour layer and the id layer;
 *  - per (mesh part, material) draw group: one GraphNode, one instance VertexBuffer, and two MeshInstances sharing
 *    them (colour material in the colour layer, the id material in the id layer), hardware-instanced with
 *    `setInstancing`, so each group is one draw call per pass;
 *  - per resource: one PlayCanvas Mesh per part of LOD 0 (`setPositions` / `setIndices` / `update`), and a
 *    ShaderMaterial per material.
 *
 * Boundary version 2, phase 1a drawing (`boundary-v1-drawing`, until its own task): float positions from
 * `positionsOf`, LOD 0 only, one Mesh per part (a MeshInstance draws its whole Mesh, so a part needs a Mesh of its
 * own; each copies the positions, and the bytes count that); `createTexture` answers `failed`; colour is the
 * material's base colour, flat.
 *
 * `render` draws the colour pass into the canvas back buffer (with its depth buffer) at `f.viewport` size: the canvas
 * backing store is resized first when it differs, and PlayCanvas rebuilds its back buffer from the canvas size.
 * `capture` draws the colour pass into an RGBA8 target, then the id pass into an RGBA32U target, and reads both
 * back (`targets.ts`); the targets are made on the first capture.
 *
 * Resource batches are staged (`stageResources`): every Mesh and ShaderMaterial of a batch is built before any is
 * put in use, under a GL error check (WebGL2) or validation and out-of-memory error scopes (WebGPU), so `failed`
 * changes nothing. A loss is remembered: PlayCanvas restores a lost WebGL2 device by itself, but this executor
 * stays lost until `destroy` and `init`.
 */
import {
  AppBase, AppOptions, BUFFER_DYNAMIC, CULLFACE_NONE, CameraComponentSystem, Color, Entity, FUNC_LESS, GAMMA_NONE, GraphNode,
  Layer, LayerComposition, Mesh, MeshInstance, SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR13, SEMANTIC_ATTR14,
  SEMANTIC_ATTR15, SORTMODE_NONE, ShaderMaterial, TONEMAP_NONE, TYPE_FLOAT32, TYPE_UINT32, VertexBuffer, VertexFormat,
  WebglGraphicsDevice, WebgpuGraphicsDevice, version,
} from 'playcanvas';
import type { CameraComponent, GraphicsDevice, RenderTarget, ScopeId } from 'playcanvas';
import {
  BUSY_DETAIL, DEFAULT_EXECUTOR_CAPACITY, createRenderWorld, createResourceLedger, materialReady, notInitialised, planDraw, positionsOf,
  stageResources,
} from '@pof-std/engine-render3d';
import type {
  Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld, ResourceBatch, ResourceLedger,
  ResourceResult, Rgba,
} from '@pof-std/engine-render3d';
import { layerForwardDrawCalls, loseWebglContext, renderFrame, trackedGpuBytes, webgpuDeviceOf } from './pcShim.ts';
import { COLOR_ATTRIBUTES, COLOR_GLSL, COLOR_WGSL, ID_ATTRIBUTES, ID_GLSL, ID_WGSL } from './shaders.ts';
import { DEPTH_ONE_BITS, createTargets, destroyTargets, readTargets, unpack, type Targets } from './targets.ts';

const FEATURES = ['opaque-triangles', 'flat-color', 'instanced', 'no-transparency', 'boundary-v1-drawing', `playcanvas@${version}`];
const NO_TEXTURES = 'textures are not supported yet';
/** Per instance: model matrix (16 f32) + entity id (u32). */
const INSTANCE_FLOATS = 17;
const INSTANCE_BYTES = INSTANCE_FLOATS * 4;
/** Bytes per pixel of the capture textures: RGBA8 colour, RGBA32U ids, a depth texture (stored as 4). */
const CAPTURE_BYTES_PER_PIXEL = 4 + 16 + 4;
/** Bytes per pixel of the back buffer's depth (24-bit, stored as 4). */
const PRESENT_DEPTH_BYTES_PER_PIXEL = 4;
/** A WebGPU device that has not appeared by then is reported as init-failed rather than awaited forever. */
const DEVICE_TIMEOUT_MS = 20_000;

const DRAW_COUNTER_UNAVAILABLE = 'PlayCanvas draw-call counter is unavailable; this executor is pinned to playcanvas 2.25.0';

const CLEAR_COLOUR = new Color(0, 0, 0, 1);
const CLEAR_IDS = new Color(0, DEPTH_ONE_BITS, 0, 0);

/** One part of LOD 0 as a PlayCanvas Mesh. */
interface PcPart { mesh: Mesh; triangles: number }
interface PcMesh { parts: PcPart[] }
interface PcMaterial { rgba: Rgba; color: Float32Array; material: ShaderMaterial; textures: readonly number[] }
interface Group { node: GraphNode; vb: VertexBuffer; capacity: number; colour: MeshInstance; id: MeshInstance }

interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number }

interface Gpu {
  api: 'webgl2' | 'webgpu';
  device: GraphicsDevice;
  canvas: HTMLCanvasElement;
  /** The WebGL2 context this executor made and handed PlayCanvas (WebGL2 only): its error flag is checked. */
  gl?: WebGL2RenderingContext;
  app: AppBase;
  camera: CameraComponent;
  colourLayer: Layer;
  idLayer: Layer;
  idMaterial: ShaderMaterial;
  instanceFormat: VertexFormat;
  viewProj: ScopeId;
  /** Set once the device is lost and never cleared, even when PlayCanvas restores the device. */
  lost?: string;
  /** Rejects when the device is lost; raced against every readback so none can hang. */
  lostRejection: Promise<never>;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** out = a * b, column-major 4x4. */
function mul(out: Float32Array, a: ArrayLike<number>, b: ArrayLike<number>): void {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
}

const capacityFor = (n: number): number => Math.max(16, 1 << Math.ceil(Math.log2(Math.max(n, 1))));

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} did not settle within ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

function shaderMaterial(name: string, glsl: { vertex: string; fragment: string }, wgsl: { vertex: string; fragment: string },
  attributes: Record<string, string>, outputType?: string): ShaderMaterial {
  const m = new ShaderMaterial({
    uniqueName: name, attributes, vertexGLSL: glsl.vertex, fragmentGLSL: glsl.fragment, vertexWGSL: wgsl.vertex,
    fragmentWGSL: wgsl.fragment, ...(outputType ? { fragmentOutputTypes: outputType } : {}),
  });
  m.cull = CULLFACE_NONE;
  m.depthFunc = FUNC_LESS; // as every executor: the first opaque fragment at a depth wins
  m.depthWrite = true;
  m.depthTest = true;
  m.update();
  return m;
}

export function createPlayCanvasExecutor(): Executor {
  let world: RenderWorld | undefined;
  let ledger: ResourceLedger = createResourceLedger();
  const meshes = new Map<number, PcMesh>();
  const materials = new Map<number, PcMaterial>();
  /** Never filled while textures are not supported; the presence rule reads it. */
  const textures = new Map<number, never>();
  /** Draw groups by mesh part, then material. Kept across frames; an unused group draws zero instances. */
  const groups = new Map<PcPart, Map<PcMaterial, Group>>();
  let gpu: Gpu | undefined;
  let targets: Targets | undefined;
  let last: Pass = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
  let lastRenderError: { frame: number; message: string } | undefined;
  let applying = false;
  const viewProj = new Float32Array(16);

  const live = (): Gpu => {
    if (!gpu || !world) throw notInitialised();
    return gpu;
  };

  function destroyGroup(g: Gpu, group: Group): void {
    g.colourLayer.removeMeshInstances([group.colour]);
    g.idLayer.removeMeshInstances([group.id]);
    group.colour.destroy();
    group.id.destroy();
    group.vb.destroy();
    group.node.destroy();
  }

  function releaseMesh(g: Gpu, m: PcMesh): void {
    for (const p of m.parts) {
      for (const group of groups.get(p)?.values() ?? []) destroyGroup(g, group);
      groups.delete(p);
      p.mesh.decRefCount();
      p.mesh.destroy();
    }
  }

  function releaseMaterial(g: Gpu, m: PcMaterial): void {
    for (const byMaterial of groups.values()) {
      const group = byMaterial.get(m);
      if (group) {
        destroyGroup(g, group);
        byMaterial.delete(m);
      }
    }
    m.material.destroy();
  }

  function makeInstanceBuffer(g: Gpu, capacity: number): VertexBuffer {
    return new VertexBuffer(g.device, g.instanceFormat, capacity, { usage: BUFFER_DYNAMIC });
  }

  function groupFor(g: Gpu, mesh: PcPart, material: PcMaterial, n: number): Group {
    let byMaterial = groups.get(mesh);
    if (!byMaterial) groups.set(mesh, (byMaterial = new Map()));
    let group = byMaterial.get(material);
    if (!group) {
      const capacity = capacityFor(n);
      const node = new GraphNode('poof-draw-group');
      const vb = makeInstanceBuffer(g, capacity);
      const colour = new MeshInstance(mesh.mesh, material.material, node);
      const id = new MeshInstance(mesh.mesh, g.idMaterial, node);
      for (const mi of [colour, id]) {
        mi.setInstancing(vb, false);
        mi.castShadows = false;
        mi.receiveShadows = false;
      }
      g.colourLayer.addMeshInstances([colour]);
      g.idLayer.addMeshInstances([id]);
      group = { node, vb, capacity, colour, id };
      byMaterial.set(material, group);
    } else if (n > group.capacity) {
      const capacity = capacityFor(n);
      const vb = makeInstanceBuffer(g, capacity);
      group.colour.setInstancing(vb, false);
      group.id.setInstancing(vb, false);
      group.vb.destroy();
      group.vb = vb;
      group.capacity = capacity;
    }
    return group;
  }

  /** Decides what this frame draws, fills the instance buffers and sets the camera uniform. */
  function prepare(g: Gpu, w: RenderWorld, f: FrameRequest): Omit<Pass, 'drawCalls'> {
    const v = w.view();
    const plan = planDraw(v, f, (id) => {
      const m = meshes.get(id);
      return m && { mesh: m, lods: 1, parts: m.parts.length };
    }, (id) => {
      const m = materials.get(id);
      return m && { material: m, ready: materialReady(m.textures, textures) };
    });
    const used = new Set<Group>();
    let triangles = 0;
    for (const dg of plan.groups) {
      const n = dg.rows.length;
      const part = dg.mesh.parts[dg.part];
      const group = groupFor(g, part, dg.material, n);
      const storage = group.vb.lock();
      const buf = ArrayBuffer.isView(storage) ? storage.buffer : storage;
      const f32 = new Float32Array(buf);
      const u32 = new Uint32Array(buf);
      dg.rows.forEach((r, i) => {
        const o = i * INSTANCE_FLOATS;
        f32.set(v.transforms.subarray(r * 16, r * 16 + 16), o);
        u32[o + 16] = v.entityIds[r];
      });
      group.vb.unlock(0, n * INSTANCE_BYTES);
      group.colour.instancingCount = n;
      group.id.instancingCount = n;
      used.add(group);
      triangles += part.triangles * n;
    }
    for (const byMaterial of groups.values()) {
      for (const group of byMaterial.values()) {
        if (!used.has(group)) {
          group.colour.instancingCount = 0;
          group.id.instancingCount = 0;
        }
      }
    }
    mul(viewProj, f.projection, f.view);
    g.viewProj.setValue(viewProj);
    return { triangles, instances: plan.instances, skipped: plan.skipped, ignored: plan.ignored };
  }

  /** Points the one camera at a target (null: the canvas back buffer) and a layer, changing only what differs. */
  function aim(g: Gpu, target: RenderTarget | null, layer: Layer, clear: Color): void {
    const cam = g.camera;
    if (cam.renderTarget !== target) cam.renderTarget = target;
    if (cam.layers.length !== 1 || cam.layers[0] !== layer.id) cam.layers = [layer.id];
    if (!cam.clearColor.equals(clear)) cam.clearColor = clear;
  }

  /** One colour pass through PlayCanvas; returns its stats with the draw calls PlayCanvas counted. */
  function colourPass(g: Gpu, w: RenderWorld, f: FrameRequest, target: RenderTarget | null): Pass {
    const pass = prepare(g, w, f);
    aim(g, target, g.colourLayer, CLEAR_COLOUR);
    renderFrame(g.app);
    // PlayCanvas's own count of this layer's draws. init refused to start without it, so it is never guessed.
    const drawCalls = layerForwardDrawCalls(g.colourLayer);
    if (drawCalls === undefined) throw new Error(DRAW_COUNTER_UNAVAILABLE);
    return { ...pass, drawCalls };
  }

  function releaseAll(): void {
    const g = gpu;
    if (g) {
      for (const m of meshes.values()) releaseMesh(g, m);
      for (const m of materials.values()) releaseMaterial(g, m);
      if (targets) destroyTargets(targets);
      g.idMaterial.destroy();
      try {
        g.app.destroy(); // destroys the scene, the renderer and the graphics device
      } catch {
        // A device already torn down by a loss leaves nothing more to free here.
      }
    }
    meshes.clear();
    materials.clear();
    groups.clear();
    targets = undefined;
    gpu = undefined;
    world = undefined;
    ledger = createResourceLedger();
    lastRenderError = undefined;
  }

  function resourceBytes(g: Gpu, w: RenderWorld): ExecutorStats['resourceBytes'] {
    let meshGpu = 0;
    let meshCpu = 0;
    for (const m of meshes.values()) {
      for (const p of m.parts) {
        const vb = p.mesh.vertexBuffer;
        const ib = p.mesh.indexBuffer[0];
        meshGpu += (vb?.numBytes ?? 0) + (ib?.numBytes ?? 0);
        meshCpu += (vb?.storage?.byteLength ?? 0) + (ib?.storage?.byteLength ?? 0);
      }
    }
    let instanceGpu = 0;
    let instanceCpu = 0;
    for (const byMaterial of groups.values()) {
      for (const group of byMaterial.values()) {
        instanceGpu += group.vb.numBytes;
        instanceCpu += group.vb.storage?.byteLength ?? 0;
      }
    }
    // PlayCanvas's own tracked total for this executor's device (see SHIM_CALLS): omitted when it cannot be read.
    const libraryGpu = trackedGpuBytes(g.device);
    return {
      meshGpu, meshCpu, instanceGpu, instanceCpu, worldCpu: w.byteLength(),
      presentTargetsGpu: g.canvas.width * g.canvas.height * PRESENT_DEPTH_BYTES_PER_PIXEL,
      captureTargetsGpu: targets ? targets.width * targets.height * CAPTURE_BYTES_PER_PIXEL : 0,
      ...(libraryGpu === undefined ? {} : { libraryGpu }),
    };
  }

  async function createDevice(o: ExecutorInit, canvas: HTMLCanvasElement):
    Promise<{ ok: true; device: GraphicsDevice; adapter: string; gl?: WebGL2RenderingContext } | { ok: false; result: InitResult }> {
    const unavailable = (detail: string) => ({ ok: false as const, result: { ok: false as const, reason: 'api-unavailable' as const, detail } });
    const failed = (detail: string) => ({ ok: false as const, result: { ok: false as const, reason: 'init-failed' as const, detail } });
    if (o.api === 'webgl2') {
      // The context is made here, with no antialiasing, so PlayCanvas cannot pick another; it is then handed in.
      let gl: WebGL2RenderingContext | null;
      try {
        gl = canvas.getContext('webgl2', {
          alpha: true, antialias: false, depth: true, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false,
          powerPreference: 'high-performance',
        }) as WebGL2RenderingContext | null;
      } catch (e) {
        return failed(`asking the canvas for a WebGL2 context threw: ${message(e)}`);
      }
      if (!gl) return unavailable('the canvas gave no WebGL2 context');
      try {
        const device = new WebglGraphicsDevice(canvas, { gl, antialias: false, alpha: true, depth: true, stencil: false });
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null;
        return { ok: true, device, gl, adapter: typeof renderer === 'string' && renderer !== '' ? renderer : 'webgl2' };
      } catch (e) {
        return failed(`PlayCanvas WebglGraphicsDevice failed on the WebGL2 context: ${message(e)}`);
      }
    }
    const gpuApi = typeof navigator === 'undefined' ? undefined : (navigator as Partial<Navigator>).gpu;
    if (!gpuApi) return unavailable('navigator.gpu is missing: this browser exposes no WebGPU');
    let probe: GPUAdapter | null;
    try {
      probe = await gpuApi.requestAdapter({ powerPreference: 'high-performance' });
    } catch (e) {
      return failed(`navigator.gpu.requestAdapter threw: ${message(e)}`);
    }
    if (!probe) return unavailable('navigator.gpu.requestAdapter returned no adapter');
    const ai = probe.info as GPUAdapterInfo | undefined;
    const named = ai ? (ai.description || [ai.vendor, ai.architecture, ai.device].filter((s) => s !== '').join(' ')) : '';
    let device: WebgpuGraphicsDevice | undefined;
    try {
      device = new WebgpuGraphicsDevice(canvas, {
        antialias: false, alpha: true, depth: true, stencil: false, powerPreference: 'high-performance',
      });
      // No glslang / twgsl URLs: every shader here comes with WGSL, so PlayCanvas needs no GLSL transpiler.
      await withTimeout(device.initWebGpu(undefined, undefined), DEVICE_TIMEOUT_MS, 'PlayCanvas WebgpuGraphicsDevice.initWebGpu');
    } catch (e) {
      try {
        device?.destroy();
      } catch {
        // nothing more to free
      }
      return failed(`PlayCanvas could not create its WebGPU device: ${message(e)}`);
    }
    return { ok: true, device, adapter: named !== '' ? named : 'webgpu' };
  }

  /** Builds everything on `device`; on any failure it frees what it made, the device included, and rethrows. */
  function build(api: 'webgl2' | 'webgpu', device: GraphicsDevice, canvas: HTMLCanvasElement, gl: WebGL2RenderingContext | undefined): Gpu {
    let app: AppBase | undefined;
    try {
      app = new AppBase(canvas);
      return assemble(api, device, app, canvas, gl);
    } catch (e) {
      try {
        if (app) app.destroy(); // destroys the device with it
        else device.destroy();
      } catch {
        // a half-initialised application may not tear down cleanly; nothing else holds it
      }
      throw e;
    }
  }

  function assemble(api: 'webgl2' | 'webgpu', device: GraphicsDevice, app: AppBase, canvas: HTMLCanvasElement, gl: WebGL2RenderingContext | undefined): Gpu {
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [CameraComponentSystem];
    options.resourceHandlers = [];
    options.devtools = false;
    app.init(options);
    app.autoRender = false;

    const colourLayer = new Layer({ name: 'poof-colour', opaqueSortMode: SORTMODE_NONE });
    const idLayer = new Layer({ name: 'poof-ids', opaqueSortMode: SORTMODE_NONE });
    const composition = new LayerComposition('poof');
    composition.pushOpaque(colourLayer);
    composition.pushOpaque(idLayer);
    app.scene.layers = composition;

    const cameraEntity = new Entity('poof-camera', app);
    const camera = cameraEntity.addComponent('camera', {
      layers: [colourLayer.id], clearColor: CLEAR_COLOUR, clearColorBuffer: true, clearDepthBuffer: true,
      clearStencilBuffer: false, gammaCorrection: GAMMA_NONE, toneMapping: TONEMAP_NONE, frustumCulling: false,
    }) as CameraComponent | null;
    if (!camera) throw new Error('the camera component system did not add a camera');
    app.root.addChild(cameraEntity);

    const instanceFormat = new VertexFormat(device, [
      { semantic: SEMANTIC_ATTR11, components: 4, type: TYPE_FLOAT32 },
      { semantic: SEMANTIC_ATTR12, components: 4, type: TYPE_FLOAT32 },
      { semantic: SEMANTIC_ATTR13, components: 4, type: TYPE_FLOAT32 },
      { semantic: SEMANTIC_ATTR14, components: 4, type: TYPE_FLOAT32 },
      { semantic: SEMANTIC_ATTR15, components: 1, type: TYPE_UINT32, asInt: true },
    ]);
    if (instanceFormat.size !== INSTANCE_BYTES) throw new Error(`instance vertex format is ${instanceFormat.size} bytes, expected ${INSTANCE_BYTES}`);

    const idMaterial = shaderMaterial('poof-ids', ID_GLSL, ID_WGSL, ID_ATTRIBUTES, 'uvec4');
    const g: Gpu = {
      api, device, canvas, ...(gl ? { gl } : {}), app, camera, colourLayer, idLayer, idMaterial, instanceFormat,
      viewProj: device.scope.resolve('poof_viewProj'),
      lostRejection: new Promise<never>(() => {}),
    };
    g.lostRejection = new Promise<never>((_, reject) => {
      device.on('devicelost', () => {
        g.lost ??= `the ${api === 'webgpu' ? 'WebGPU device' : 'WebGL2 context'} was lost`;
        reject(new Error(g.lost));
      });
    });
    g.lostRejection.catch(() => {}); // observed by capture's race; this only keeps an unraced loss from being unhandled
    return g;
  }

  /** The loss, remembered from the first time it is seen (PlayCanvas may restore the device; this does not forget). */
  function lostNow(g: Gpu): string | undefined {
    if (g.lost === undefined && (g.device.contextLost || g.gl?.isContextLost())) g.lost = 'the graphics context is lost';
    return g.lost;
  }

  /** Drops errors left by earlier calls, so the next getError speaks for what follows. Bounded. */
  function drainGlErrors(gl: WebGL2RenderingContext | undefined): void {
    if (gl) for (let i = 0; i < 16 && gl.getError() !== gl.NO_ERROR; i++);
  }

  const notDrawn = (frame: number, why: string): { drawn: boolean } => {
    lastRenderError = { frame, message: why };
    return { drawn: false };
  };

  /** One PlayCanvas Mesh holding all of LOD 0's positions and one part's indices. */
  function partMesh(g: Gpu, positions: Float32Array, indices: Uint32Array): PcPart {
    const mesh = new Mesh(g.device);
    try {
      // Copies, so PlayCanvas never holds a view into the caller's batch buffer.
      mesh.setPositions(new Float32Array(positions));
      mesh.setIndices(indices);
      mesh.update();
    } catch (e) {
      mesh.destroy();
      throw e;
    }
    mesh.incRefCount(); // this executor's own reference: destroying a draw group must not destroy the mesh
    return { mesh, triangles: indices.length / 3 };
  }

  async function apply(g: Gpu, b: ResourceBatch): Promise<ResourceResult> {
    const lost = lostNow(g);
    if (lost) return { ok: false, reason: 'failed', detail: lost };
    // Seq, the command rules and every release are checked before anything is created.
    const checked = ledger.check(b, { mesh: meshes.keys(), material: materials.keys(), texture: textures.keys() }, { maxTextureSize: g.device.maxTextureSize });
    if (!checked.ok) return checked;
    if (checked.commands.some((c) => c.op === 'createTexture')) return { ok: false, reason: 'failed', detail: NO_TEXTURES };
    const gpuDevice = g.api === 'webgpu' ? webgpuDeviceOf(g.device) : undefined;
    drainGlErrors(g.gl);
    gpuDevice?.pushErrorScope('out-of-memory');
    gpuDevice?.pushErrorScope('validation');
    const staged = stageResources(checked.commands, { meshes, materials, textures }, {
      createMesh: (c) => {
        const positions = positionsOf(c);
        const { indices, parts } = c.lods[0];
        const made: PcPart[] = [];
        try {
          for (let p = 0; p < parts.length / 2; p++) made.push(partMesh(g, positions, Uint32Array.from(indices.subarray(parts[p * 2], parts[p * 2] + parts[p * 2 + 1]))));
        } catch (e) {
          releaseMesh(g, { parts: made });
          throw e;
        }
        return { parts: made };
      },
      createMaterial: (c) => {
        const rgba: Rgba = [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]];
        const color = Float32Array.of(rgba[0] / 255, rgba[1] / 255, rgba[2] / 255, rgba[3] / 255);
        const material = shaderMaterial('poof-color', COLOR_GLSL, COLOR_WGSL, COLOR_ATTRIBUTES);
        material.setParameter('poof_color', color);
        return { rgba, color, material, textures: [...c.textures] };
      },
      createTexture: (): never => {
        throw new Error(NO_TEXTURES);
      },
      destroyMesh: (m) => releaseMesh(g, m),
      destroyMaterial: (m) => releaseMaterial(g, m),
      destroyTexture: () => {},
    });
    let gpuError: string | undefined;
    if (gpuDevice) {
      try {
        const errors = await Promise.race([Promise.all([gpuDevice.popErrorScope(), gpuDevice.popErrorScope()]), g.lostRejection]);
        gpuError = errors.find((e) => e !== null)?.message;
      } catch {
        // lost while waiting: reported below
      }
    } else if (g.gl) {
      const error = g.gl.getError();
      if (error !== g.gl.NO_ERROR) gpuError = `GL error 0x${error.toString(16)}`;
    }
    if (!staged.ok) return { ok: false, reason: 'failed', detail: lostNow(g) ?? `PlayCanvas failed to build a resource: ${staged.detail}` };
    const lostAfter = lostNow(g);
    if (lostAfter || gpuError !== undefined) {
      staged.staged.abort();
      return { ok: false, reason: 'failed', detail: lostAfter ?? `a GPU error while PlayCanvas built the batch: ${gpuError}` };
    }
    staged.staged.commit();
    ledger.commit(b);
    return { ok: true, seq: ledger.seq() };
  }

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      if (gpu) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      const unavailable = (detail: string): InitResult => ({ ok: false, reason: 'api-unavailable', detail });
      if (o.api !== 'webgl2' && o.api !== 'webgpu') return unavailable(`playcanvas draws api 'webgl2' and 'webgpu', not '${o.api}'`);
      if (!(o.width > 0 && o.height > 0)) return { ok: false, reason: 'init-failed', detail: 'width and height must be positive' };
      if (!o.canvas) return unavailable(`no canvas was given, so PlayCanvas has no ${o.api === 'webgpu' ? 'WebGPU' : 'WebGL2'} surface to draw with`);
      let nextWorld: RenderWorld;
      try {
        nextWorld = createRenderWorld(o.capacity ?? DEFAULT_EXECUTOR_CAPACITY);
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `capacity: ${message(e)}` };
      }
      const canvas = o.canvas as HTMLCanvasElement;
      let made: Awaited<ReturnType<typeof createDevice>>;
      try {
        made = await createDevice(o, canvas);
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `creating the graphics device threw: ${message(e)}` };
      }
      if (!made.ok) return made.result;
      let g: Gpu;
      try {
        g = build(o.api, made.device, canvas, made.gl);
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `PlayCanvas setup failed: ${message(e)}` };
      }
      // stats().drawCalls is PlayCanvas's own measured count: without it this executor does not start.
      if (layerForwardDrawCalls(g.colourLayer) === undefined) {
        gpu = g;
        releaseAll();
        return { ok: false, reason: 'init-failed', detail: DRAW_COUNTER_UNAVAILABLE };
      }
      gpu = g;
      world = nextWorld;
      ledger = createResourceLedger();
      lastRenderError = undefined;
      applying = false;
      last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
      const info: ExecutorInfo = {
        executor: 'playcanvas', api: o.api, adapter: made.adapter, features: [...FEATURES], textureTargets: ['rgba8'], maxTextureSize: g.device.maxTextureSize,
      };
      return { ok: true, info };
    },

    async applyResources(b: ResourceBatch): Promise<ResourceResult> {
      const g = live();
      if (applying) return { ok: false, reason: 'busy', detail: BUSY_DETAIL };
      applying = true;
      try {
        // Settle one microtask later at least, so a call made before this one returns sees it pending.
        await Promise.resolve();
        return await apply(g, b);
      } finally {
        applying = false;
      }
    },

    applyWorld: (b) => {
      live();
      return world!.apply(b);
    },

    render(f: FrameRequest) {
      const g = live();
      const lost = lostNow(g);
      if (lost) return notDrawn(f.frame, lost);
      const w = f.viewport.width > 0 ? f.viewport.width : g.canvas.width;
      const h = f.viewport.height > 0 ? f.viewport.height : g.canvas.height;
      // PlayCanvas sizes its back buffer from the canvas (GraphicsDevice#width is canvas.width).
      if (g.canvas.width !== w) g.canvas.width = w;
      if (g.canvas.height !== h) g.canvas.height = h;
      const gpuDevice = g.api === 'webgpu' ? webgpuDeviceOf(g.device) : undefined;
      drainGlErrors(g.gl);
      gpuDevice?.pushErrorScope('validation');
      try {
        last = colourPass(g, world!, f, null);
      } catch (e) {
        gpuDevice?.popErrorScope().catch(() => {});
        return notDrawn(f.frame, `PlayCanvas failed to draw the frame: ${message(e)}`);
      }
      // A WebGPU validation error surfaces after this call returns: it is remembered for stats().lastRenderError, under
      // the number of the frame that was submitted.
      const submitted = f.frame;
      gpuDevice?.popErrorScope().then((e) => {
        if (e) lastRenderError = { frame: submitted, message: `render: ${e.message}` };
      }, () => {});
      const lostAfter = lostNow(g);
      if (lostAfter) return notDrawn(f.frame, lostAfter);
      const error = g.gl ? g.gl.getError() : 0;
      if (g.gl && error !== g.gl.NO_ERROR) return notDrawn(f.frame, `GL error 0x${error.toString(16)} while drawing to the canvas`);
      lastRenderError = undefined;
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const g = live();
      // On a lost device the readback has nothing real to return: never resolve with it.
      const lostBefore = lostNow(g);
      if (lostBefore) throw new Error(`capture failed: ${lostBefore}`);
      const w = f.viewport.width > 0 ? f.viewport.width : g.canvas.width;
      const h = f.viewport.height > 0 ? f.viewport.height : g.canvas.height;
      if (!targets || targets.width !== w || targets.height !== h) {
        if (targets) destroyTargets(targets);
        targets = undefined;
        targets = createTargets(g.device, w, h);
      }
      const t = targets;
      const pass = colourPass(g, world!, f, t.colorTarget);
      aim(g, t.idTarget, g.idLayer, CLEAR_IDS);
      renderFrame(g.app);
      last = pass;
      let raw: { color: Uint8Array; ids: Uint32Array };
      try {
        raw = await Promise.race([readTargets(t), g.lostRejection]);
      } catch (e) {
        throw new Error(`capture failed: ${lostNow(g) ?? message(e)}`);
      }
      const lostAfter = lostNow(g);
      if (lostAfter) throw new Error(`capture failed: ${lostAfter}`);
      return unpack(w, h, raw, g.api === 'webgl2');
    },

    stats(): ExecutorStats {
      const g = live();
      return {
        drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances, skippedInstances: last.skipped,
        ignoredHandles: last.ignored,
        resourceBytes: resourceBytes(g, world!),
        appliedRevision: world!.revision(), appliedResourceSeq: ledger.seq(),
        ...(lastRenderError === undefined ? {} : { lastRenderError: { ...lastRenderError } }),
      };
    },

    isLost() {
      return lostNow(live()) !== undefined;
    },

    forceLoss() {
      const g = live();
      // WebGL2: the context this executor made and handed PlayCanvas; WebGPU: the device under PlayCanvas's (shim).
      if (g.gl) loseWebglContext(g.gl);
      else webgpuDeviceOf(g.device)?.destroy();
      g.lost ??= `forceLoss() lost the ${g.api === 'webgpu' ? 'WebGPU device' : 'WebGL2 context'}`;
    },

    destroy() {
      releaseAll();
      last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
    },
  };
}
