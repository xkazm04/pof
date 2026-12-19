/**
 * Poof's WebGPU backend. Opaque flat-coloured triangles, instanced by (mesh, material): per-instance model matrix,
 * colour and entity id are instance-step vertex attributes in one shared buffer, so each group is one
 * `drawIndexed` with its own `firstInstance`.
 *
 * `render` draws colour only into the canvas's current texture (configured `rgba8unorm`), with a depth32float
 * buffer of its own for the depth test, at `f.viewport` size: the canvas backing store is resized first when it
 * differs. `capture` draws into offscreen targets created on the first capture (see `targets.ts`) and reads them
 * back with `copyTextureToBuffer` and `mapAsync`, so it never depends on a canvas. Both pipelines are built with
 * `createRenderPipelineAsync` at init; nothing is compiled per frame. Core WebGPU only: no optional feature.
 *
 * Resource creation runs inside validation and out-of-memory error scopes: a batch with a GPU error is undone and
 * answers `failed`. A device loss is remembered; the backend does not recover by itself.
 *
 * Boundary version 2, phase 1a drawing (`boundary-v1-drawing`, until its own task): float positions from
 * `positionsOf` are uploaded, LOD 0 only, its indices widened to 32 bits; a row draws its part's index range;
 * `createTexture` answers `failed`; colour is the material's base colour, flat.
 */
import type {
  Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld, ResourceBatch, ResourceResult,
} from '@pof-std/engine-render3d';
import { BUSY_DETAIL, createResourceLedger, notInitialised, planDraw, positionsOf, stageResources } from '@pof-std/engine-render3d';
import { INSTANCE_BYTES, NO_TEXTURES, instanceCapacityFor, materialEntry, mul, packInstances, type FlatMaterial } from '../drawGroups.ts';
import { LOC, WGSL } from './shaders.ts';
import {
  BUFFER_USAGE, COLOR_FORMAT, DEPTH_FORMAT, ID_FORMAT, MAP_READ, PRESENT_DEPTH_BYTES_PER_PIXEL, TARGET_BYTES_PER_PIXEL, TEXTURE_USAGE,
  createPresentDepth, createTargets, destroyTargets, encodeReadback, unpackReadback, type Targets,
} from './targets.ts';

const FEATURES = ['opaque-triangles', 'flat-color', 'instanced', 'no-transparency', 'boundary-v1-drawing'];
const FORCED = 'forceLoss() destroyed the device';
const UNIFORM_BYTES = 64;

/** LOD 0 of a mesh on the GPU; `parts` (first, count pairs) stays on the CPU to choose each draw's index range. */
interface GpuMesh { vertex: GPUBuffer; index: GPUBuffer; parts: Uint32Array; bytes: number }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number }
interface PresentDepth { texture: GPUTexture; view: GPUTextureView; width: number; height: number }

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const align4 = (n: number): number => (n + 3) & ~3;

