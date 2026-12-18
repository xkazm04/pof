/**
 * The Rust/wgpu kernel (`standard/kernels/poof-kernel`) behind the render boundary. This file is the loader and the
 * adapter: `init` imports the wasm-bindgen glue, instantiates the `.wasm` and creates the kernel for `api`; every
 * other call encodes its argument with the render boundary's binary encodings (`encodeResources`, `encodeBatch`,
 * `encodeFrame`) and hands the bytes to the kernel, so the trial measures the real boundary cost. The world, the
 * resource ledger and the draw plan live in the kernel, ported from `@pof-std/engine-render3d`.
 *
 * Error strings from the kernel: `api-unavailable: ...` / `init-failed: ...` from create, `<reason>: <detail>` from
 * applyResources, `<reason>:<index>` from applyWorld. A capture that cannot be read rejects; it never returns data.
 */
import { encodeBatch, encodeFrame, encodeResources } from '@pof-std/engine-render3d';
import type {
  ApplyRefusal, Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, ResourceBatch,
  WorldChangeBatch,
} from '@pof-std/engine-render3d';

/** The wasm-bindgen surface of `poof_kernel.js` this adapter uses (see the crate's `src/lib.rs`). */
interface KernelHandle {
  info(): string;
  apply_resources(bytes: Uint8Array): number;
  apply_world(bytes: Uint8Array): number;
  render(frame: Uint8Array): boolean;
  capture(frame: Uint8Array): Promise<unknown>;
  stats(): string;
  release(): void;
  free(): void;
}

interface KernelGlue {
  default(o: { module_or_path: string }): Promise<{ memory: WebAssembly.Memory }>;
  Kernel: { create(canvas: unknown, api: string, width: number, height: number): Promise<KernelHandle> };
}

export interface WgpuExecutorOptions {
  /** URL of the wasm-bindgen glue, `pkg/poof_kernel.js`. */
  glueUrl: string;
  /** URL of `pkg/poof_kernel_bg.wasm`. */
  wasmUrl: string;
}

const REFUSALS: readonly string[] = ['revision-gap', 'duplicate-handle', 'stale-handle', 'capacity'];
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const bytesOf = (buf: ArrayBuffer): Uint8Array => new Uint8Array(buf);

/** Splits `<reason><sep><rest>`; the whole string is the rest when there is no separator. */
function split(s: string, sep: string): [string, string] {
  const at = s.indexOf(sep);
  return at < 0 ? ['', s] : [s.slice(0, at), s.slice(at + sep.length)];
}

export function createWgpuExecutor(o: WgpuExecutorOptions): Executor {
  let kernel: KernelHandle | undefined;
  let width = 1;
  let height = 1;

  const live = (): KernelHandle => {
    if (!kernel) throw new Error('the wgpu kernel has not been initialised');
    return kernel;
  };

  return {
    async init(i: ExecutorInit): Promise<InitResult> {
      if (i.api !== 'webgpu' && i.api !== 'webgl2') {
        return { ok: false, reason: 'api-unavailable', detail: `the wgpu kernel draws api 'webgpu' and 'webgl2', not '${i.api}'` };
      }
      let glue: KernelGlue;
      let memory: WebAssembly.Memory;
      try {
        glue = (await import(/* @vite-ignore */ o.glueUrl)) as KernelGlue;
        memory = (await glue.default({ module_or_path: o.wasmUrl })).memory;
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `the kernel did not load from ${o.glueUrl}: ${message(e)}` };
      }
      try {
        kernel = await glue.Kernel.create(i.canvas, i.api, i.width, i.height);
      } catch (e) {
        const [reason, detail] = split(message(e), ': ');
        return reason === 'api-unavailable'
          ? { ok: false, reason: 'api-unavailable', detail }
          : { ok: false, reason: 'init-failed', detail: reason === 'init-failed' ? detail : message(e) };
      }
      width = i.width;
      height = i.height;
      const info = JSON.parse(kernel.info()) as ExecutorInfo;
      // Linear memory only grows, so its size at init is the floor of what the kernel costs in memory.
      info.features.push(`wasm-memory:${memory.buffer.byteLength}`);
      return { ok: true, info };
    },

    async applyResources(b: ResourceBatch) {
      if (!kernel) return { ok: false as const, reason: 'failed' as const, detail: 'init has not succeeded' };
      try {
        return { ok: true as const, seq: kernel.apply_resources(bytesOf(encodeResources(b))) };
      } catch (e) {
        const [reason, detail] = split(message(e), ': ');
        if (reason === 'seq-gap' || reason === 'unknown-id') return { ok: false as const, reason, detail };
        return { ok: false as const, reason: 'failed' as const, detail: reason === 'failed' ? detail : message(e) };
      }
    },

    applyWorld(b: WorldChangeBatch) {
      const k = live();
      try {
        return { ok: true as const, revision: k.apply_world(bytesOf(encodeBatch(b))) };
      } catch (e) {
        const [reason, index] = split(message(e), ':');
        if (!REFUSALS.includes(reason)) throw new Error(`the kernel refused a world batch: ${message(e)}`);
        return { ok: false as const, refusal: { reason: reason as ApplyRefusal['reason'], index: Number(index) } };
      }
    },

    render: (f: FrameRequest) => ({ drawn: kernel ? kernel.render(bytesOf(encodeFrame(f))) : false }),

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

    stats(): ExecutorStats {
      if (!kernel) {
        return { drawCalls: 0, triangles: 0, instances: 0, skippedInstances: 0, resourceBytes: {}, appliedRevision: 0, appliedResourceSeq: 0 };
      }
      const s = JSON.parse(kernel.stats()) as ExecutorStats;
      return { ...s, resourceBytes: {} };
    },

    isLost: () => false,

    destroy() {
      const k = kernel;
      kernel = undefined;
      if (!k) return;
      k.release();
      k.free();
    },
  };
}
