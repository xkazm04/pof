import type { WorldChangeBatch } from './changes.ts';
import type { ApplyRefusal } from './world.ts';
import type { ResourceBatch, TextureTarget } from './resources.ts';
import type { FrameRequest } from './frame.ts';

export type GraphicsApi = 'webgl2' | 'webgpu' | 'cpu';
export type ExecutorId = 'playcanvas' | 'poof' | 'wgpu' | 'cpu';

/** The version of the three binary layouts (PRS2, PWC2, PFR2) and the executor rules below. A kernel built for another one is refused. */
export const BOUNDARY_VERSION = 2;

/** The maximum number of live instances when `ExecutorInit.capacity` is not given. Every executor uses it. */
export const DEFAULT_EXECUTOR_CAPACITY = 16384;

/** The message every executor throws (or rejects with) when a method other than init and destroy is called uninitialised. */
export const NOT_INITIALISED = 'executor is not initialised';

/** The error for a call before a successful `init` or after `destroy`. */
export const notInitialised = (): Error => new Error(NOT_INITIALISED);

/** The detail of a `busy` answer: `applyResources` while another call on the same executor has not settled. */
export const BUSY_DETAIL = 'another applyResources on this executor has not settled';

export interface ExecutorInit {
  /**
   * The presentation surface `render` draws to. An executor that needs it to create its context (every executor on
   * WebGL2, and PlayCanvas on WebGPU too) answers `api-unavailable` at `init` without one. An executor that creates its
   * device without it (Poof and the kernel on WebGPU) initialises: `capture` works and `render` answers
   * `{ drawn: false }`. The CPU reference presents nothing, with or without one.
   */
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
  /** The texture targets `createTexture` accepts on this device. */
  textureTargets: TextureTarget[];
  /** The largest texture side, and the largest viewport side, this device takes. */
  maxTextureSize: number;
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
  /** Textures on the GPU for textures applied through applyResources. */
  textureGpu?: number;
  /** CPU-side copies of that texture data still held after upload. */
  textureCpu?: number;
  /** Extra GPU copies a library needed to honour per-material sampler state; included in textureGpu. */
  textureVariantGpu?: number;
  /** Per-instance buffers on the GPU. */
  instanceGpu?: number;
  /** Per-instance staging held on the CPU side. */
  instanceCpu?: number;
  /** The render world's own row arrays (handles, entity ids, meshes, materials, parts, bounds, transforms). */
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
  /**
   * Draw calls, triangles and instances are of the last colour pass (render or capture). `drawCalls` is the executor's
   * own count and is not comparable across executors: the CPU reference, Poof and the kernel count their plan's draw
   * groups (a group whose part has no indices included), PlayCanvas reports what its library submitted.
   */
  drawCalls: number;
  triangles: number;
  instances: number;
  /** Rows of the last pass not drawn because their mesh, material or a texture the material names is not held, or their part does not exist. */
  skippedInstances: number;
  /** Handles of the last pass's locked list that were not live. */
  ignoredHandles: number;
  resourceBytes: ResourceBytes;
  appliedRevision: number;
  appliedResourceSeq: number;
  /** Bytes of the last resource batch that crossed into a separate memory (a WebAssembly kernel's linear memory): the encoded batch. Omitted by an executor with no such boundary. */
  lastBatchCopyBytes?: number;
  /** Further bytes the last resource batch's uploads copied inside that memory on their way to the GPU, as far as the executor can count them (a lower bound where a library hides its staging). Omitted when there is no such memory. */
  lastBatchStagedBytes?: number;
  /**
   * Why the last `render` answered `drawn: false`, or an asynchronous GPU error, with the frame number it belongs to;
   * omitted when the last render drew cleanly. A late error is kept only until the next `render` is issued (see Errors
   * in the contract): read it before rendering again.
   */
  lastRenderError?: { frame: number; message: string };
}

export type ResourceResult =
  | { ok: true; seq: number }
  | { ok: false; reason: 'seq-gap' | 'unknown-id' | 'failed' | 'busy'; detail: string };

