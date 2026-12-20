/**
 * Poof's WebGPU backend. Opaque unlit textured triangles, instanced by (mesh, LOD, part,
 * material) as `planDraw` groups them: per-instance model matrix, base colour and entity id are instance-step vertex
 * attributes in one shared buffer, so each group is one `drawIndexed` with its own `firstInstance`.
 *
 * Boundary version 3, drawing as version 2 (`boundary-v2-drawing`). This backend compiles against version 3 and applies
 * every frame rule (`frameViolation`, the look check among them), and it still draws what it drew at version 2: unlit
 * base colour, every material opaque, no row tint, no light sample, no shadow pass, and of the debug outputs the stored
 * roles only. A frame's lighting and shadow blocks, a material's kind, family and coverage and a row's tint and light
 * sample are accepted and ignored until its lit drawing lands.
 *
 * Resources. A mesh keeps its vertex bytes as they arrive in one buffer and each LOD's indices, at the width they
 * arrive with, in a buffer of its own (a buffer is allocated in whole 4-byte words, as `writeBuffer` requires); a pms1
 * mesh also gets a small uniform with its decode. A texture is created with exactly its level count
 * (`mipLevelCount`) in the sRGB format when `srgb` (`textures.ts`), and every level is written with its own layout.
 * `meshGpu` is the vertex bytes plus every LOD's index bytes, `textureGpu` the sum of the level bytes, as they arrived.
 * A material holds a small uniform (uv transform and flags) and a bind group of its sampler (repeat or clamp:
 * trilinear, no anisotropy) and its five role textures, rebuilt when a texture it names is replaced. The device is
 * created with every compressed-texture feature the adapter offers, and a target is reported only when its feature
 * was granted.
 *
 * Counted in no byte entry: each material's 32-byte uniform, each pms1 mesh's 48-byte decode uniform, the 144-byte
 * frame uniform, the two samplers, the 1 x 1 blank texture, and the up to 3 bytes of padding that round a vertex or
 * index buffer up to whole words. None of them is the mesh or texture bytes the boundary delivered (no
 * `ResourceBytes` entry has their scope), and the runtime's ledger reconciles against `meshGpu` and `textureGpu`, which
 * count exactly the bytes that arrived, so leaving them out keeps that reconcile exact.
 *
 * Drawing. Four pipelines, one per mesh layout per pass, built with `createRenderPipelineAsync` at init (`shaders.ts`);
 * nothing is compiled per frame. `render` draws colour only into the canvas's current texture (configured opaque, in
 * the canvas's preferred format: `presentFormatOf`), with a depth32float buffer of its own for the depth test, at
 * `f.viewport` size: the canvas backing store is resized first when it differs. Within one pass a vertex buffer, an
 * index buffer or a bind group is set only when it differs from what the pass has. `capture` draws into offscreen targets created on the first capture (see
 * `targets.ts`) and reads them back with `copyTextureToBuffer` and `mapAsync`, so it never depends on a canvas. Back
 * faces are culled (counter-clockwise is the front).
 *
 * Errors. Resource creation, render and capture run inside error scopes that are popped in a `finally`, so a throw
 * leaves no scope pushed. A batch with a GPU error is undone and answers `failed`; a render's error arrives later and
 * is kept in `lastRenderError` under the frame that submitted it. A `popErrorScope` that rejects (not a loss) counts as
 * an error with its reason, never as "no error". A device loss is remembered; the backend does not recover by itself.
 */
import type {
  Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, MaterialCommand, MeshCommand, MeshLayout, RenderWorld,
  ResourceBatch, ResourceResult, TextureCommand, TextureTarget,
} from '@pof-std/engine-render3d';
import { BOUNDARY_2_DRAWING, BUSY_DETAIL, TEXTURE_ROLES, createResourceLedger, frameViolation, notInitialised, planDraw, stageResources } from '@pof-std/engine-render3d';
import {
  INSTANCE_BYTES, drawRange, instanceCapacityFor, materialEntry, materialFlags, meshEntry, packInstances, poofMaterial, type PoofMaterial,
} from '../drawGroups.ts';
import { GPU_TEXTURE_FORMATS, gpuFeaturesToRequest, gpuLevelCopy, gpuTextureTargets } from '../textures.ts';
import { DECODE_UNIFORM_BYTES, FRAME_UNIFORM_BYTES, LOC, MATERIAL_UNIFORM_BYTES, WGSL } from './shaders.ts';
import {
  BUFFER_USAGE, COLOR_FORMAT, DEPTH_FORMAT, ID_FORMAT, MAP_READ, PRESENT_DEPTH_BYTES_PER_PIXEL, SHADER_STAGE, TARGET_BYTES_PER_PIXEL, TEXTURE_USAGE,
  createPresentDepth, createTargets, destroyTargets, encodeReadback, presentFormatOf, unpackReadback, type Targets,
} from './targets.ts';

