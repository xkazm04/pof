/**
 * The Rust/wgpu kernel (`standard/kernels/poof-kernel`) behind the render boundary. Until the kernel is rebuilt for
 * boundary version 3 (the phase 3 plan's Task 13) every built kernel answers `boundary()` with version 2, and `init`
 * refuses it as a stale build (`kernel was built for boundary version 2, this adapter speaks boundary version 3; rebuild
 * with npm run trial:kernel`): nothing below this line runs against a real kernel in that window. This file is
 * the loader and the adapter: `init` imports the wasm-bindgen glue, instantiates the `.wasm`, checks that the kernel was
 * built for this boundary (`BOUNDARY_VERSION` and the three magics) and creates the kernel for `api`; every other call
 * encodes its argument with the render boundary's binary encodings (`encodeResources` PRS3, `encodeBatch` PWC3,
 * `encodeFrame` PFR3) and hands the bytes to the kernel, so the trial measures the real boundary cost. The world, the
 * draw plan and every GPU object live in the kernel.
 *
 * Which rules are enforced where.
 * - Here, in TypeScript: `busy` (an overlapping applyResources), then a lost kernel (`failed` naming the loss), then the
 *   shared `createResourceLedger().check` with the kernel's `{ maxTextureSize, textureTargets }`, against the ids of each
 *   kind this adapter has seen accepted. So `seq-gap`, `unknown-id` and `failed` and their order are identical to every
 *   other executor by construction, and a batch refused here never reaches the kernel. A world batch whose arrays
 *   disagree with their counts (which PWC3 cannot carry) is `malformed` here, as the world would say. A frame is held
 *   to the shared `frameViolation` with the kernel's `maxTextureSize` before it is encoded, in `render` and in `capture`:
 *   the viewport rule (a fractional side would arrive truncated in PFR3), `frame`, `tick` and `alpha`, the look check,
 *   the lighting and shadow bounds. `render` answers `drawn: false` with the rule's message in `lastRenderError`,
 *   `capture` rejects with it, and the frame never reaches the kernel, so the messages are every executor's by
 *   construction.
 * - In the kernel, in Rust: every refusal of the three decoders, and every rule of `commandViolation` and the ledger again
 *   (ids, sizes, indices below the vertex count, parts inside their index buffers, level lengths, the seq), because it
 *   must be memory-safe whatever it is given. A refusal from the kernel reaches the caller as `failed` with the kernel's
 *   reason; with this adapter in front it can only mean a GPU object could not be created or the two copies of the
 *   rules disagree. A kernel driven without this adapter has the ordering rules only from its own ledger (phase 4).
 *
 * Error strings from the kernel: `api-unavailable: ...` / `init-failed: ...` from create, `failed: <detail>` from
 * applyResources (a rejected promise), `<reason>:<index>` from applyWorld, `decode: <reason>` from render. A capture
 * that cannot be read rejects; it never returns data. Before init and after destroy every method but init and destroy
 * fails with `executor is not initialised`.
 *
 * Lives. Each successful init starts a life and `destroy` ends it. A batch is checked against its life before any
 * kernel method is called (the handle of an ended life is freed, and wasm-bindgen throws on it), so a destroy in the
 * same turn as `applyResources` answers `failed` naming the destroy; `busy` is kept per life, so a batch of an ended
 * life that settles late cannot open the next life to an overlapping batch.
 *
 * A kernel that aborts. The kernel is built with `panic = "abort"`, so a panic or any other trap reaches JavaScript as
 * a `WebAssembly.RuntimeError` and leaves the instance unusable: wasm-bindgen's glue keeps one instance per module, so
 * every executor of the page that loaded that glue shares it. The adapter recognises the error on every call it makes,
 * remembers it for the glue URL, and from then on asks the kernel nothing: `applyResources` answers `failed` with
 * "the kernel aborted (...)", `render` answers `drawn: false` with that as `lastRenderError` over the last stats it
 * read, `capture` rejects, `applyWorld` throws, `isLost` is true, `destroy` does not throw, and a later `init` on
 * the same glue answers `init-failed`. Not caught: a trap inside a kernel future that runs from a microtask (the wait
 * of a batch or a capture) is thrown at the page, and that call's promise never settles.
 */
