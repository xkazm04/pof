/**
 * Poof's WebGPU backend. Opaque flat-coloured triangles, instanced by (mesh, material): per-instance model matrix,
 * colour and entity id are instance-step vertex attributes in one shared buffer, so each group is one
 * `drawIndexed` with its own `firstInstance`.
 *
 * It draws into its own offscreen targets (see `targets.ts`) and reads them back with `copyTextureToBuffer` and
 * `mapAsync`, so a capture never depends on a canvas. A given canvas is configured as `rgba8unorm` and `render`
 * copies the colour target onto it. The one pipeline is built with `createRenderPipelineAsync` at init; nothing
 * is compiled per frame. Core WebGPU only: no optional feature is required.
 */
import type {
  Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld, ResourceBatch,
} from '@pof-std/engine-render3d';
import { LOC, WGSL } from './shaders.ts';
import {
  BUFFER_USAGE, COLOR_FORMAT, DEPTH_FORMAT, ID_FORMAT, MAP_READ, TARGET_BYTES_PER_PIXEL, TEXTURE_USAGE,
  createTargets, destroyTargets, encodeReadback, unpackReadback, type Targets,
} from './targets.ts';

const FEATURES = ['opaque-triangles', 'flat-color', 'instanced', 'no-transparency'];
/** Per instance: model matrix (16 f32), entity id (u32), colour (4 u8). */
const INSTANCE_BYTES = 72;
const UNIFORM_BYTES = 64;

interface GpuMesh { vertex: GPUBuffer; index: GPUBuffer; indexCount: number; bytes: number }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number }

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const align4 = (n: number): number => (n + 3) & ~3;

const PIPELINE_LAYOUT = (module: GPUShaderModule): GPURenderPipelineDescriptor => ({
  label: 'poof opaque',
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
  fragment: { module, entryPoint: 'fs', targets: [{ format: COLOR_FORMAT }, { format: ID_FORMAT }] },
  primitive: { topology: 'triangle-list', cullMode: 'none' },
  depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
  multisample: { count: 1 },
});

