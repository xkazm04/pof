import type { WorldChangeBatch } from './changes.ts';
import type { ApplyRefusal } from './world.ts';
import type { ResourceBatch } from './resources.ts';
import type { FrameRequest } from './frame.ts';

export type GraphicsApi = 'webgl2' | 'webgpu' | 'cpu';
export type ExecutorId = 'playcanvas' | 'poof' | 'wgpu' | 'cpu';

/** The version of the three binary layouts and the executor rules below. A kernel built for another one is refused. */
export const BOUNDARY_VERSION = 1;

/** The maximum number of live instances when `ExecutorInit.capacity` is not given. Every executor uses it. */
export const DEFAULT_EXECUTOR_CAPACITY = 16384;

/** The message every executor throws (or rejects with) when a method other than init and destroy is called uninitialised. */
export const NOT_INITIALISED = 'executor is not initialised';

/** The error for a call before a successful `init` or after `destroy`. */
export const notInitialised = (): Error => new Error(NOT_INITIALISED);

export interface ExecutorInit {
  /** The presentation surface `render` draws to. Without one, `render` answers `{ drawn: false }`. */
  canvas?: HTMLCanvasElement | OffscreenCanvas;
  api: GraphicsApi;
  width: number;
  height: number;
  /** The maximum number of live instances; default `DEFAULT_EXECUTOR_CAPACITY`. */
  capacity?: number;
}

export interface ExecutorInfo {
  executor: ExecutorId;
  api: GraphicsApi;
  adapter: string;
  features: string[];
}

export type InitResult =
  | { ok: true; info: ExecutorInfo }
  | { ok: false; reason: 'api-unavailable' | 'init-failed'; detail: string };

export interface Capture {
  width: number;
  height: number;
  /** RGBA8, row 0 is the top row. */
  color: Uint8Array;
  /** 0 where nothing was drawn. */
  entityIds: Uint32Array;
  /** 0 near .. 1 far, 1 where nothing was drawn. */
  depth: Float32Array;
}

/**
 * Bytes an executor holds, by what they are for. Every entry has the same scope in every executor. An entry the
 * executor cannot determine is omitted, never zeroed; an entry it knows to hold nothing is 0.
 */
export interface ResourceBytes {
  /** Vertex and index buffers on the GPU for meshes applied through applyResources. */
  meshGpu?: number;
  /** CPU-side copies of that mesh data still held after upload. */
  meshCpu?: number;
  /** Per-instance buffers on the GPU. */
  instanceGpu?: number;
  /** Per-instance staging held on the CPU side. */
  instanceCpu?: number;
  /** The render world's own row arrays (handles, entity ids, meshes, materials, bounds, transforms). */
  worldCpu?: number;
  /** Targets render() needs beyond the canvas itself (depth buffer, MSAA). */
  presentTargetsGpu?: number;
  /** Targets only capture() uses. */
  captureTargetsGpu?: number;
  /** A device-wide total tracked by an adopted library; overlaps the entries above. */
  libraryGpu?: number;
  /** Current size of the WebAssembly memory. */
  wasmMemory?: number;
}

export interface ExecutorStats {
  /** Draw calls, triangles and instances are of the last colour pass (render or capture). */
  drawCalls: number;
  triangles: number;
  instances: number;
  /** Instances not drawn because their mesh or material is not present yet. */
  skippedInstances: number;
  resourceBytes: ResourceBytes;
  appliedRevision: number;
  appliedResourceSeq: number;
  /** Why the last `render` answered `drawn: false`; omitted when it drew. */
  lastRenderError?: string;
}

export type ResourceResult =
  | { ok: true; seq: number }
  | { ok: false; reason: 'seq-gap' | 'unknown-id' | 'failed'; detail: string };

/**
 * The executor contract. Every executor obeys every rule below the same way; the trial's conformance sequence
 * checks them in a real browser.
 *
 * Lifecycle.
 * - Init first. Before a successful `init` and after `destroy`, every method except `init` and `destroy` fails
 *   the same way: a synchronous method throws `Error('executor is not initialised')` (`NOT_INITIALISED`), a
 *   promise-returning one rejects with it. That covers `applyWorld`, `applyResources`, `render`, `capture`,
 *   `stats` and `isLost`.
 * - One init per life. `init` on an initialised executor answers
 *   `{ ok: false, reason: 'init-failed', detail: 'already initialised' }` and changes nothing.
 * - `api-unavailable` only for a truly absent API, a missing canvas, or a null adapter or context; any other
 *   exception during device creation answers `init-failed`.
 * - `destroy()` releases every GPU and library object, the world, the resource ledger and any kernel object, and
 *   is safe to call twice and before init. After it `init` may be called again and starts from revision 0, seq 0.
 * - `ExecutorInit.capacity` bounds the live instances (default `DEFAULT_EXECUTOR_CAPACITY`).
 *
 * Loss. After a context or device loss `isLost()` is true; `render` answers `{ drawn: false }`; `capture`
 * rejects with a message containing `lost`; `applyResources` answers `failed` with a detail containing `lost`;
 * `applyWorld` still works (the world is data) and `stats` still answers. An executor does not recover by
 * itself: recovery is `destroy` then `init` then replay, and the spine (the caller) keeps what is needed to
 * replay. A library that restores its device internally does not make the executor un-lost.
 *
 * Resources. `applyResources` answers `seq-gap` for a seq that is not the applied seq + 1, `unknown-id` only for
 * a release of an id it does not hold, and `failed` for a command that breaks a rule of `ResourceLedger.check`
 * or a GPU or library object that could not be created. Every refusal, `failed` included, means nothing changed:
 * the objects of a batch are created first and committed only when all of them succeeded.
 *
 * World. `applyWorld` never refuses for a missing resource. `render` and `capture` skip an instance whose mesh
 * or material is not present and count it in `skippedInstances`.
 *
 * Drawing. `render(f)` draws colour only, with a depth buffer for the depth test, to the presentation surface
 * (the canvas given at init) at `f.viewport` size, resizing the canvas backing store first when it differs. It
 * writes no id target and no readable depth target. It answers `{ drawn: true }` only when a frame was submitted
 * to the presentation surface; without a canvas, on a loss or a presentation failure it answers
 * `{ drawn: false }` and `stats().lastRenderError` says why. `capture(f)` draws colour, entity ids and depth to
 * offscreen targets (created on the first capture) and reads them back.
 *
 * Ties. The depth test is strict "nearer wins"; at exactly equal depth the fragment drawn first wins. Draw order
 * is the plan's group order (`planDraw`), then row order within a group. A pixel centre exactly on an edge
 * shared by two triangles belongs to one of them (the top-left fill rule).
 */
export interface Executor {
  init(o: ExecutorInit): Promise<InitResult>;
  applyResources(b: ResourceBatch): Promise<ResourceResult>;
  applyWorld(b: WorldChangeBatch): { ok: true; revision: number } | { ok: false; refusal: ApplyRefusal };
  render(f: FrameRequest): { drawn: boolean };
  capture(f: FrameRequest): Promise<Capture>;
  stats(): ExecutorStats;
  isLost(): boolean;
  destroy(): void;
}