import {
  BATCH_MAGIC, BOUNDARY_VERSION, BUSY_DETAIL, DEFAULT_EXECUTOR_CAPACITY, DESTROYED_IN_INIT, FRAME_MAGIC, INITIALISING, RESOURCES_MAGIC, createResourceLedger, encodeBatch, encodeFrame,
  encodeResources, frameViolation, notInitialised, presentSamplesViolation,
} from '@pof-std/engine-render3d';
import type {
  ApplyRefusal, Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, ResourceBatch, ResourceLedger, ResourceResult,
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
  /** Loses the device on purpose (WebGPU `device.destroy()`, WebGL2 `WEBGL_lose_context`). */
  force_loss(): void;
  release(): void;
  free(): void;
}

interface KernelGlue {
  default(o: { module_or_path: string }): Promise<{ memory: WebAssembly.Memory }>;
  /** Absent in a kernel built before the boundary handshake existed. */
  boundary?: () => string;
  Kernel: { create(canvas: unknown, api: string, width: number, height: number, capacity: number, maxInstanceBytes: number): Promise<KernelHandle> };
}

export interface WgpuExecutorOptions {
  /** URL of the wasm-bindgen glue, `pkg/poof_kernel.js`. */
  glueUrl: string;
  /** URL of `pkg/poof_kernel_bg.wasm`. */
  wasmUrl: string;
  /**
   * Test-only: an instance buffer limit in bytes below the device's `maxBufferSize`, so a test reaches the limit with a
   * small frame. Omitted, the device's limit applies.
   */
  maxInstanceBytes?: number;
}

const REFUSALS: readonly string[] = ['malformed', 'revision-gap', 'duplicate-handle', 'stale-handle', 'capacity'];
const DESTROYED_DETAIL = 'the executor was destroyed while the batch was being created';
/** Why the kernel instance loaded from a glue URL is unusable, once one of its calls trapped. One instance per glue module. */
const ABORTED = new Map<string, string>();
const abortDetail = (e: unknown): string =>
  `the kernel aborted (${message(e)}): its WebAssembly instance is unusable for every executor of this page; reload the page`;
const isTrap = (e: unknown): boolean => typeof WebAssembly !== 'undefined' && e instanceof WebAssembly.RuntimeError;
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const bytesOf = (buf: ArrayBuffer): Uint8Array => new Uint8Array(buf);

/** Splits `<reason><sep><rest>`; the whole string is the rest when there is no separator. */
function split(s: string, sep: string): [string, string] {
  const at = s.indexOf(sep);
  return at < 0 ? ['', s] : [s.slice(0, at), s.slice(at + sep.length)];
}

/** Why the kernel's boundary differs from this adapter's, naming both versions, or undefined when it is the same. */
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
  return `kernel was built for boundary version ${version}${magics}, this adapter speaks boundary version ${BOUNDARY_VERSION}; rebuild with npm run trial:kernel`;
}

/** The ids of each kind the kernel holds, as this adapter has seen batches accepted. */
interface HeldSets { mesh: Set<number>; material: Set<number>; texture: Set<number> }
const emptyHeld = (): HeldSets => ({ mesh: new Set(), material: new Set(), texture: new Set() });