const FEATURES = ['opaque-triangles', 'unlit-textured', 'instanced', 'back-face-cull', 'no-transparency', BOUNDARY_2_DRAWING];
const FORCED = 'forceLoss() destroyed the device';
const LAYOUTS: readonly MeshLayout[] = ['pms1', 'terrain'];

interface GpuLod { index: GPUBuffer; format: GPUIndexFormat; parts: Uint32Array }
interface GpuMesh { layout: MeshLayout; vertex: GPUBuffer; lods: GpuLod[]; decode?: { buffer: GPUBuffer; group: GPUBindGroup }; bytes: number }
interface GpuTexture { texture: GPUTexture; view: GPUTextureView; srgb: boolean; bytes: number }
/** A material with its uniform and, once drawn, its bind group and the textures that group was built with. */
interface GpuMaterial extends PoofMaterial { uniform: GPUBuffer; group?: GPUBindGroup; key?: (GpuTexture | undefined)[] }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number }
interface PresentDepth { texture: GPUTexture; view: GPUTextureView; width: number; height: number }
type Pipelines = Record<MeshLayout, GPURenderPipeline>;
interface Layouts { frame: GPUBindGroupLayout; material: GPUBindGroupLayout; mesh: GPUBindGroupLayout; pipelines: Record<MeshLayout, GPUPipelineLayout> }

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const align4 = (n: number): number => Math.ceil(n / 4) * 4;

/** `bytes` as `writeBuffer` takes them: a whole number of 4-byte words, padded with zeros when needed. */
function words(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (bytes.byteLength % 4 === 0) return bytes as Uint8Array<ArrayBuffer>;
  const out = new Uint8Array(align4(bytes.byteLength));
  out.set(bytes);
  return out;
}

const viewOf = (a: ArrayBufferView): Uint8Array => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/** Pops `n` error scopes now and answers the first error any of them caught, or undefined. Never rejects: a rejected pop is an error with its reason. */
function popScopes(dev: GPUDevice, n: number): Promise<string | undefined> {
  const pops: Promise<string | undefined>[] = [];
  for (let i = 0; i < n; i++) {
    let p: Promise<GPUError | null>;
    try {
      p = dev.popErrorScope();
    } catch (e) {
      p = Promise.reject(e);
    }
    pops.push(p.then((e) => (e ? e.message : undefined), (e: unknown) => `popErrorScope rejected: ${message(e)}`));
  }
  return Promise.all(pops).then((all) => all.find((x) => x !== undefined));
}

/**
 * Runs `body` inside error scopes of `filters` (pushed in order) and pops them all in a `finally`, so a throw from
 * `body` leaves no scope pushed (and is rethrown). Answers the body's value and the first error the scopes caught.
 */
function scoped<T>(dev: GPUDevice, filters: readonly GPUErrorFilter[], body: () => T): { value: T; error: Promise<string | undefined> } {
  for (const f of filters) dev.pushErrorScope(f);
  let error: Promise<string | undefined> | undefined;
  try {
    const value = body();
    error = popScopes(dev, filters.length);
    return { value, error };
  } finally {
    if (error === undefined) void popScopes(dev, filters.length);
  }
}

function vertexBuffers(layout: MeshLayout): GPUVertexBufferLayout[] {
  const mesh: GPUVertexBufferLayout = layout === 'pms1'
    ? {
      arrayStride: 24, stepMode: 'vertex',
      attributes: [
        { shaderLocation: LOC.position, offset: 0, format: 'unorm16x4' },
        { shaderLocation: LOC.uv, offset: 16, format: 'unorm16x2' },
        { shaderLocation: LOC.tint, offset: 20, format: 'unorm8x4' },
      ],
    }
    : {
      arrayStride: 20, stepMode: 'vertex',
      attributes: [{ shaderLocation: LOC.position, offset: 0, format: 'float32x3' }, { shaderLocation: LOC.uv, offset: 12, format: 'float32x2' }],
    };
  return [
    mesh,
    {
      arrayStride: INSTANCE_BYTES, stepMode: 'instance',
      attributes: [
        ...[0, 1, 2, 3].map((c) => ({ shaderLocation: LOC.model + c, offset: c * 16, format: 'float32x4' as const })),
        { shaderLocation: LOC.entity, offset: 64, format: 'uint32' },
        { shaderLocation: LOC.color, offset: 68, format: 'unorm8x4' },
      ],
    },
  ];
}

