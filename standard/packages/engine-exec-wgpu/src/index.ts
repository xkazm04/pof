/**
 * The Rust/wgpu kernel (`standard/kernels/poof-kernel`) behind the render boundary. This file is the loader and the
 * adapter: `init` imports the wasm-bindgen glue, instantiates the `.wasm`, checks that the kernel was built for this
 * boundary (`BOUNDARY_VERSION` and the three magics) and creates the kernel for `api`; every other call encodes its
 * argument with the render boundary's binary encodings (`encodeResources`, `encodeBatch`, `encodeFrame`) and hands
 * the bytes to the kernel, so the trial measures the real boundary cost. The world, the resource ledger and the draw
 * plan live in the kernel, ported from `@pof-std/engine-render3d`.
 *
 * Error strings from the kernel: `api-unavailable: ...` / `init-failed: ...` from create, `<reason>: <detail>` from
 * applyResources (a rejected promise), `<reason>:<index>` from applyWorld, `decode: <reason>` from render. A capture
 * that cannot be read rejects; it never returns data. Before init and after destroy every method but init and
 * destroy fails with `executor is not initialised`.
 *
 * Boundary version 2: this adapter encodes PRS2, PWC2 and PFR2 and expects a kernel that reports boundary 2 and has
 * `force_loss`. The kernel source is still at boundary 1 until Task 14, so a built kernel is refused at init as a
 * stale build. `busy` (an overlapping applyResources) is answered here, before anything reaches the kernel.
 */
import {
  BATCH_MAGIC, BOUNDARY_VERSION, BUSY_DETAIL, DEFAULT_EXECUTOR_CAPACITY, FRAME_MAGIC, RESOURCES_MAGIC, encodeBatch, encodeFrame,
  encodeResources, notInitialised,
} from '@pof-std/engine-render3d';
import type {
  ApplyRefusal, Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, ResourceBatch, ResourceResult,
  WorldChangeBatch,
} from '@pof-std/engine-render3d';

/** The wasm-bindgen surface of `poof_kernel.js` this adapter uses (see the crate's `src/lib.rs`). */
interface KernelHandle {
  info(): string;
  apply_resources(bytes: Uint8Array): Promise<unknown>;
  apply_world(bytes: Uint8Array): number;
  render(frame: Uint8Array): boolean;
  capture(frame: Uint8Array): Promise<unknown>;
  stats(): string;
  is_lost(): boolean;
  /** Boundary 2: loses the device on purpose (WebGPU `device.destroy()`, WebGL2 `WEBGL_lose_context`). */
  force_loss(): void;
  release(): void;
  free(): void;
}

interface KernelGlue {
  default(o: { module_or_path: string }): Promise<{ memory: WebAssembly.Memory }>;
  /** Absent in a kernel built before the boundary handshake existed. */
  boundary?: () => string;
  Kernel: { create(canvas: unknown, api: string, width: number, height: number, capacity: number): Promise<KernelHandle> };
}

export interface WgpuExecutorOptions {
  /** URL of the wasm-bindgen glue, `pkg/poof_kernel.js`. */
  glueUrl: string;
  /** URL of `pkg/poof_kernel_bg.wasm`. */
  wasmUrl: string;
}

const REFUSALS: readonly string[] = ['malformed', 'revision-gap', 'duplicate-handle', 'stale-handle', 'capacity'];
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const bytesOf = (buf: ArrayBuffer): Uint8Array => new Uint8Array(buf);

/** Splits `<reason><sep><rest>`; the whole string is the rest when there is no separator. */
function split(s: string, sep: string): [string, string] {
  const at = s.indexOf(sep);
  return at < 0 ? ['', s] : [s.slice(0, at), s.slice(at + sep.length)];
}

/** Why the kernel's boundary differs from this adapter's, or undefined when it is the same. */
function boundaryMismatch(glue: KernelGlue): string | undefined {
  let b: { version?: unknown; batchMagic?: unknown; resourcesMagic?: unknown; frameMagic?: unknown } = {};
  try {
    if (typeof glue.boundary === 'function') b = JSON.parse(glue.boundary()) as typeof b;
  } catch {
    b = {};
  }
  const same = b.version === BOUNDARY_VERSION && b.batchMagic === BATCH_MAGIC && b.resourcesMagic === RESOURCES_MAGIC
    && b.frameMagic === FRAME_MAGIC;
  if (same) return undefined;
  const version = typeof b.version === 'number' ? String(b.version) : 'unknown';
  const magics = b.version === BOUNDARY_VERSION ? ' (its format magics differ)' : '';
  return `kernel was built for boundary version ${version}${magics}; rebuild with npm run trial:kernel`;
}