function pipelineDescriptor(module: GPUShaderModule, present: boolean): GPURenderPipelineDescriptor {
  return {
    label: present ? 'poof present' : 'poof capture',
    layout: 'auto',
    vertex: {
      module, entryPoint: 'vs',
      buffers: [
        { arrayStride: 12, stepMode: 'vertex', attributes: [{ shaderLocation: LOC.position, offset: 0, format: 'float32x3' }] },
        {
          arrayStride: INSTANCE_BYTES, stepMode: 'instance',
          attributes: [
            ...[0, 1, 2, 3].map((c) => ({ shaderLocation: LOC.model + c, offset: c * 16, format: 'float32x4' as const })),
            { shaderLocation: LOC.entity, offset: 64, format: 'uint32' },
            { shaderLocation: LOC.color, offset: 68, format: 'unorm8x4' },
          ],
        },
      ],
    },
    fragment: present
      ? { module, entryPoint: 'fs_present', targets: [{ format: COLOR_FORMAT }] }
      : { module, entryPoint: 'fs', targets: [{ format: COLOR_FORMAT }, { format: ID_FORMAT }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
    multisample: { count: 1 },
  };
}

export function createGpuExecutor(world: RenderWorld): Executor {
  let device: GPUDevice | undefined;
  let lostMessage: string | undefined;
  /** Rejects once the device is lost; raced against every wait on the GPU so none can hang. */
  let lostRejection: Promise<never> = new Promise<never>(() => {});
  let capturePipeline: GPURenderPipeline | undefined;
  let presentPipeline: GPURenderPipeline | undefined;
  let uniform: GPUBuffer | undefined;
  let captureBindGroup: GPUBindGroup | undefined;
  let presentBindGroup: GPUBindGroup | undefined;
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
  let width = 1;
  let height = 1;
  let maxTextureSize = 0;
  let applying = false;
  const meshes = new Map<number, GpuMesh>();
  const materials = new Map<number, FlatMaterial>();
  /** Never filled while textures are not supported; the presence rule reads it. */
  const textures = new Map<number, never>();
  let ledger = createResourceLedger();
  let last: Pass = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
  const viewProj = new Float32Array(16);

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

  function createMesh(dev: GPUDevice, positions: Float32Array, indices: Uint32Array, parts: Uint32Array): GpuMesh {
    const vertex = dev.createBuffer({ label: 'poof positions', size: align4(positions.byteLength), usage: BUFFER_USAGE.VERTEX | BUFFER_USAGE.COPY_DST });
    const index = dev.createBuffer({ label: 'poof indices', size: Math.max(4, align4(indices.byteLength)), usage: BUFFER_USAGE.INDEX | BUFFER_USAGE.COPY_DST });
    dev.queue.writeBuffer(vertex, 0, positions as Float32Array<ArrayBuffer>);
    if (indices.byteLength > 0) dev.queue.writeBuffer(index, 0, indices as Uint32Array<ArrayBuffer>);
    return { vertex, index, parts, bytes: vertex.size + index.size };
  }

  function deleteMesh(m: GpuMesh): void {
    m.vertex.destroy();
    m.index.destroy();
  }

  const sizeOf = (f: FrameRequest): [number, number] => [
    f.viewport.width > 0 ? f.viewport.width : width, f.viewport.height > 0 ? f.viewport.height : height,
  ];

  /** Uploads the frame's instances and view-projection, then records its draws into `pass`. */
  function draw(dev: GPUDevice, pass: GPURenderPassEncoder, f: FrameRequest, pipeline: GPURenderPipeline, bindGroup: GPUBindGroup): void {
    // Group the drawable rows by (mesh, material), fill the staging copy and upload it once.
    const v = world.view();
    const plan = planDraw(v, f, (id) => {
      const m = meshes.get(id);
      return m && { mesh: m, lods: 1, parts: m.parts.length / 2 };
    }, (id) => materialEntry(materials.get(id), textures));
    ensureInstances(dev, plan.instances);
    const bytes = packInstances(v, plan, staging);
    if (bytes > 0) dev.queue.writeBuffer(instanceBuffer!, 0, staging, 0, bytes);
    mul(viewProj, f.projection, f.view);
    dev.queue.writeBuffer(uniform!, 0, viewProj);

    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.setVertexBuffer(1, instanceBuffer!);
    let triangles = 0;
    for (const c of plan.groups) {
      const first = c.mesh.parts[c.part * 2];
      const count = c.mesh.parts[c.part * 2 + 1];
      pass.setVertexBuffer(0, c.mesh.vertex);
      pass.setIndexBuffer(c.mesh.index, 'uint32');
      if (count > 0) pass.drawIndexed(count, c.rows.length, first, 0, c.first);
      triangles += (count / 3) * c.rows.length;
    }
    pass.end();
    last = { drawCalls: plan.groups.length, triangles, instances: plan.instances, skipped: plan.skipped, ignored: plan.ignored };
  }

  /** Destroys every GPU object this backend created (the device last) and forgets its resources. */
  function releaseAll(): void {
    for (const m of meshes.values()) deleteMesh(m);
    if (targets) destroyTargets(targets);
    presentDepth?.texture.destroy();
    instanceBuffer?.destroy();
    uniform?.destroy();
    try {
      canvasContext?.unconfigure();
    } catch {
      // A canvas that cannot be unconfigured is left to the page; nothing else holds it.
    }
    device?.destroy();
    meshes.clear();
    materials.clear();
    targets = undefined;
    presentDepth = undefined;
    instanceBuffer = undefined;
    instanceCapacity = 0;
    staging = new ArrayBuffer(0);
    uniform = undefined;
    capturePipeline = undefined;
    presentPipeline = undefined;
    captureBindGroup = undefined;
    presentBindGroup = undefined;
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
    const checked = ledger.check(b, { mesh: meshes.keys(), material: materials.keys(), texture: textures.keys() }, { maxTextureSize });
    if (!checked.ok) return checked;
    if (checked.commands.some((c) => c.op === 'createTexture')) return { ok: false, reason: 'failed', detail: NO_TEXTURES };
    dev.pushErrorScope('out-of-memory');
    dev.pushErrorScope('validation');
    const staged = stageResources(checked.commands, { meshes, materials, textures }, {
      createMesh: (c) => createMesh(dev, positionsOf(c), Uint32Array.from(c.lods[0].indices), c.lods[0].parts.slice()),
      createMaterial: (c): FlatMaterial => ({ color: [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]], textures: [...c.textures] }),
      createTexture: (): never => {
        throw new Error(NO_TEXTURES);
      },
      destroyMesh: deleteMesh,
      destroyMaterial: () => {},
      destroyTexture: () => {},
    });
    const scopes = Promise.all([dev.popErrorScope(), dev.popErrorScope()]);
    let error: GPUError | null | undefined;
    try {
      error = (await race(scopes)).find((x) => x !== null);
    } catch {
      error = undefined; // lost while waiting: reported below
    }
    if (!staged.ok) return { ok: false, reason: 'failed', detail: lostMessage !== undefined ? lostDetail() : staged.detail };
    if (lostMessage !== undefined || error) {
      staged.staged.abort();
      const detail = lostMessage !== undefined ? lostDetail() : `a GPU error while creating the batch's buffers: ${error!.message}`;
      return { ok: false, reason: 'failed', detail };
    }
    staged.staged.commit();
    ledger.commit(b);
    return { ok: true, seq: ledger.seq() };
  }

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      if (device) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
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
        dev = await adapter.requestDevice({ label: 'poof' });
      } catch (e) {
        return failed(`requestDevice failed: ${message(e)}`);
      }
      device = dev;
      lostMessage = undefined;
      lastRenderError = undefined;
      lostRejection = dev.lost.then((info) => {
        lostMessage ??= info.message !== '' ? info.message : `reason '${info.reason}'`;
        throw new Error(lostDetail());
      });
      lostRejection.catch(() => {}); // observed by `race`; this only keeps an unraced loss from being unhandled

      try {
        width = o.width;
        height = o.height;
        maxTextureSize = dev.limits.maxTextureDimension2D;
        applying = false;
        ledger = createResourceLedger();
        dev.pushErrorScope('validation');
        uniform = dev.createBuffer({ label: 'poof view-projection', size: UNIFORM_BYTES, usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST });
        const module = dev.createShaderModule({ label: 'poof wgsl', code: WGSL });
        const [cp, pp] = await race(Promise.all([
          dev.createRenderPipelineAsync(pipelineDescriptor(module, false)),
          dev.createRenderPipelineAsync(pipelineDescriptor(module, true)),
        ]));
        capturePipeline = cp;
        presentPipeline = pp;
        const entries = [{ binding: 0, resource: { buffer: uniform } }];
        captureBindGroup = dev.createBindGroup({ layout: cp.getBindGroupLayout(0), entries });
        presentBindGroup = dev.createBindGroup({ layout: pp.getBindGroupLayout(0), entries });
        ensureInstances(dev, 0);
        const error = await race(dev.popErrorScope());
        if (error) throw new Error(`validation: ${error.message}`);
        if (lostMessage !== undefined) throw new Error(lostDetail());
      } catch (e) {
        const detail = lostMessage !== undefined ? `the WebGPU device was lost during init: ${lostMessage}` : message(e);
        releaseAll();
        return failed(detail);
      }

      noSurface = 'no canvas was given, so there is no presentation surface';
      if (o.canvas) {
        try {
          const ctx = o.canvas.getContext('webgpu') as GPUCanvasContext | null;
          if (!ctx) throw new Error('the canvas gave no webgpu context');
          ctx.configure({ device: dev, format: COLOR_FORMAT, usage: TEXTURE_USAGE.RENDER_ATTACHMENT, alphaMode: 'opaque' });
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
        executor: 'poof', api: 'webgpu', adapter: named !== '' ? named : 'webgpu', features: [...FEATURES], textureTargets: ['rgba8'], maxTextureSize,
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
      if (lostMessage !== undefined) return notDrawn(f.frame, lostDetail());
      if (!canvasContext || !canvas) return notDrawn(f.frame, noSurface ?? 'no presentation surface');
      const [w, h] = sizeOf(f);
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      let out: GPUTexture;
      try {
        out = canvasContext.getCurrentTexture();
      } catch (e) {
        return notDrawn(f.frame, `the canvas gave no current texture: ${message(e)}`);
      }
      if (!presentDepth || presentDepth.width !== w || presentDepth.height !== h) {
        presentDepth?.texture.destroy();
        const texture = createPresentDepth(dev, w, h);
        presentDepth = { texture, view: texture.createView(), width: w, height: h };
      }
      dev.pushErrorScope('validation');
      const encoder = dev.createCommandEncoder({ label: 'poof render' });
      const pass = encoder.beginRenderPass({
        label: 'poof present pass',
        colorAttachments: [{ view: out.createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: presentDepth.view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      draw(dev, pass, f, presentPipeline!, presentBindGroup!);
      dev.queue.submit([encoder.finish()]);
      // A validation error surfaces after this call returns: it is remembered for stats().lastRenderError, under the
      // number of the frame that was submitted, whichever frame is current when it arrives.
      const submitted = f.frame;
      dev.popErrorScope().then((e) => {
        if (e) lastRenderError = { frame: submitted, message: `render: ${e.message}` };
      }, () => {});
      lastRenderError = undefined;
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const dev = live();
      // Never read a lost device: its buffers would map to nothing, and that is not a measurement.
      if (lostMessage !== undefined) throw new Error(`capture failed: ${lostDetail()}`);
      dev.pushErrorScope('out-of-memory');
      dev.pushErrorScope('validation');
      let readback: GPUBuffer;
      let t: Targets;
      try {
        const [w, h] = sizeOf(f);
        if (!targets || targets.width !== w || targets.height !== h) {
          if (targets) destroyTargets(targets);
          targets = createTargets(dev, w, h);
        }
        t = targets;
        const encoder = dev.createCommandEncoder({ label: 'poof capture' });
        const pass = encoder.beginRenderPass({
          label: 'poof capture pass',
          colorAttachments: [
            { view: t.colorView, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' },
            { view: t.idsView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
          ],
          depthStencilAttachment: { view: t.depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        draw(dev, pass, f, capturePipeline!, captureBindGroup!);
        readback = encodeReadback(dev, encoder, t);
        dev.queue.submit([encoder.finish()]);
      } catch (e) {
        dev.popErrorScope().catch(() => {});
        dev.popErrorScope().catch(() => {});
        throw e;
      }
      const scopes = [dev.popErrorScope(), dev.popErrorScope()];
      try {
        await race(readback.mapAsync(MAP_READ));
        const errors = await race(Promise.all(scopes));
        const error = errors.find((e) => e !== null);
        if (error) throw new Error(`capture failed: ${error.message}`);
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
      return {
        drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances, skippedInstances: last.skipped,
        ignoredHandles: last.ignored,
        resourceBytes: {
          meshGpu,
          meshCpu: 0, // mesh data is uploaded and not kept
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
    },
  };
}