/** One pipeline: `present` is the canvas format for a present pipeline, undefined for a capture pipeline. */
function pipelineDescriptor(module: GPUShaderModule, layout: GPUPipelineLayout, mesh: MeshLayout, present: GPUTextureFormat | undefined): GPURenderPipelineDescriptor {
  return {
    label: `poof ${present ? 'present' : 'capture'} ${mesh}`,
    layout,
    vertex: { module, entryPoint: mesh === 'pms1' ? 'vs_pms1' : 'vs_terrain', buffers: vertexBuffers(mesh) },
    fragment: present
      ? { module, entryPoint: 'fs_present', targets: [{ format: present }] }
      : { module, entryPoint: 'fs', targets: [{ format: COLOR_FORMAT }, { format: ID_FORMAT }] },
    primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
    multisample: { count: 1 },
  };
}

function createLayouts(dev: GPUDevice): Layouts {
  const both = SHADER_STAGE.VERTEX | SHADER_STAGE.FRAGMENT;
  const frame = dev.createBindGroupLayout({ label: 'poof frame', entries: [{ binding: 0, visibility: both, buffer: { type: 'uniform' } }] });
  const material = dev.createBindGroupLayout({
    label: 'poof material',
    entries: [
      { binding: 0, visibility: SHADER_STAGE.FRAGMENT, sampler: { type: 'filtering' } },
      ...TEXTURE_ROLES.map((_, r) => ({ binding: r + 1, visibility: SHADER_STAGE.FRAGMENT, texture: { sampleType: 'float' as const, viewDimension: '2d' as const } })),
      { binding: 6, visibility: both, buffer: { type: 'uniform' } },
    ],
  });
  const mesh = dev.createBindGroupLayout({ label: 'poof decode', entries: [{ binding: 0, visibility: SHADER_STAGE.VERTEX, buffer: { type: 'uniform' } }] });
  return {
    frame, material, mesh,
    pipelines: {
      pms1: dev.createPipelineLayout({ label: 'poof pms1', bindGroupLayouts: [frame, material, mesh] }),
      terrain: dev.createPipelineLayout({ label: 'poof terrain', bindGroupLayouts: [frame, material] }),
    },
  };
}