export function createWgpuExecutor(o: WgpuExecutorOptions): Executor {
  let kernel: KernelHandle | undefined;
  let memory: WebAssembly.Memory | undefined;
  /** The canvas the kernel presents to on WebGPU: its context is unconfigured at destroy (wgpu does not). */
  let webgpuCanvas: HTMLCanvasElement | OffscreenCanvas | undefined;
  let width = 1;
  let height = 1;
  let applying = false;

  const live = (): KernelHandle => {
    if (!kernel) throw notInitialised();
    return kernel;
  };

  const stats = (k: KernelHandle): ExecutorStats => {
    const s = JSON.parse(k.stats()) as ExecutorStats;
    if (memory) s.resourceBytes.wasmMemory = memory.buffer.byteLength;
    return s;
  };

  async function apply(k: KernelHandle, b: ResourceBatch): Promise<ResourceResult> {
    let bytes: ArrayBuffer;
    try {
      bytes = encodeResources(b);
    } catch (e) {
      // A batch the encoding cannot carry (a colour outside 0..255, an unknown enumeration): refused in the kernel's
      // order (a loss, then a seq gap, then the rule), and nothing reaches the kernel.
      if (k.is_lost()) return { ok: false, reason: 'failed', detail: 'the graphics device is lost' };
      const applied = stats(k).appliedResourceSeq;
      if (b.seq !== applied + 1) return { ok: false, reason: 'seq-gap', detail: `expected seq ${applied + 1}, got ${b.seq}` };
      return { ok: false, reason: 'failed', detail: message(e) };
    }
    try {
      return { ok: true, seq: Number(await k.apply_resources(bytesOf(bytes))) };
    } catch (e) {
      const [reason, detail] = split(message(e), ': ');
      if (reason === 'seq-gap' || reason === 'unknown-id') return { ok: false, reason, detail };
      return { ok: false, reason: 'failed', detail: reason === 'failed' ? detail : message(e) };
    }
  }

  return {
    async init(i: ExecutorInit): Promise<InitResult> {
      if (kernel) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      if (i.api !== 'webgpu' && i.api !== 'webgl2') {
        return { ok: false, reason: 'api-unavailable', detail: `the wgpu kernel draws api 'webgpu' and 'webgl2', not '${i.api}'` };
      }
      let glue: KernelGlue;
      let mem: WebAssembly.Memory;
      try {
        glue = (await import(/* @vite-ignore */ o.glueUrl)) as KernelGlue;
        mem = (await glue.default({ module_or_path: o.wasmUrl })).memory;
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `the kernel did not load from ${o.glueUrl}: ${message(e)}` };
      }
      const mismatch = boundaryMismatch(glue);
      if (mismatch !== undefined) return { ok: false, reason: 'init-failed', detail: mismatch };
      let k: KernelHandle;
      try {
        k = await glue.Kernel.create(i.canvas, i.api, i.width, i.height, i.capacity ?? DEFAULT_EXECUTOR_CAPACITY);
      } catch (e) {
        const [reason, detail] = split(message(e), ': ');
        return reason === 'api-unavailable'
          ? { ok: false, reason: 'api-unavailable', detail }
          : { ok: false, reason: 'init-failed', detail: reason === 'init-failed' ? detail : message(e) };
      }
      kernel = k;
      memory = mem;
      webgpuCanvas = i.api === 'webgpu' ? i.canvas : undefined;
      width = i.width;
      height = i.height;
      applying = false;
      const info = JSON.parse(k.info()) as ExecutorInfo;
      return { ok: true, info };
    },

    async applyResources(b: ResourceBatch): Promise<ResourceResult> {
      const k = live();
      if (applying) return { ok: false, reason: 'busy', detail: BUSY_DETAIL };
      applying = true;
      try {
        // Settle one microtask later at least, so a call made before this one returns sees it pending.
        await Promise.resolve();
        return await apply(k, b);
      } finally {
        applying = false;
      }
    },

    applyWorld(b: WorldChangeBatch) {
      const k = live();
      let bytes: ArrayBuffer;
      try {
        bytes = encodeBatch(b);
      } catch {
        // The arrays disagree with their counts, which the encoding cannot carry: 'malformed', as the world says.
        return { ok: false as const, refusal: { reason: 'malformed' as const, index: 0 } };
      }
      try {
        return { ok: true as const, revision: k.apply_world(bytesOf(bytes)) };
      } catch (e) {
        const [reason, index] = split(message(e), ':');
        if (!REFUSALS.includes(reason)) throw new Error(`the kernel refused a world batch: ${message(e)}`);
        return { ok: false as const, refusal: { reason: reason as ApplyRefusal['reason'], index: Number(index) } };
      }
    },

    render(f: FrameRequest) {
      const k = live();
      try {
        return { drawn: k.render(bytesOf(encodeFrame(f))) };
      } catch (e) {
        const [reason, detail] = split(message(e), ': ');
        throw new Error(reason === 'decode' ? `render: the kernel could not decode the frame: ${detail}` : `render: ${message(e)}`);
      }
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const bytes = await live().capture(bytesOf(encodeFrame(f)));
      const w = f.viewport.width > 0 ? f.viewport.width : width;
      const h = f.viewport.height > 0 ? f.viewport.height : height;
      const n = w * h;
      if (!(bytes instanceof Uint8Array) || bytes.length !== n * 12) {
        throw new Error(`capture failed: the kernel returned ${bytes instanceof Uint8Array ? bytes.length : typeof bytes} bytes for ${w}x${h}`);
      }
      const section = (k: number): ArrayBuffer => bytes.buffer.slice(bytes.byteOffset + k * n * 4, bytes.byteOffset + (k + 1) * n * 4) as ArrayBuffer;
      return { width: w, height: h, color: new Uint8Array(section(0)), entityIds: new Uint32Array(section(1)), depth: new Float32Array(section(2)) };
    },

    stats: (): ExecutorStats => stats(live()),

    isLost: () => live().is_lost(),

    forceLoss: () => live().force_loss(),

    destroy() {
      const k = kernel;
      const canvas = webgpuCanvas;
      kernel = undefined;
      memory = undefined;
      webgpuCanvas = undefined;
      if (!k) return;
      k.release();
      k.free();
      // wgpu leaves the canvas's WebGPU context configured on a destroyed device. Firefox then stops producing
      // animation frames for the whole tab, so the context is unconfigured here, as every other executor does.
      try {
        (canvas?.getContext('webgpu') as GPUCanvasContext | null | undefined)?.unconfigure();
      } catch {
        // A canvas that cannot be unconfigured is left to the page; nothing else holds it.
      }
    },
  };
}