export function createGpuExecutor(world: RenderWorld): Executor {
  let device: GPUDevice | undefined;
  let lostMessage: string | undefined;
  /** Rejects once the device is lost; raced against every wait on the GPU so none can hang. */
  let lostRejection: Promise<never> = new Promise<never>(() => {});
  let pipeline: GPURenderPipeline | undefined;
  let uniform: GPUBuffer | undefined;
  let bindGroup: GPUBindGroup | undefined;
  let instanceBuffer: GPUBuffer | undefined;
  let instanceCapacity = 0; // instances the GPU buffer and the CPU staging hold
  let staging = new ArrayBuffer(0);
  let targets: Targets | undefined;
  let canvasContext: GPUCanvasContext | undefined;
  let width = 1;
  let height = 1;
  const meshes = new Map<number, GpuMesh>();
  const materials = new Map<number, [number, number, number, number]>();
  let resourceSeq = 0;
  let last: Pass = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0 };
  const viewProj = new Float32Array(16);

  const race = <T>(p: Promise<T>): Promise<T> => Promise.race([p, lostRejection]);

  function ensureInstances(dev: GPUDevice, n: number): void {
    if (n <= instanceCapacity && instanceBuffer) return;
    const cap = Math.max(64, 1 << Math.ceil(Math.log2(Math.max(n, 1))));
    instanceBuffer?.destroy();
    instanceBuffer = dev.createBuffer({ label: 'poof instances', size: cap * INSTANCE_BYTES, usage: BUFFER_USAGE.VERTEX | BUFFER_USAGE.COPY_DST });
    staging = new ArrayBuffer(cap * INSTANCE_BYTES);
    instanceCapacity = cap;
  }

  function createMesh(dev: GPUDevice, positions: Float32Array, indices: Uint32Array): GpuMesh {
    const vertex = dev.createBuffer({ label: 'poof positions', size: align4(positions.byteLength), usage: BUFFER_USAGE.VERTEX | BUFFER_USAGE.COPY_DST });
    const index = dev.createBuffer({ label: 'poof indices', size: align4(indices.byteLength), usage: BUFFER_USAGE.INDEX | BUFFER_USAGE.COPY_DST });
    dev.queue.writeBuffer(vertex, 0, positions as Float32Array<ArrayBuffer>);
    dev.queue.writeBuffer(index, 0, indices as Uint32Array<ArrayBuffer>);
    const indexCount = indices.length - (indices.length % 3);
    return { vertex, index, indexCount, bytes: vertex.size + index.size };
  }

  function deleteMesh(m: GpuMesh): void {
    m.vertex.destroy();
    m.index.destroy();
  }

  /** The rows to draw: exactly the live handles of the locked list, or every live instance. */
  function rowsOf(f: FrameRequest): number[] {
    const v = world.view();
    if (!f.draw) return Array.from({ length: v.count }, (_, r) => r);
    const rowOf = new Map<number, number>();
    for (let r = 0; r < v.count; r++) rowOf.set(v.handles[r], r);
    const rows: number[] = [];
    for (const h of f.draw.handles) {
      const r = rowOf.get(h);
      if (r !== undefined) rows.push(r);
    }
    return rows;
  }

  /** Records the frame's colour pass into `encoder`, uploading its instances and view-projection first. */
  function draw(dev: GPUDevice, encoder: GPUCommandEncoder, f: FrameRequest): Targets {
    const w = f.viewport.width > 0 ? f.viewport.width : width;
    const h = f.viewport.height > 0 ? f.viewport.height : height;
    if (!targets || targets.width !== w || targets.height !== h) {
      if (targets) destroyTargets(targets);
      targets = createTargets(dev, w, h);
    }
    const t = targets;

    // Group the drawable rows by (mesh, material); count the ones whose resources are absent.
    const v = world.view();
    const groups = new Map<GpuMesh, Map<number, number[]>>();
    let skipped = 0;
    let total = 0;
    for (const r of rowsOf(f)) {
      const mesh = meshes.get(v.meshes[r]);
      if (!mesh || !materials.has(v.materials[r])) {
        skipped++;
        continue;
      }
      let byMat = groups.get(mesh);
      if (!byMat) groups.set(mesh, (byMat = new Map()));
      const list = byMat.get(v.materials[r]);
      if (list) list.push(r);
      else byMat.set(v.materials[r], [r]);
      total++;
    }

    // Fill the staging copy group by group and upload it once.
    ensureInstances(dev, total);
    const f32 = new Float32Array(staging);
    const u32 = new Uint32Array(staging);
    const u8 = new Uint8Array(staging);
    const calls: { mesh: GpuMesh; first: number; count: number }[] = [];
    let at = 0;
    for (const [mesh, byMat] of groups) {
      for (const [mat, rows] of byMat) {
        const rgba = materials.get(mat)!;
        calls.push({ mesh, first: at, count: rows.length });
        for (const r of rows) {
          const o = at * (INSTANCE_BYTES / 4);
          f32.set(v.transforms.subarray(r * 16, r * 16 + 16), o);
          u32[o + 16] = v.entityIds[r];
          u8.set(rgba, (o + 17) * 4);
          at++;
        }
      }
    }
    if (total > 0) dev.queue.writeBuffer(instanceBuffer!, 0, staging, 0, total * INSTANCE_BYTES);
    mul(viewProj, f.projection, f.view);
    dev.queue.writeBuffer(uniform!, 0, viewProj);

    const pass = encoder.beginRenderPass({
      label: 'poof colour pass',
      colorAttachments: [
        { view: t.colorView, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' },
        { view: t.idsView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
      ],
      depthStencilAttachment: { view: t.depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    pass.setPipeline(pipeline!);
    pass.setBindGroup(0, bindGroup!);
    pass.setVertexBuffer(1, instanceBuffer!);
    let triangles = 0;
    for (const c of calls) {
      pass.setVertexBuffer(0, c.mesh.vertex);
      pass.setIndexBuffer(c.mesh.index, 'uint32');
      pass.drawIndexed(c.mesh.indexCount, c.count, 0, 0, c.first);
      triangles += (c.mesh.indexCount / 3) * c.count;
    }
    pass.end();
    last = { drawCalls: calls.length, triangles, instances: total, skipped };
    return t;
  }

  /** Destroys every GPU object this backend created (the device last) and forgets its resources. */
  function releaseAll(): void {
    for (const m of meshes.values()) deleteMesh(m);
    if (targets) destroyTargets(targets);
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
    instanceBuffer = undefined;
    instanceCapacity = 0;
    staging = new ArrayBuffer(0);
    uniform = undefined;
    pipeline = undefined;
    bindGroup = undefined;
    canvasContext = undefined;
    device = undefined;
  }

  function gpuBytes(): number {
    let n = instanceCapacity * INSTANCE_BYTES + (uniform ? UNIFORM_BYTES : 0);
    for (const m of meshes.values()) n += m.bytes;
    if (targets) n += targets.width * targets.height * TARGET_BYTES_PER_PIXEL;
    return n;
  }

  const lostDetail = (): string => `the WebGPU device is lost: ${lostMessage}`;

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      const unavailable = (detail: string): InitResult => ({ ok: false, reason: 'api-unavailable', detail });
      if (o.api !== 'webgpu') return unavailable(`the WebGPU backend draws api 'webgpu' only, not '${o.api}'`);
      if (!(o.width > 0 && o.height > 0)) return { ok: false, reason: 'init-failed', detail: 'width and height must be positive' };
      const gpu = typeof navigator === 'undefined' ? undefined : (navigator as Partial<Navigator>).gpu;
      if (!gpu) return unavailable('navigator.gpu is missing: this browser exposes no WebGPU');
      let adapter: GPUAdapter | null;
      try {
        adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
      } catch (e) {
        return unavailable(`navigator.gpu.requestAdapter threw: ${message(e)}`);
      }
      if (!adapter) return unavailable('navigator.gpu.requestAdapter returned no adapter');
      let dev: GPUDevice;
      try {
        dev = await adapter.requestDevice({ label: 'poof' });
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `requestDevice failed: ${message(e)}` };
      }
      device = dev;
      lostMessage = undefined;
      lostRejection = dev.lost.then((info) => {
        lostMessage = info.message !== '' ? info.message : `reason '${info.reason}'`;
        throw new Error(lostDetail());
      });
      lostRejection.catch(() => {}); // observed by `race`; this only keeps an unraced loss from being unhandled

      try {
        width = o.width;
        height = o.height;
        dev.pushErrorScope('validation');
        uniform = dev.createBuffer({ label: 'poof view-projection', size: UNIFORM_BYTES, usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST });
        const module = dev.createShaderModule({ label: 'poof wgsl', code: WGSL });
        const p = await race(dev.createRenderPipelineAsync(PIPELINE_LAYOUT(module)));
        pipeline = p;
        bindGroup = dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniform } }] });
        targets = createTargets(dev, width, height);
        ensureInstances(dev, 0);
        const error = await race(dev.popErrorScope());
        if (error) throw new Error(`validation: ${error.message}`);
        if (lostMessage !== undefined) throw new Error(lostDetail());
      } catch (e) {
        const detail = lostMessage !== undefined ? `the WebGPU device was lost during init: ${lostMessage}` : message(e);
        releaseAll();
        return { ok: false, reason: 'init-failed', detail };
      }

      if (o.canvas) {
        // Presentation only: a capture reads the offscreen targets, never the canvas.
        try {
          const ctx = o.canvas.getContext('webgpu') as GPUCanvasContext | null;
          ctx?.configure({ device: dev, format: COLOR_FORMAT, usage: TEXTURE_USAGE.RENDER_ATTACHMENT | TEXTURE_USAGE.COPY_DST, alphaMode: 'opaque' });
          canvasContext = ctx ?? undefined;
        } catch {
          canvasContext = undefined;
        }
      }

      const ai = adapter.info as GPUAdapterInfo | undefined;
      const named = ai ? (ai.description || [ai.vendor, ai.architecture, ai.device].filter((s) => s !== '').join(' ')) : '';
      const info: ExecutorInfo = { executor: 'poof', api: 'webgpu', adapter: named !== '' ? named : 'webgpu', features: [...FEATURES] };
      return { ok: true, info };
    },

    async applyResources(b: ResourceBatch) {
      if (b.seq !== resourceSeq + 1) {
        return { ok: false as const, reason: 'seq-gap' as const, detail: `expected seq ${resourceSeq + 1}, got ${b.seq}` };
      }
      const dev = device;
      if (!dev) return { ok: false as const, reason: 'failed' as const, detail: 'init has not succeeded' };
      // Validate every release against a shadow of the held ids first, so a refused batch changes nothing.
      const shadow = { mesh: new Set(meshes.keys()), material: new Set(materials.keys()) };
      for (const c of b.commands) {
        if (c.op === 'createMesh') shadow.mesh.add(c.id);
        else if (c.op === 'createMaterial') shadow.material.add(c.id);
        else if (!shadow[c.kind].delete(c.id)) {
          return { ok: false as const, reason: 'unknown-id' as const, detail: `release of ${c.kind} ${c.id}, which is not held` };
        }
      }
      if (lostMessage !== undefined) return { ok: false as const, reason: 'failed' as const, detail: lostDetail() };
      for (const c of b.commands) {
        if (c.op === 'createMesh') {
          const old = meshes.get(c.id);
          if (old) deleteMesh(old);
          meshes.set(c.id, createMesh(dev, c.positions, c.indices));
        } else if (c.op === 'createMaterial') {
          materials.set(c.id, [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]]);
        } else if (c.kind === 'mesh') {
          deleteMesh(meshes.get(c.id)!);
          meshes.delete(c.id);
        } else {
          materials.delete(c.id);
        }
      }
      resourceSeq = b.seq;
      return { ok: true as const, seq: resourceSeq };
    },

    applyWorld: (b) => world.apply(b),

    render(f: FrameRequest) {
      const dev = device;
      if (!dev || lostMessage !== undefined) return { drawn: false };
      const encoder = dev.createCommandEncoder({ label: 'poof render' });
      const t = draw(dev, encoder, f);
      if (canvasContext) {
        try {
          const out = canvasContext.getCurrentTexture();
          encoder.copyTextureToTexture({ texture: t.color }, { texture: out }, [Math.min(t.width, out.width), Math.min(t.height, out.height)]);
        } catch {
          canvasContext = undefined; // stop presenting; the offscreen frame is still drawn
        }
      }
      dev.queue.submit([encoder.finish()]);
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const dev = device;
      if (!dev) throw new Error('capture before a successful init');
      // Never read a lost device: its buffers would map to nothing, and that is not a measurement.
      if (lostMessage !== undefined) throw new Error(`capture failed: ${lostDetail()}`);
      dev.pushErrorScope('out-of-memory');
      dev.pushErrorScope('validation');
      let readback: GPUBuffer;
      let t: Targets;
      try {
        const encoder = dev.createCommandEncoder({ label: 'poof capture' });
        t = draw(dev, encoder, f);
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
      // The CPU keeps the material colours (4 bytes each) and the instance staging copy; no mesh data.
      return {
        drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances, skippedInstances: last.skipped,
        resourceBytes: { gpu: gpuBytes(), cpu: materials.size * 4 + staging.byteLength },
        appliedRevision: world.revision(), appliedResourceSeq: resourceSeq,
      };
    },

    destroy() {
      releaseAll();
      last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0 };
    },
  };
}

/** out = a * b, column-major 4x4. */
function mul(out: Float32Array, a: ArrayLike<number>, b: ArrayLike<number>): void {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
}