export function createWgpuExecutor(o: WgpuExecutorOptions): Executor {
  let kernel: KernelHandle | undefined;
  let memory: WebAssembly.Memory | undefined;
  let info: ExecutorInfo | undefined;
  /** The canvas the kernel presents to on WebGPU: its context is unconfigured at destroy (wgpu does not). */
  let webgpuCanvas: HTMLCanvasElement | OffscreenCanvas | undefined;
  let width = 1;
  let height = 1;
  /** The `init` that has not settled: a second one is refused meanwhile, and `destroy` ends it by clearing this. */
  let starting: object | undefined;
  /** The current life: replaced by every init and every destroy, so a call can tell that its life has ended. */
  let life = { applying: false };
  let ledger: ResourceLedger = createResourceLedger();
  let held = emptyHeld();
  /** The last stats read from the kernel; what `stats()` answers from once the kernel has aborted. */
  let lastStats: ExecutorStats | undefined;
  /** The frame of the render that met the abort (or the first render after it). */
  let abortedFrame: number | undefined;
  /** What the last `render` was refused for here, before encoding (`refused`). Cleared by the next `render`. */
  let frameRefused: { frame: number; message: string } | undefined;
  /**
   * The shared frame rules, with the kernel's own limit: what every executor answers for this frame. It covers what the
   * encoding cannot carry (a fractional viewport side, a `tick` that is no u32: `encodeFrame` would throw) and what the
   * kernel would otherwise have to refuse itself (the look check, the lighting and shadow bounds).
   */
  const refused = (f: FrameRequest): string | undefined => frameViolation(f, { maxTextureSize: info?.maxTextureSize ?? 0 });

  const live = (): KernelHandle => {
    if (!kernel) throw notInitialised();
    return kernel;
  };

  const aborted = (): string | undefined => ABORTED.get(o.glueUrl);

  /** Remembers a trap for this glue's instance and answers its detail; undefined for any other error. */
  const trapped = (e: unknown): string | undefined => {
    if (!isTrap(e)) return undefined;
    const detail = aborted() ?? abortDetail(e);
    ABORTED.set(o.glueUrl, detail);
    return detail;
  };

  /**
   * The kernel's stats JSON as ExecutorStats. The adapter adds `wasmMemory` (the instance's memory, which only grows:
   * the largest size the kernel has needed so far, not what it uses now) and fills `lastBatchCopyBytes` and
   * `lastBatchStagedBytes` from the kernel's counts of the last batch that reached it.
   */
  const stats = (k: KernelHandle): ExecutorStats => {
    const raw = JSON.parse(k.stats()) as ExecutorStats & { lastBatchCopyBytes?: unknown; lastBatchStagedBytes?: unknown };
    const { lastBatchCopyBytes: copied, lastBatchStagedBytes: staged, ...s } = raw;
    if (memory) s.resourceBytes.wasmMemory = memory.buffer.byteLength;
    return {
      ...s,
      ...(typeof copied === 'number' ? { lastBatchCopyBytes: copied } : {}),
      ...(typeof staged === 'number' ? { lastBatchStagedBytes: staged } : {}),
    };
  };

  /** Records an accepted batch's creates and releases in the held sets, in command order. */
  function remember(b: ResourceBatch): void {
    for (const c of b.commands) {
      if (c.op === 'createMesh') held.mesh.add(c.id);
      else if (c.op === 'createMaterial') held.material.add(c.id);
      else if (c.op === 'createTexture') held.texture.add(c.id);
      else held[c.kind].delete(c.id);
    }
  }

  async function apply(k: KernelHandle, i: ExecutorInfo, mine: { applying: boolean }, b: ResourceBatch): Promise<ResourceResult> {
    // destroy ran in the same turn: the handle is freed, so the life is checked before any kernel method is called.
    if (life !== mine) return { ok: false, reason: 'failed', detail: DESTROYED_DETAIL };
    const gone = aborted();
    if (gone !== undefined) return { ok: false, reason: 'failed', detail: gone };
    let lost: boolean;
    try {
      lost = k.is_lost();
    } catch (e) {
      const detail = trapped(e);
      if (detail === undefined) throw e;
      return { ok: false, reason: 'failed', detail };
    }
    if (lost) return { ok: false, reason: 'failed', detail: `the ${i.api} device is lost` };
    const checked = ledger.check(b, held, { maxTextureSize: i.maxTextureSize, textureTargets: i.textureTargets });
    if (!checked.ok) return checked;
    let bytes: ArrayBuffer;
    try {
      bytes = encodeResources(b);
    } catch (e) {
      // Not reachable once the ledger accepted the batch (every rule the encoding needs is one of its rules); kept so
      // that an encoding failure is reported with its own reason.
      return { ok: false, reason: 'failed', detail: message(e) };
    }
    let seq: number;
    try {
      seq = Number(await k.apply_resources(bytesOf(bytes)));
    } catch (e) {
      const gone = trapped(e);
      if (gone !== undefined) return { ok: false, reason: 'failed', detail: gone };
      const [reason, detail] = split(message(e), ': ');
      return { ok: false, reason: 'failed', detail: reason === 'failed' ? detail : message(e) };
    }
    // destroy (and perhaps init) ran while the kernel worked: this batch belongs to a life that is over, so it must not
    // reach the new life's ledger and held ids.
    if (life !== mine) return { ok: false, reason: 'failed', detail: DESTROYED_DETAIL };
    ledger.commit(b);
    remember(b);
    return { ok: true, seq };
  }

  /** Unconfigures the canvas's WebGPU context: wgpu leaves it configured on a destroyed device, and Firefox then stops producing animation frames for the whole tab. */
  function unconfigure(canvas: HTMLCanvasElement | OffscreenCanvas | undefined): void {
    try {
      (canvas?.getContext('webgpu') as GPUCanvasContext | null | undefined)?.unconfigure();
    } catch {
      // A canvas that cannot be unconfigured is left to the page; nothing else holds it.
    }
  }

  /** One `init` that no other overlaps; `alive` answers false once `destroy` ended it. */
  async function start(i: ExecutorInit, alive: () => boolean): Promise<InitResult> {
    const ended: InitResult = { ok: false, reason: 'init-failed', detail: DESTROYED_IN_INIT };
    if (i.api !== 'webgpu' && i.api !== 'webgl2') {
      return { ok: false, reason: 'api-unavailable', detail: `the wgpu kernel draws api 'webgpu' and 'webgl2', not '${i.api}'` };
    }
    const badSamples = presentSamplesViolation(i.presentSamples);
    if (badSamples !== undefined) return { ok: false, reason: 'init-failed', detail: badSamples };
    let glue: KernelGlue;
    let mem: WebAssembly.Memory;
    try {
      glue = (await import(/* @vite-ignore */ o.glueUrl)) as KernelGlue;
      mem = (await glue.default({ module_or_path: o.wasmUrl })).memory;
    } catch (e) {
      return { ok: false, reason: 'init-failed', detail: `the kernel did not load from ${o.glueUrl}: ${message(e)}` };
    }
    if (!alive()) return ended;
    const mismatch = boundaryMismatch(glue);
    if (mismatch !== undefined) return { ok: false, reason: 'init-failed', detail: mismatch };
    // The glue keeps one WebAssembly instance per page: once it has aborted, no executor can start on it.
    const gone = aborted();
    if (gone !== undefined) return { ok: false, reason: 'init-failed', detail: gone };
    let k: KernelHandle;
    try {
      k = await glue.Kernel.create(i.canvas, i.api, i.width, i.height, i.capacity ?? DEFAULT_EXECUTOR_CAPACITY, o.maxInstanceBytes ?? 0);
    } catch (e) {
      const trap = trapped(e);
      if (trap !== undefined) return { ok: false, reason: 'init-failed', detail: trap };
      const [reason, detail] = split(message(e), ': ');
      return reason === 'api-unavailable'
        ? { ok: false, reason: 'api-unavailable', detail }
        : { ok: false, reason: 'init-failed', detail: reason === 'init-failed' ? detail : message(e) };
    }
    if (!alive()) {
      try {
        k.release();
        k.free();
      } catch (e) {
        trapped(e); // already unusable; nothing else holds it
      }
      // Unless a newer init has the canvas by now.
      if (i.api === 'webgpu' && !starting && !kernel) unconfigure(i.canvas);
      return ended;
    }
    // A kernel whose info lacks the boundary-2 fields is a stale build that passed the handshake: refuse it whole.
    let got: ExecutorInfo;
    try {
      got = JSON.parse(k.info()) as ExecutorInfo;
      if (!Array.isArray(got.textureTargets) || typeof got.maxTextureSize !== 'number' || !Array.isArray(got.features)) throw new Error('fields missing');
      // A kernel that names no anisotropy limit applies none.
      if (typeof got.maxAnisotropy !== 'number') got.maxAnisotropy = 1;
      // The kernel draws no skin1 mesh, whatever its info says: the ledger here refuses one as unsupported-layout
      // (the limits passed to it say no skinning), so a skin1 mesh never reaches the kernel's decoder.
      got.capabilities = { skinning: false };
    } catch (e) {
      const trap = trapped(e);
      try {
        k.release();
        k.free();
      } catch (inner) {
        // Already unusable; nothing else holds it.
        trapped(inner);
      }
      if (trap !== undefined) return { ok: false, reason: 'init-failed', detail: trap };
      return { ok: false, reason: 'init-failed', detail: `the kernel's info lacks textureTargets, maxTextureSize or features (${message(e)}); rebuild with npm run trial:kernel` };
    }
    kernel = k;
    memory = mem;
    webgpuCanvas = i.api === 'webgpu' ? i.canvas : undefined;
    width = i.width;
    height = i.height;
    life = { applying: false };
    ledger = createResourceLedger();
    held = emptyHeld();
    lastStats = undefined;
    abortedFrame = undefined;
    frameRefused = undefined;
    info = got;
    return { ok: true, info: { ...info, features: [...info.features], textureTargets: [...info.textureTargets], capabilities: { ...info.capabilities } } };
  }

  return {
    async init(i: ExecutorInit): Promise<InitResult> {
      if (kernel) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      if (starting) return { ok: false, reason: 'init-failed', detail: INITIALISING };
      const mine = (starting = {});
      try {
        return await start(i, () => starting === mine);
      } finally {
        if (starting === mine) starting = undefined;
      }
    },

    async applyResources(b: ResourceBatch): Promise<ResourceResult> {
      const k = live();
      const i = info!;
      const mine = life;
      if (mine.applying) return { ok: false, reason: 'busy', detail: BUSY_DETAIL };
      mine.applying = true;
      try {
        // Settle one microtask later at least, so a call made before this one returns sees it pending.
        await Promise.resolve();
        return await apply(k, i, mine, b);
      } finally {
        // This life's flag only: a batch of an ended life leaves the next life's alone.
        mine.applying = false;
      }
    },

    applyWorld(b: WorldChangeBatch) {
      const k = live();
      const gone = aborted();
      if (gone !== undefined) throw new Error(gone);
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
        const trap = trapped(e);
        if (trap !== undefined) throw new Error(trap);
        const [reason, index] = split(message(e), ':');
        if (!REFUSALS.includes(reason)) throw new Error(`the kernel refused a world batch: ${message(e)}`);
        return { ok: false as const, refusal: { reason: reason as ApplyRefusal['reason'], index: Number(index) } };
      }
    },

    render(f: FrameRequest) {
      const k = live();
      frameRefused = undefined;
      if (aborted() !== undefined) {
        abortedFrame = f.frame;
        return { drawn: false };
      }
      const bad = refused(f);
      if (bad !== undefined) {
        // `drawn: false` with the rule's message in the error, as the contract says; the frame is not encoded.
        frameRefused = { frame: f.frame, message: bad };
        return { drawn: false };
      }
      try {
        return { drawn: k.render(bytesOf(encodeFrame(f))) };
      } catch (e) {
        if (trapped(e) !== undefined) {
          abortedFrame = f.frame;
          return { drawn: false };
        }
        const [reason, detail] = split(message(e), ': ');
        throw new Error(reason === 'decode' ? `render: the kernel could not decode the frame: ${detail}` : `render: ${message(e)}`);
      }
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const k = live();
      const gone = aborted();
      if (gone !== undefined) throw new Error(`capture failed: ${gone}`);
      const bad = refused(f);
      if (bad !== undefined) throw new Error(`capture failed: ${bad}`);
      let bytes: unknown;
      try {
        bytes = await k.capture(bytesOf(encodeFrame(f)));
      } catch (e) {
        const trap = trapped(e);
        if (trap !== undefined) throw new Error(`capture failed: ${trap}`);
        throw e;
      }
      // The viewport rule held above, so the frame's viewport is the capture's size.
      const w = f.viewport.width;
      const h = f.viewport.height;
      const n = w * h;
      if (!(bytes instanceof Uint8Array) || bytes.length !== n * 12) {
        throw new Error(`capture failed: the kernel returned ${bytes instanceof Uint8Array ? bytes.length : typeof bytes} bytes for ${w}x${h}`);
      }
      const section = (k: number): ArrayBuffer => bytes.buffer.slice(bytes.byteOffset + k * n * 4, bytes.byteOffset + (k + 1) * n * 4) as ArrayBuffer;
      return { width: w, height: h, color: new Uint8Array(section(0)), entityIds: new Uint32Array(section(1)), depth: new Float32Array(section(2)) };
    },

    stats(): ExecutorStats {
      const k = live();
      if (aborted() === undefined) {
        try {
          lastStats = stats(k);
          // A render refused here never reached the kernel, whose stats still describe the frame before it.
          return frameRefused === undefined ? lastStats : { ...lastStats, lastRenderError: { ...frameRefused } };
        } catch (e) {
          if (trapped(e) === undefined) throw e;
        }
      }
      // The kernel cannot be asked any more: the last stats it gave (zeros when it gave none), with the abort as the reason
      // the last render did not draw.
      const base: ExecutorStats = lastStats ?? {
        drawCalls: 0, triangles: 0, instances: 0, skippedInstances: 0, ignoredHandles: 0, passes: {}, resourceBytes: {}, appliedRevision: 0, appliedResourceSeq: ledger.seq(),
      };
      return { ...base, resourceBytes: { ...base.resourceBytes }, lastRenderError: { frame: abortedFrame ?? 0, message: aborted()! } };
    },

    isLost() {
      const k = live();
      if (aborted() !== undefined) return true;
      try {
        return k.is_lost();
      } catch (e) {
        if (trapped(e) === undefined) throw e;
        return true;
      }
    },

    forceLoss() {
      const k = live();
      if (aborted() !== undefined) return; // nothing left to lose
      try {
        k.force_loss();
      } catch (e) {
        if (trapped(e) === undefined) throw e;
      }
    },

    destroy() {
      const k = kernel;
      const canvas = webgpuCanvas;
      starting = undefined;
      kernel = undefined;
      memory = undefined;
      info = undefined;
      webgpuCanvas = undefined;
      life = { applying: false };
      lastStats = undefined;
      abortedFrame = undefined;
      frameRefused = undefined;
      if (!k) return;
      // The kernel destroys its GPU objects and the device, and on WebGL2 loses its context through
      // WEBGL_lose_context, so the browser can reuse the context's slot. An aborted instance is not asked: its handle
      // and its GPU objects are left to the page, which has to be reloaded anyway.
      if (aborted() === undefined) {
        try {
          k.release();
          k.free();
        } catch (e) {
          if (trapped(e) === undefined) throw e;
        }
      }
      unconfigure(canvas);
    },
  };
}