/**
 * The executor contract (boundary version 2). Every executor obeys every rule below the same way; the trial's
 * conformance sequence checks them in a real browser.
 *
 * Lifecycle.
 * - Init first. Before a successful `init` and after `destroy`, every method except `init` and `destroy` fails
 *   the same way: a synchronous method throws `Error('executor is not initialised')` (`NOT_INITIALISED`), a
 *   promise-returning one rejects with it. That covers `applyWorld`, `applyResources`, `render`, `capture`,
 *   `stats`, `isLost` and `forceLoss`.
 * - One init per life. `init` on an initialised executor answers
 *   `{ ok: false, reason: 'init-failed', detail: 'already initialised' }` and changes nothing.
 * - `api-unavailable` only for a truly absent API, a canvas the executor needs and was not given (see
 *   `ExecutorInit.canvas`: needed on WebGL2 and by PlayCanvas; without one a WebGPU device of Poof or the kernel still
 *   initialises and only `render` answers `{ drawn: false }`), or a null adapter or context; any other exception
 *   during device creation answers `init-failed`.
 * - `destroy()` releases every GPU and library object, the world, the resource ledger and any kernel object, and
 *   is safe to call twice and before init. After it `init` may be called again and starts from revision 0, seq 0.
 *   On WebGL2 `destroy` loses the canvas's context (that is how its objects are released), and a lost context does
 *   not come back: the next `init` needs a new canvas, and `init` on the same one answers `init-failed`, saying so.
 * - `ExecutorInit.capacity` bounds the live instances (default `DEFAULT_EXECUTOR_CAPACITY`).
 *
 * Loss. After a context or device loss `isLost()` is true; `render` answers `{ drawn: false }`; `capture`
 * rejects with a message containing `lost`; `applyResources` answers `failed` with a detail containing `lost`;
 * `applyWorld` still works (the world is data) and `stats` still answers. An executor does not recover by
 * itself: recovery is `destroy` then `init` then replay, and the spine (the caller) keeps what is needed to
 * replay. A library that restores its device internally does not make the executor un-lost. `forceLoss()` loses
 * the context or device on purpose (`WEBGL_lose_context`, `device.destroy()`); the rules above then hold, and
 * `isLost()` is true as soon as `forceLoss` returns.
 *
 * Resources. `applyResources` answers `seq-gap` for a seq that is not the applied seq + 1, `unknown-id` only for
 * a release of an id it does not hold, and `failed` for a command that breaks a rule of `ResourceLedger.check`
 * (`commandViolation`, with the executor's `maxTextureSize`; a command a JavaScript caller shaped wrongly is `failed`
 * as `malformed`, never a throw) or a GPU or library object that could not be created.
 * The first broken rule in command order wins. Every refusal, `failed` included, means nothing changed: the objects
 * of a batch are created first and committed only when all of them succeeded.
 * - Rules of `commandViolation`, in the order they are checked (the kernel follows this order). Every create and
 *   release: `id` an integer in 1..4294967295. Mesh: a known layout; `vertices.length` a non-zero multiple of the
 *   layout's stride; on `pms1` the ten `decode` numbers finite as float32, the width the boundary carries (a number
 *   that overflows float32 is refused like infinity, here and in the material's uv); at least one LOD and one part; every LOD the same
 *   index width and part count; every part inside its index buffer with a count that is a multiple of 3; every index
 *   below the vertex count. Texture: a known target; a target the executor lists in `info.textureTargets` (an executor
 *   passes its list as `textureTargets` to `ResourceLedger.check`, so a batch naming a target the device lacks answers
 *   `failed` in command order like any other broken rule); sides integers of at least 1; at least one level and no more
 *   than a full chain; on a block target both sides multiples of 4; sides at most `maxTextureSize`; then every level
 *   exactly `levelBytes` long. Material: factor bytes 0..255; five texture ids, integers 0..4294967295 (0 for none);
 *   finite uv numbers; known `wrap`, `vertexColor` and `normalSpace`.
 * - One batch at a time. `applyResources` while another call on the same executor has not settled answers `busy`
 *   (`BUSY_DETAIL`) and changes nothing; the earlier call goes on as if the second had not been made.
 * - Replacement. Creating a mesh, texture or material under a held id replaces it when the batch commits; until
 *   then, and after a refused batch, the old one is drawn. Releasing a texture a material still names is allowed
 *   and makes that material's rows skip.
 *
 * Meshes. `pms1` (24 bytes a vertex, `PMS1_LAYOUT_OFFSETS`): position = `positionOffset + (q / 65535) *
 * positionScale`, uv = `uvOffset + (q / 65535) * uvScale`, with q the stored u16; normal and tangent are signed
 * normalised bytes, tangent w is the bitangent's sign (`bitangent = cross(normal, tangent.xyz) * w`), color0 is a
 * linear multiplier. `terrain` (20 bytes, `TERRAIN_LAYOUT_OFFSETS`): position and uv as stored f32; `decode` is
 * ignored. A world row draws `parts[row]` of its mesh at the frame's LOD for its handle (LOD 0 without a locked
 * list); a LOD past the mesh's last draws the last; a part the mesh does not have skips the row and counts it.
 *
 * Presence. A row is drawn only when its mesh, its material and every texture the material names are held
 * (`materialReady`); otherwise it is skipped and counted in `skippedInstances`. `applyWorld` never refuses for a
 * missing resource. A locked handle that is not live is ignored and counted in `ignoredHandles`.
 *
 * Vertex stage. `world = model * local`, then `clip = projection * view * world`, with the position invariant
 * (D6), so two meshes that share an edge in world space produce the same clip positions.
 *
 * Facing. A triangle whose vertices are counter-clockwise on screen (x right, y up) is front-facing and drawn; a
 * clockwise one is back-facing and culled. uv (0, 0) is the first texel of level 0 as stored, and v grows along
 * the stored rows.
 *
 * Shading. The colour is `shade()` of `shading.ts`: the base-colour texel, sampled with trilinear filtering, no
 * anisotropy and the material's wrap at uv = `mesh uv * scale + offset`, times the material's `baseColor`, times
 * color0 when `vertexColor` is `tint`. With `FrameRequest.debugRole`, the output is that role's stored texel bytes
 * as sampled, or 255, 0, 255 where the material has no texture in that role.
 *
 * Drawing. `render(f)` draws colour only, with a depth buffer for the depth test, to the presentation surface
 * (the canvas given at init) at `f.viewport` size, resizing the canvas backing store first when it differs. It
 * writes no id target and no readable depth target. It answers `{ drawn: true }` only when a frame was submitted
 * to the presentation surface; without a canvas (where `init` succeeded without one), on a loss or a presentation
 * failure it answers `{ drawn: false }` and `stats().lastRenderError` says why. The CPU reference has no
 * presentation surface: it draws into its own buffer and answers `{ drawn: true }`. `capture(f)` draws colour, entity ids and depth to
 * offscreen targets (created on the first capture) and reads them back.
 *
 * Viewport. A viewport side must be an integer in 1..`maxTextureSize`. For any other (0, a fraction, above the
 * limit): `render` answers `drawn: false` with a `lastRenderError` whose message contains `viewport`, and `capture`
 * rejects with a message containing `viewport`. Nothing is clamped, truncated or wrapped: `encodeFrame` refuses a
 * side that is not an integer in 0..4294967295, so a kernel never receives a size nobody asked for.
 *
 * Errors. `lastRenderError` names the frame number it belongs to; an executor ties an asynchronous GPU error to
 * the frame it submitted, not to whichever frame is current when the error arrives. A late error is kept only
 * until the next `render` is issued: a newer `render` that draws cleanly clears it, and an error that arrives for an
 * older frame after a newer one was issued is dropped. So a caller that needs to know whether a frame it was told
 * was drawn failed afterwards reads `stats().lastRenderError` before it calls `render` again.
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
  /** Loses the context or device on purpose; see Loss in the contract above. */
  forceLoss(): void;
  destroy(): void;
}