export function createGpuExecutor(world: RenderWorld): Executor {
  let device: GPUDevice | undefined;
  let lostMessage: string | undefined;
  /** Rejects once the device is lost; raced against every wait on the GPU so none can hang. */
  let lostRejection: Promise<never> = new Promise<never>(() => {});
  let layouts: Layouts | undefined;
  let capturePipelines: Pipelines | undefined;
  let presentPipelines: Pipelines | undefined;
  let frameUniform: GPUBuffer | undefined;
  let frameGroup: GPUBindGroup | undefined;
  let samplers: { repeat: GPUSampler; clamp: GPUSampler } | undefined;
  /** 1 x 1 white: bound for a texture role the material leaves empty. */
  let blank: GpuTexture | undefined;
  let instanceBuffer: GPUBuffer | undefined;
  let instanceCapacity = 0; // instances the GPU buffer and the CPU staging hold
  let staging = new ArrayBuffer(0);
  let targets: Targets | undefined;
  let presentDepth: PresentDepth | undefined;
  let canvas: HTMLCanvasElement | OffscreenCanvas | undefined;
  let canvasContext: GPUCanvasContext | undefined;
  /** Why there is no presentation surface, when there is none. */
  let noSurface: string | undefined;
  let lastRenderError: { frame: number; message: string } | undefined;
  /** Counts render calls, so a late error of an older frame never overwrites what a newer render said. */
  let renders = 0;
  let maxTextureSize = 0;
  let textureTargets: TextureTarget[] = ['rgba8'];
  let applying = false;
  const meshes = new Map<number, GpuMesh>();
  const materials = new Map<number, GpuMaterial>();
  const textures = new Map<number, GpuTexture>();
  let ledger = createResourceLedger();
  let last: Pass = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
  /** false until the first frame of this life was drawn: `stats().passes` is empty until then. */
  let drew = false;
  /** Render pipelines created in this life (`stats().pipelines`). */
  let pipelinesBuilt = 0;
  const frameData = new ArrayBuffer(FRAME_UNIFORM_BYTES);

  const race = <T>(p: Promise<T>): Promise<T> => Promise.race([p, lostRejection]);
  const live = (): GPUDevice => {
    if (!device) throw notInitialised();
    return device;
  };
  const lostDetail = (): string => `the WebGPU device is lost: ${lostMessage}`;

  function ensureInstances(dev: GPUDevice, n: number): void {
    if (n <= instanceCapacity && instanceBuffer) return;
    const cap = instanceCapacityFor(n);
    instanceBuffer?.destroy();
    instanceBuffer = dev.createBuffer({ label: 'poof instances', size: cap * INSTANCE_BYTES, usage: BUFFER_USAGE.VERTEX | BUFFER_USAGE.COPY_DST });
    staging = new ArrayBuffer(cap * INSTANCE_BYTES);
    instanceCapacity = cap;
  }

  function uniformBuffer(dev: GPUDevice, label: string, size: number): GPUBuffer {
    return dev.createBuffer({ label, size, usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST });
  }

  function createMesh(dev: GPUDevice, c: MeshCommand): GpuMesh {
    const made: GPUBuffer[] = [];
    const buffer = (label: string, size: number, usage: number): GPUBuffer => {
      const b = dev.createBuffer({ label, size: Math.max(4, align4(size)), usage: usage | BUFFER_USAGE.COPY_DST });
      made.push(b);
      return b;
    };
    try {
      const vertex = buffer('poof vertices', c.vertices.byteLength, BUFFER_USAGE.VERTEX);
      dev.queue.writeBuffer(vertex, 0, words(c.vertices));
      const lods = c.lods.map((l): GpuLod => {
        const index = buffer('poof indices', l.indices.byteLength, BUFFER_USAGE.INDEX);
        if (l.indices.byteLength > 0) dev.queue.writeBuffer(index, 0, words(viewOf(l.indices)));
        return { index, format: l.indices instanceof Uint32Array ? 'uint32' : 'uint16', parts: l.parts.slice() };
      });
      let decode: GpuMesh['decode'];
      if (c.layout === 'pms1') {
        const d = c.decode;
        const b = uniformBuffer(dev, 'poof decode', DECODE_UNIFORM_BYTES);
        made.push(b);
        dev.queue.writeBuffer(b, 0, Float32Array.of(...d.positionOffset, 0, ...d.positionScale, 0, ...d.uvOffset, ...d.uvScale));
        decode = { buffer: b, group: dev.createBindGroup({ label: 'poof decode', layout: layouts!.mesh, entries: [{ binding: 0, resource: { buffer: b } }] }) };
      }
      const bytes = c.vertices.byteLength + c.lods.reduce((n, l) => n + l.indices.byteLength, 0);
      return { layout: c.layout, vertex, lods, ...(decode === undefined ? {} : { decode }), bytes };
    } catch (e) {
      for (const b of made) b.destroy();
      throw e;
    }
  }

  function deleteMesh(m: GpuMesh): void {
    m.vertex.destroy();
    for (const l of m.lods) l.index.destroy();
    m.decode?.buffer.destroy();
  }

  function createTexture(dev: GPUDevice, c: TextureCommand): GpuTexture {
    // Not reachable: ledger.check refuses a target outside textureTargets first (R28). Kept so that a target the device
    // lacks can never reach the WebGPU API.
    if (!textureTargets.includes(c.target)) throw new Error(`texture target ${c.target} is not supported by this executor`);
    const fmt = GPU_TEXTURE_FORMATS[c.target];
    const texture = dev.createTexture({
      label: `poof ${c.target}`, size: [c.width, c.height], format: c.srgb ? fmt.srgb : fmt.linear, mipLevelCount: c.levels.length, sampleCount: 1,
      usage: TEXTURE_USAGE.TEXTURE_BINDING | TEXTURE_USAGE.COPY_DST,
    });
    try {
      c.levels.forEach((data, l) => {
        const copy = gpuLevelCopy(c.target, c.width, c.height, l);
        dev.queue.writeTexture({ texture, mipLevel: l }, data as Uint8Array<ArrayBuffer>, { offset: 0, bytesPerRow: copy.bytesPerRow, rowsPerImage: copy.rowsPerImage }, copy.size);
      });
      return { texture, view: texture.createView(), srgb: c.srgb, bytes: c.levels.reduce((n, l) => n + l.byteLength, 0) };
    } catch (e) {
      texture.destroy();
      throw e;
    }
  }

  function createMaterial(dev: GPUDevice, c: MaterialCommand): GpuMaterial {
    return { ...poofMaterial(c), uniform: uniformBuffer(dev, 'poof material', MATERIAL_UNIFORM_BYTES) };
  }

  /** The material's bind group for the textures held now; rebuilt (with its uniform) when one of them changed. */
  function materialGroup(dev: GPUDevice, m: GpuMaterial): GPUBindGroup {
    const held = m.textures.map((id) => (id === 0 ? undefined : textures.get(id)));
    if (m.group && m.key && held.every((t, i) => t === m.key![i])) return m.group;
    const data = new ArrayBuffer(MATERIAL_UNIFORM_BYTES);
    new Float32Array(data, 0, 4).set(m.uv);
    new Uint32Array(data, 16, 1)[0] = materialFlags(m, (id) => textures.get(id)?.srgb);
    dev.queue.writeBuffer(m.uniform, 0, data);
    m.group = dev.createBindGroup({
      label: 'poof material', layout: layouts!.material,
      entries: [
        { binding: 0, resource: m.wrap === 'repeat' ? samplers!.repeat : samplers!.clamp },
        ...held.map((t, r) => ({ binding: r + 1, resource: (t ?? blank!).view })),
        { binding: 6, resource: { buffer: m.uniform } },
      ],
    });
    m.key = held;
    return m.group;
  }

  /** Uploads the frame's instances and uniform, then records its draws into `pass` and ends it. */
  function draw(dev: GPUDevice, pass: GPURenderPassEncoder, f: FrameRequest, pipelines: Pipelines): void {
    const v = world.view();
    const plan = planDraw(v, f, (id) => meshEntry(meshes.get(id)), (id) => materialEntry(materials.get(id), textures));
    ensureInstances(dev, plan.instances);
    const bytes = packInstances(v, plan, staging);
    if (bytes > 0) dev.queue.writeBuffer(instanceBuffer!, 0, staging, 0, bytes);
    const fd = new Float32Array(frameData);
    fd.set(f.projection, 0);
    fd.set(f.view, 16);
    // Of the debug outputs only a stored role is drawn yet (boundary-v2-drawing); the lit ones draw the colour.
    new Int32Array(frameData, 128, 1)[0] = f.debugOutput?.kind === 'role' ? TEXTURE_ROLES.indexOf(f.debugOutput.role) : -1;
    dev.queue.writeBuffer(frameUniform!, 0, frameData);

    pass.setBindGroup(0, frameGroup!);
    pass.setVertexBuffer(1, instanceBuffer!);
    // What this pass has set: a pass keeps its vertex buffers, index buffer and bind groups across pipelines, so each
    // is set again only when the group needs another one.
    let current: GPURenderPipeline | undefined;
    let material: GPUBindGroup | undefined;
    let decode: GPUBindGroup | undefined;
    let vertex: GPUBuffer | undefined;
    let index: GPUBuffer | undefined;
    let triangles = 0;
    for (const c of plan.groups) {
      const m = c.mesh;
      const p = pipelines[m.layout];
      if (p !== current) {
        pass.setPipeline(p);
        current = p;
      }
      const group = materialGroup(dev, c.material);
      if (group !== material) {
        pass.setBindGroup(1, group);
        material = group;
      }
      if (m.decode && m.decode.group !== decode) {
        pass.setBindGroup(2, m.decode.group);
        decode = m.decode.group;
      }
      const lod = m.lods[c.lod];
      const { from, count } = drawRange(m, c.lod, c.part);
      if (m.vertex !== vertex) {
        pass.setVertexBuffer(0, m.vertex);
        vertex = m.vertex;
      }
      if (lod.index !== index) {
        pass.setIndexBuffer(lod.index, lod.format);
        index = lod.index;
      }
      if (count > 0) pass.drawIndexed(count, c.rows.length, from, 0, c.first);
      triangles += (count / 3) * c.rows.length;
    }
    pass.end();
    last = { drawCalls: plan.groups.length, triangles, instances: plan.instances, skipped: plan.skipped, ignored: plan.ignored };
    drew = true;
  }

  /** Destroys every GPU object this backend created (the device last) and forgets its resources. */
  function releaseAll(): void {
    for (const m of meshes.values()) deleteMesh(m);
    for (const t of textures.values()) t.texture.destroy();
    for (const m of materials.values()) m.uniform.destroy();
    if (targets) destroyTargets(targets);
    presentDepth?.texture.destroy();
    instanceBuffer?.destroy();
    frameUniform?.destroy();
    blank?.texture.destroy();
    try {
      canvasContext?.unconfigure();
    } catch {
      // A canvas that cannot be unconfigured is left to the page; nothing else holds it.
    }
    device?.destroy();
    meshes.clear();
    materials.clear();
    textures.clear();
    targets = undefined;
    presentDepth = undefined;
    instanceBuffer = undefined;
    instanceCapacity = 0;
    staging = new ArrayBuffer(0);
    frameUniform = undefined;
    frameGroup = undefined;
    blank = undefined;
    samplers = undefined;
    layouts = undefined;
    capturePipelines = undefined;
    presentPipelines = undefined;
    canvas = undefined;
    canvasContext = undefined;
    device = undefined;
  }

  const notDrawn = (frame: number, why: string): { drawn: boolean } => {
    lastRenderError = { frame, message: why };
    return { drawn: false };
  };

  async function apply(dev: GPUDevice, b: ResourceBatch): Promise<ResourceResult> {
    if (lostMessage !== undefined) return { ok: false, reason: 'failed', detail: lostDetail() };
    // Seq, the command rules and every release are checked before anything is created.
    const checked = ledger.check(b, { mesh: meshes.keys(), material: materials.keys(), texture: textures.keys() }, { maxTextureSize, textureTargets });
    if (!checked.ok) return checked;
    const { value: staged, error } = scoped(dev, ['out-of-memory', 'validation'], () => stageResources(checked.commands, { meshes, materials, textures }, {
      createMesh: (c) => createMesh(dev, c),
      createMaterial: (c) => createMaterial(dev, c),
      createTexture: (c) => createTexture(dev, c),
      destroyMesh: deleteMesh,
      destroyMaterial: (m) => m.uniform.destroy(),
      destroyTexture: (t) => t.texture.destroy(),
    }));
    let e: string | undefined;
    try {
      e = await race(error);
    } catch {
      e = undefined; // lost while waiting: reported below
    }
    if (!staged.ok) return { ok: false, reason: 'failed', detail: lostMessage !== undefined ? lostDetail() : staged.detail };
    if (lostMessage !== undefined || e !== undefined) {
      staged.staged.abort();
      const detail = lostMessage !== undefined ? lostDetail() : `a GPU error while creating the batch's objects: ${e}`;
      return { ok: false, reason: 'failed', detail };
    }
    staged.staged.commit();
    ledger.commit(b);
    return { ok: true, seq: ledger.seq() };
  }

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      if (device) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      // A life starts here: what an earlier, failed init built does not count.
      pipelinesBuilt = 0;
      drew = false;
      const unavailable = (detail: string): InitResult => ({ ok: false, reason: 'api-unavailable', detail });
      const failed = (detail: string): InitResult => ({ ok: false, reason: 'init-failed', detail });
      if (o.api !== 'webgpu') return unavailable(`the WebGPU backend draws api 'webgpu' only, not '${o.api}'`);
      if (!(o.width > 0 && o.height > 0)) return failed('width and height must be positive');
      const gpu = typeof navigator === 'undefined' ? undefined : (navigator as Partial<Navigator>).gpu;
      if (!gpu) return unavailable('navigator.gpu is missing: this browser exposes no WebGPU');
      let adapter: GPUAdapter | null;
      try {
        adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
      } catch (e) {
        return failed(`navigator.gpu.requestAdapter threw: ${message(e)}`);
      }
      if (!adapter) return unavailable('navigator.gpu.requestAdapter returned no adapter');
      let dev: GPUDevice;
      try {
        dev = await adapter.requestDevice({ label: 'poof', requiredFeatures: gpuFeaturesToRequest(adapter.features ?? new Set()) });
      } catch (e) {
        return failed(`requestDevice failed: ${message(e)}`);
      }
      device = dev;
      lostMessage = undefined;
      lastRenderError = undefined;
      // The present pipelines are built for the format the canvas will be configured with.
      const presentFormat = presentFormatOf(gpu);
      lostRejection = dev.lost.then((info) => {
        lostMessage ??= info.message !== '' ? info.message : `reason '${info.reason}'`;
        throw new Error(lostDetail());
      });
      lostRejection.catch(() => {}); // observed by `race`; this only keeps an unraced loss from being unhandled

      dev.pushErrorScope('validation');
      let popped = false;
      try {
        maxTextureSize = dev.limits.maxTextureDimension2D;
        textureTargets = gpuTextureTargets(dev.features ?? new Set());
        applying = false;
        ledger = createResourceLedger();
        const l = (layouts = createLayouts(dev));
        frameUniform = uniformBuffer(dev, 'poof frame', FRAME_UNIFORM_BYTES);
        frameGroup = dev.createBindGroup({ label: 'poof frame', layout: l.frame, entries: [{ binding: 0, resource: { buffer: frameUniform } }] });
        const sampler = (mode: GPUAddressMode): GPUSampler => dev.createSampler({
          addressModeU: mode, addressModeV: mode, magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 1,
        });
        samplers = { repeat: sampler('repeat'), clamp: sampler('clamp-to-edge') };
        const white = dev.createTexture({ label: 'poof blank', size: [1, 1], format: 'rgba8unorm', mipLevelCount: 1, usage: TEXTURE_USAGE.TEXTURE_BINDING | TEXTURE_USAGE.COPY_DST });
        blank = { texture: white, view: white.createView(), srgb: false, bytes: 0 };
        dev.queue.writeTexture({ texture: white }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1]);
        const module = dev.createShaderModule({ label: 'poof wgsl', code: WGSL });
        const built = await race(Promise.all([undefined, presentFormat].flatMap((present) => LAYOUTS.map((mesh) =>
          dev.createRenderPipelineAsync(pipelineDescriptor(module, l.pipelines[mesh], mesh, present))))));
        pipelinesBuilt += built.length;
        capturePipelines = { pms1: built[0], terrain: built[1] };
        presentPipelines = { pms1: built[2], terrain: built[3] };
        ensureInstances(dev, 0);
        popped = true;
        const error = await race(popScopes(dev, 1));
        if (error !== undefined) throw new Error(`validation: ${error}`);
        if (lostMessage !== undefined) throw new Error(lostDetail());
      } catch (e) {
        if (!popped) void popScopes(dev, 1);
        const detail = lostMessage !== undefined ? `the WebGPU device was lost during init: ${lostMessage}` : message(e);
        releaseAll();
        return failed(detail);
      }

      noSurface = 'no canvas was given, so there is no presentation surface';
      if (o.canvas) {
        try {
          const ctx = o.canvas.getContext('webgpu') as GPUCanvasContext | null;
          if (!ctx) throw new Error('the canvas gave no webgpu context');
          ctx.configure({ device: dev, format: presentFormat, usage: TEXTURE_USAGE.RENDER_ATTACHMENT, alphaMode: 'opaque' });
          canvas = o.canvas;
          canvasContext = ctx;
          noSurface = undefined;
        } catch (e) {
          noSurface = `the canvas could not be configured for WebGPU: ${message(e)}`;
        }
      }

      const ai = adapter.info as GPUAdapterInfo | undefined;
      const named = ai ? (ai.description || [ai.vendor, ai.architecture, ai.device].filter((s) => s !== '').join(' ')) : '';
      const info: ExecutorInfo = {
        executor: 'poof', api: 'webgpu', adapter: named !== '' ? named : 'webgpu', features: [...FEATURES], textureTargets: [...textureTargets], maxTextureSize,
        // No anisotropy is applied yet (boundary-v2-drawing): the device's limit is read when lit drawing lands.
        maxAnisotropy: 1,
      };
      return { ok: true, info };
    },

    async applyResources(b: ResourceBatch): Promise<ResourceResult> {
      const dev = live();
      if (applying) return { ok: false, reason: 'busy', detail: BUSY_DETAIL };
      applying = true;
      try {
        // Settle one microtask later at least, so a call made before this one returns sees it pending.
        await Promise.resolve();
        return await apply(dev, b);
      } finally {
        applying = false;
      }
    },

    applyWorld: (b) => {
      live();
      return world.apply(b);
    },

    render(f: FrameRequest) {
      const dev = live();
      const issued = ++renders;
      if (lostMessage !== undefined) return notDrawn(f.frame, lostDetail());
      if (!canvasContext || !canvas) return notDrawn(f.frame, noSurface ?? 'no presentation surface');
      const bad = frameViolation(f, { maxTextureSize });
      if (bad !== undefined) return notDrawn(f.frame, bad);
      const { width: w, height: h } = f.viewport;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvasContext;
      let error: Promise<string | undefined>;
      try {
        ({ error } = scoped(dev, ['validation'], () => {
          const out = ctx.getCurrentTexture();
          if (!presentDepth || presentDepth.width !== w || presentDepth.height !== h) {
            presentDepth?.texture.destroy();
            presentDepth = undefined;
            const texture = createPresentDepth(dev, w, h);
            presentDepth = { texture, view: texture.createView(), width: w, height: h };
          }
          const encoder = dev.createCommandEncoder({ label: 'poof render' });
          const pass = encoder.beginRenderPass({
            label: 'poof present pass',
            colorAttachments: [{ view: out.createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
            depthStencilAttachment: { view: presentDepth.view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
          });
          draw(dev, pass, f, presentPipelines!);
          dev.queue.submit([encoder.finish()]);
        }));
      } catch (e) {
        return notDrawn(f.frame, `render threw: ${message(e)}`);
      }
      // A GPU error surfaces after this call returns: it is remembered for stats().lastRenderError under the number of
      // the frame that was submitted, and only while no newer render has been issued (a newer one, clean or refused,
      // has said what the last render did).
      const submitted = f.frame;
      void error.then((e) => {
        if (e !== undefined && lostMessage === undefined && renders === issued) lastRenderError = { frame: submitted, message: `render: ${e}` };
      });
      lastRenderError = undefined;
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const dev = live();
      // Never read a lost device: its buffers would map to nothing, and that is not a measurement.
      if (lostMessage !== undefined) throw new Error(`capture failed: ${lostDetail()}`);
      const bad = frameViolation(f, { maxTextureSize });
      if (bad !== undefined) throw new Error(`capture failed: ${bad}`);
      const { width: w, height: h } = f.viewport;
      const { value, error } = scoped(dev, ['out-of-memory', 'validation'], () => {
        if (!targets || targets.width !== w || targets.height !== h) {
          if (targets) destroyTargets(targets);
          targets = undefined;
          targets = createTargets(dev, w, h);
        }
        const t = targets;
        const encoder = dev.createCommandEncoder({ label: 'poof capture' });
        const pass = encoder.beginRenderPass({
          label: 'poof capture pass',
          colorAttachments: [
            { view: t.colorView, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' },
            { view: t.idsView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
          ],
          depthStencilAttachment: { view: t.depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        draw(dev, pass, f, capturePipelines!);
        const readback = encodeReadback(dev, encoder, t);
        dev.queue.submit([encoder.finish()]);
        return { readback, t };
      });
      const { readback, t } = value;
      try {
        const [mapped, scope] = await race(Promise.allSettled([readback.mapAsync(MAP_READ), error]));
        const e = scope.status === 'fulfilled' ? scope.value : undefined;
        if (e !== undefined) throw new Error(`capture failed: ${e}`);
        if (mapped.status === 'rejected') throw new Error(`capture failed: the readback did not map: ${message(mapped.reason)}`);
        return unpackReadback(readback.getMappedRange(), t.width, t.height);
      } catch (e) {
        throw new Error(lostMessage !== undefined ? `capture failed: ${lostDetail()}` : message(e));
      } finally {
        readback.destroy();
      }
    },

    stats(): ExecutorStats {
      live();
      let meshGpu = 0;
      for (const m of meshes.values()) meshGpu += m.bytes;
      let textureGpu = 0;
      for (const t of textures.values()) textureGpu += t.bytes;
      return {
        drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances, skippedInstances: last.skipped,
        ignoredHandles: last.ignored,
        // One pass: a capture writes colour and entity ids together, and there is no shadow pass yet.
        passes: drew ? { colour: { drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances } } : {},
        pipelines: pipelinesBuilt,
        resourceBytes: {
          meshGpu,
          meshCpu: 0, // mesh data is uploaded and not kept
          textureGpu,
          textureCpu: 0, // texture levels are uploaded and not kept
          instanceGpu: instanceCapacity * INSTANCE_BYTES,
          instanceCpu: staging.byteLength,
          worldCpu: world.byteLength(),
          presentTargetsGpu: presentDepth ? presentDepth.width * presentDepth.height * PRESENT_DEPTH_BYTES_PER_PIXEL : 0,
          captureTargetsGpu: targets ? targets.width * targets.height * TARGET_BYTES_PER_PIXEL : 0,
        },
        appliedRevision: world.revision(), appliedResourceSeq: ledger.seq(),
        ...(lastRenderError === undefined ? {} : { lastRenderError: { ...lastRenderError } }),
      };
    },

    isLost() {
      live();
      return lostMessage !== undefined;
    },

    forceLoss() {
      const dev = live();
      lostMessage ??= FORCED;
      dev.destroy();
    },

    destroy() {
      releaseAll();
      last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
      drew = false;
      pipelinesBuilt = 0;
    },
  };
}
