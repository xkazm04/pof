import type { WorldChangeBatch } from './changes.ts';
import type { ApplyRefusal } from './world.ts';
import type { ResourceBatch, TextureTarget } from './resources.ts';
import type { FrameRequest } from './frame.ts';
import type { PoseBatch, PoseResult } from './skinning.ts';

export type GraphicsApi = 'webgl2' | 'webgpu' | 'cpu';
export type ExecutorId = 'playcanvas' | 'poof' | 'wgpu' | 'cpu';

/**
 * The version of the three binary layouts (PRS3, PWC3, PFR3) and the executor rules below. There is one version at a
 * time: a decoder refuses a buffer of another version as `bad-version`, with a detail naming the buffer's version and
 * its own, and a kernel built for another one is refused at init with a message naming both versions.
 */
export const BOUNDARY_VERSION = 3;

/**
 * The feature string of an executor that compiles against this version and still draws as version 2 did: unlit base
 * colour, every material opaque, no tint, no light sample, no shadow pass, and of the debug outputs the stored roles
 * only. It accepts the new fields and ignores them, and it applies every refusal of `frameViolation`, the look check
 * among them. The conformance sequence records the steps that need version 3 drawing as not run for it. An executor
 * drops the string when its lit drawing lands; from then on no rule below is optional for it.
 */
export const BOUNDARY_2_DRAWING = 'boundary-v2-drawing';

/**
 * Feature strings of an executor that draws lit but has no shadow map, or samples no texture levels (the CPU reference
 * has neither): the conformance steps that need one are recorded as not run for it, with the string as the reason.
 */
export const NO_SHADOW_MAP = 'no-shadow-map';
export const NO_TEXTURE_LEVELS = 'no-texture-levels';

/** The maximum number of live instances when `ExecutorInit.capacity` is not given. Every executor uses it. */
export const DEFAULT_EXECUTOR_CAPACITY = 16384;

/** The message every executor throws (or rejects with) when a method other than init and destroy is called uninitialised. */
export const NOT_INITIALISED = 'executor is not initialised';

/** The error for a call before a successful `init` or after `destroy`. */
export const notInitialised = (): Error => new Error(NOT_INITIALISED);

/** Why `init` refuses a `presentSamples`, or undefined for one it takes (omitted, 1 or 4). Every executor asks it, one that draws a single sample whatever it is given too. */
export const presentSamplesViolation = (samples: unknown): string | undefined =>
  samples === undefined || samples === 1 || samples === 4 ? undefined : `presentSamples must be 1 or 4, not ${String(samples)}`;

/** The detail of an `init` made while an earlier `init` of the same executor has not settled. */
export const INITIALISING = 'another init on this executor has not settled';

/** The detail of an `init` whose executor was destroyed before it settled. */
export const DESTROYED_IN_INIT = 'the executor was destroyed while it was initialising';

/** The detail of a `busy` answer: `applyResources` while another call on the same executor has not settled. */
export const BUSY_DETAIL = 'another applyResources on this executor has not settled';

export interface ExecutorInit {
  /**
   * The presentation surface `render` draws to. Whether `init` needs one depends on the executor and the API, and
   * there are exactly three cases:
   *  - It is needed to create the context (every executor on WebGL2, and PlayCanvas on WebGPU too): without one `init`
   *    answers `api-unavailable`.
   *  - The device is created without it (Poof and the kernel on WebGPU): without one `init` succeeds, `capture` works
   *    and `render` answers `{ drawn: false }` with a `lastRenderError` saying there is no surface.
   *  - There is nothing to present to (the CPU reference): `init` succeeds with or without one, and `render` draws into
   *    the executor's own buffer and answers `{ drawn: true }`.
   */
  canvas?: HTMLCanvasElement | OffscreenCanvas;
  api: GraphicsApi;
  width: number;
  height: number;
  /** The maximum number of live instances; default `DEFAULT_EXECUTOR_CAPACITY`. */
  capacity?: number;
  /**
   * Samples per pixel of `render`: 1 (the default) or 4. A presentation option, chosen at init and not by the look or
   * the frame (see Presentation in the contract below and `PRESENTATION_PROFILES`). `capture` is single-sampled
   * whatever it is.
   */
  presentSamples?: 1 | 4;
}

/**
 * The presentation profiles: how `render` presents, independent of the look. `locked` is every comparison, capture,
 * conformance run and locked baseline: one sample a pixel. `desktop-hq` is the high-quality desktop profile: 4x
 * multisampling, which smooths thin geometry (roof trims, the mill's sail rods, lantern supports) and costs the
 * multisampled colour and depth targets (58 MB at 1920 x 1080 on WebGPU, measured in Task 10b), which `presentTargetsGpu`
 * counts. Ledger R48, Astra round 10, section 3.
 */
export const PRESENTATION_PROFILES: { readonly locked: { readonly presentSamples: 1 }; readonly 'desktop-hq': { readonly presentSamples: 4 } } =
  /* @__PURE__ */ Object.freeze({ locked: Object.freeze({ presentSamples: 1 as const }), 'desktop-hq': Object.freeze({ presentSamples: 4 as const }) });
export type PresentationProfile = keyof typeof PRESENTATION_PROFILES;

export interface ExecutorInfo {
  executor: ExecutorId;
  api: GraphicsApi;
  adapter: string;
  /** What the executor does and does not do, as strings a harness reads; `BOUNDARY_2_DRAWING` is one of them. */
  features: string[];
  /** The texture targets `createTexture` accepts on this device. */
  textureTargets: TextureTarget[];
  /** The largest texture side, viewport side and shadow map side this device takes. */
  maxTextureSize: number;
  /**
   * The most anisotropy this executor applies on this device: 1 when it applies none. In a lit frame it samples with
   * `min(look.anisotropy, maxAnisotropy)`, so a harness reads here what was applied.
   */
  maxAnisotropy: number;
  /**
   * The samples per pixel `render` draws with: what `ExecutorInit.presentSamples` asked for, or less where the API grants
   * less (a WebGL2 context's own count when it multisamples). Omitted by an executor that has not taken up the option
   * (it draws one sample a pixel). The world page answers it with every result, so a recorded run states how it was
   * presented and a replay can refuse to compare a multisampled presentation with a locked one.
   */
  presentSamples?: number;
  /**
   * What the executor can draw beyond every rule of the contract, each stated true or false (never omitted, so a
   * harness tells "cannot" from "did not say"). `skinning`: it draws `skin1` meshes and takes `applyPoses` (see
   * Skinning in the contract below); false, it refuses a `skin1` mesh as `unsupported-layout`.
   */
  capabilities: ExecutorCapabilities;
}

export interface ExecutorCapabilities {
  skinning: boolean;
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
  /** The render world's own row arrays (handles, entity ids, meshes, materials, parts, bounds, transforms, tints, light samples). */
  worldCpu?: number;
  /** Targets render() needs beyond the canvas itself (depth buffer, MSAA). */
  presentTargetsGpu?: number;
  /** Targets only capture() uses. */
  captureTargetsGpu?: number;
  /** The shadow map: its depth texture at the size of the last frame that carried a shadow block. 0 before the first such frame. */
  shadowMapGpu?: number;
  /** A device-wide total tracked by an adopted library; overlaps the entries above. */
  libraryGpu?: number;
  /** Current size of the WebAssembly memory. */
  wasmMemory?: number;
}

/** What one pass of the last frame submitted. */
export interface PassStats {
  drawCalls: number;
  triangles: number;
  instances: number;
}

export interface ExecutorStats {
  /**
   * Draw calls, triangles and instances are of the last colour pass (render or capture): the same figures as
   * `passes.colour`. `drawCalls` is the executor's own count and is not comparable across executors: the CPU reference,
   * Poof and the kernel count their plan's draw groups (a group whose part has no indices included), PlayCanvas reports
   * what its library submitted.
   */
  drawCalls: number;
  triangles: number;
  instances: number;
  /** Rows of the last colour pass not drawn because their mesh, material or a texture the material names is not held, or their part does not exist. */
  skippedInstances: number;
  /** Handles of the last colour pass's locked list that were not live. */
  ignoredHandles: number;
  /**
   * The last frame, pass by pass: `colour`, `shadow` (the shadow map, drawn only for a frame with a shadow block) and
   * `id` (the entity id pass of a capture). A pass that did not run is omitted, never zeroed: `render` runs no id pass,
   * a frame without a shadow block no shadow pass, and an executor that writes ids in the pass that writes colour has no
   * id pass to report. Empty before the first frame.
   */
  passes: { colour?: PassStats; shadow?: PassStats; id?: PassStats };
  /**
   * Pipelines compiled (WebGPU) or programs linked (WebGL2) so far in this life, each counted once when it is created,
   * so the budget of 24 to 30 compiled combinations per look is counted and not estimated. Omitted by an executor that
   * cannot count them; 0 for one that compiles none.
   */
  pipelines?: number;
  resourceBytes: ResourceBytes;
  appliedRevision: number;
  appliedResourceSeq: number;
  /** The last applied pose batch's seq, 0 before the first. Omitted by an executor without the skinning capability. */
  appliedPoseSeq?: number;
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
 * The executor contract (boundary version 3). Every executor obeys every rule below the same way; the trial's
 * conformance sequence checks them in a real browser. The principle: the spine decides and the executor obeys. What is
 * drawn, in which look, under which light, with which shadow projection and which casters all arrive in the locked
 * frame, and an executor has no default for any of it.
 *
 * Lifecycle.
 * - Init first. Before a successful `init` and after `destroy`, every method except `init` and `destroy` fails
 *   the same way: a synchronous method throws `Error('executor is not initialised')` (`NOT_INITIALISED`), a
 *   promise-returning one rejects with it. That covers `applyWorld`, `applyResources`, `render`, `capture`,
 *   `stats`, `isLost`, `forceLoss` and `applyPoses` where there is one.
 * - One init per life. `init` on an initialised executor answers
 *   `{ ok: false, reason: 'init-failed', detail: 'already initialised' }` and changes nothing. One made while an earlier
 *   `init` has not settled answers `init-failed` with `INITIALISING`; the earlier one goes on. `destroy` while an `init`
 *   has not settled ends it: it answers `init-failed` with `DESTROYED_IN_INIT` and what it made is released.
 * - `api-unavailable` only for a truly absent API, a canvas the executor needs to create its context and was not given
 *   (the first case of `ExecutorInit.canvas`), or a null adapter or context; any other exception during device creation
 *   answers `init-failed`. A missing canvas is never both: where the context needs it `init` refuses, and where it does
 *   not `init` succeeds and only `render` answers `{ drawn: false }` (the second case), or draws into the executor's own
 *   buffer (the CPU reference, the third).
 * - `destroy()` releases every GPU and library object, the world, the resource ledger and any kernel object, and
 *   is safe to call twice and before init. After it `init` may be called again and starts from revision 0, seq 0.
 *   On WebGL2 `destroy` loses the canvas's context (that is how its objects are released), and a lost context does
 *   not come back: the next `init` needs a new canvas, and `init` on the same one answers `init-failed`, saying so.
 * - `ExecutorInit.capacity` bounds the live instances (default `DEFAULT_EXECUTOR_CAPACITY`).
 * - Presentation. `ExecutorInit.presentSamples` (1 or 4, default 1) is how `render` presents: 4 multisamples the colour
 *   and depth of `render` and resolves them to the surface. It is look-independent and chosen at init, not by the frame,
 *   so a frame shades the same pixels' centres either way; `capture` is always single-sampled (an entity id or a depth
 *   cannot be resolved), so every comparison, conformance step and locked baseline is single-sampled. Any other value
 *   answers `init-failed` naming it (`presentSamplesViolation`). `info.presentSamples` is what `render` applies, and `presentTargetsGpu` counts the
 *   multisampled targets. An executor that has not taken up the option omits `info.presentSamples` and presents single-
 *   sampled.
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
 *   release: `id` an integer in 1..4294967295. Mesh: a known layout; on `skin1` an executor that draws it (see
 *   Skinning); `vertices.length` a non-zero multiple of the layout's stride; on `pms1` and `skin1` the ten `decode`
 *   numbers finite as float32, the width the boundary carries (a number that overflows float32 is refused like
 *   infinity, here and in the material's uv); on `skin1` every vertex's weights totalling 255; at least one LOD and one part; every LOD the same
 *   index width and part count; every part inside its index buffer with a count that is a multiple of 3; every index
 *   below the vertex count. Texture: a known target; a target the executor lists in `info.textureTargets` (an executor
 *   passes its list as `textureTargets` to `ResourceLedger.check`, so a batch naming a target the device lacks answers
 *   `failed` in command order like any other broken rule); sides integers of at least 1; at least one level and no more
 *   than a full chain; on a block target both sides multiples of 4; sides at most `maxTextureSize`; then every level
 *   exactly `levelBytes` long. Material: factor bytes 0..255; five texture ids, integers 0..4294967295 (0 for none);
 *   finite uv numbers; known `wrap`, `vertexColor` and `normalSpace`; a known `kind`; `family` omitted or known; a known
 *   `coverage`; on a `masked` material an `alphaCutoff` above 0 and below 1, then a base-colour texture named; on an
 *   `opaque` material no `alphaCutoff`.
 * - One batch at a time. `applyResources` while another call on the same executor has not settled answers `busy`
 *   (`BUSY_DETAIL`) and changes nothing; the earlier call goes on as if the second had not been made.
 * - Replacement. Creating a mesh, texture or material under a held id replaces it when the batch commits; until
 *   then, and after a refused batch, the old one is drawn. Releasing a texture a material still names is allowed
 *   and makes that material's rows skip.
 *
 * World. `applyWorld` applies one batch atomically (`createRenderWorld`): destroys, then creates, then transforms, then
 * `setAttributes`. A batch that lacks a section, or whose arrays disagree with their counts, is `malformed`, never a throw.
 * The caller's obligation: a row's transform is a rotation, a UNIFORM positive scale and a translation, nothing else (no
 * shear, no mirror, no unequal scale). Executors rely on it: a world normal is `normalize(mat3(model) x n)`, with no
 * inverse transpose, and a world tangent likewise. A row carries, beside its mesh, material, part and transform, a tint (four bytes, r g b a) and a
 * light sample (two bytes, sun and sky); `setAttributes` replaces both for a live row and recreates nothing. A handle it
 * names that is not live is refused as `stale-handle`, like any other unknown handle, and the refused batch changes
 * nothing.
 *
 * Meshes. `pms1` (24 bytes a vertex, `PMS1_LAYOUT_OFFSETS`): position = `positionOffset + (q / 65535) *
 * positionScale`, uv = `uvOffset + (q / 65535) * uvScale`, with q the stored u16; normal and tangent are signed
 * normalised bytes, tangent w is the bitangent's sign (`bitangent = cross(normal, tangent.xyz) * w`), color0 is a
 * linear multiplier. `terrain` (20 bytes, `TERRAIN_LAYOUT_OFFSETS`): position and uv as stored f32; `decode` is
 * ignored; it has no vertex normal. A world row draws `parts[row]` of its mesh at the frame's LOD for its handle (LOD 0
 * without a locked list); a LOD past the mesh's last draws the last; a part the mesh does not have skips the row and
 * counts it.
 *
 * Presence. A row is drawn only when its mesh, its material and every texture the material names are held
 * (`materialReady`); otherwise it is skipped and counted in `skippedInstances`. `applyWorld` never refuses for a
 * missing resource. A locked handle that is not live is ignored and counted in `ignoredHandles`. A row whose material
 * reads a vertex tangent (`needsTangent`: `normalSpace: 'tangent'` with a normal texture) on a mesh whose layout has none
 * (`terrain`) cannot be shaded as stated below: it is skipped and counted like a missing part (a rule of `planDraw`; a
 * material command names no mesh, so `commandViolation` cannot refuse it).
 *
 * Lists. A locked list may name a handle more than once: the row is drawn once per occurrence, so the instances of a
 * frame are bounded by the list's length and not by `capacity`. A frame that asks for more instances than the executor's
 * instance buffer can hold is refused whole: `render` answers `{ drawn: false }` with a `lastRenderError` naming the
 * instance count, the bytes needed and the limit, `capture` rejects with the same message, nothing of the frame is
 * drawn, and the next frame that fits draws. The same holds for the caster list. (Poof's WebGPU backend
 * and the kernel know their device's limit. WebGL2 names none: there the frame is refused by its out-of-memory error, with
 * the count and the bytes it asked for. PlayCanvas grows one buffer a draw group and has no limit check: finding S1-M5,
 * its own to close with its lit drawing.)
 *
 * Frames. Before it draws, an executor asks `frameViolation(f, { maxTextureSize })` and obeys the answer: for a frame
 * that breaks a rule `render` answers `{ drawn: false }` with the answer as `lastRenderError` (and its frame number),
 * and `capture` rejects with a message that contains the answer. Every number is judged as float32, the width the
 * boundary carries. The rules, in the order they are checked (`frameViolation`'s comment lists them one by one, so a
 * mirror answers the same message for a frame that breaks several): the viewport rule below; `frame` and `tick` integers
 * in 0..4294967295 and `alpha` finite in 0..1 inclusive (`encodeFrame` throws on these too); `view` and `projection`
 * finite; the locked list's arrays of one length; a known debug output, with lighting for every output but a stored role;
 * no shadow block without a lighting block; the look check; then every lighting vector and scalar finite, in the
 * block's order, and only then the sun direction a unit vector, its length within 0.001 of 1; then the shadow block: its
 * projection finite, then affine (bottom row 0, 0, 0, 1 within 0.000001), `mapSize` an integer in 1..`maxTextureSize`,
 * its four floats finite before any bound, `texelWorld` above 0, `depthBias` and `normalBias` at least 0, `fadeStart` at
 * least 0 and below 1, the projection's width finite (an x row with no length spans no finite width), its height equal
 * to its width within 1 % (the map is square), `texelWorld` equal to the projection's width over `mapSize` within 1 %,
 * and the caster list's three arrays of one length. Nothing is clamped, truncated, wrapped or replaced by a default.
 * - The look check. `lighting.look` must be a look this build of the executor has, and `lighting.lookHash` exactly the
 *   hash this build computes for it (`lookHash(LOOKS[look])`). The hash covers the shading rules revision
 *   (`SHADING_RULES_REVISION` of `@pof-std/engine-materials`, raised whenever the shading arithmetic or these fragment
 *   rules change), so a look's identity changes when its arithmetic does, even with every parameter the same.
 *   Otherwise the frame is not drawn, and the message names the id and both hashes: the frame's and this build's with
 *   this build's revision, and the earlier revision the frame's hash belongs to when it is this look's under one (or
 *   says this build has none for the id). An executor never draws a look it was not built with, nor under rules it
 *   was not built with, and never a default look in its place.
 * - Viewport. A viewport side must be an integer in 1..`maxTextureSize`. For any other (0, a fraction, above the
 *   limit) the message contains `viewport`. `encodeFrame` refuses a side that is not an integer in 0..4294967295, so a
 *   kernel never receives a size nobody asked for.
 *
 * Vertex stage. `world = model * local`, then `clip = projection * view * world`, with the position invariant
 * (D6), so two meshes that share an edge in world space produce the same clip positions.
 *
 * Facing. A triangle whose vertices are counter-clockwise on screen (x right, y up) is front-facing and drawn; a
 * clockwise one is back-facing and culled. uv (0, 0) is the first texel of level 0 as stored, and v grows along
 * the stored rows: row 0 of every texture level is v = 0, as row 0 of a capture is its top row.
 *
 * Shading inputs (`litRules.ts` states each as a function; the conformance scene's expected colours are computed by
 * them). Every texture is sampled with trilinear filtering and the material's wrap at uv = `mesh uv * scale + offset`.
 * Anisotropy: in a lit frame `min(look.anisotropy, info.maxAnisotropy)`, the look's parameter capped by what the executor
 * reports for the device; in an unlit frame 1, as version 2.
 * - Base colour, linear: the base-colour texel, the material's `baseColor` factor and the row's tint, each decoded from
 *   sRGB bytes, multiplied, times color0 (a linear multiplier) when `vertexColor` is `tint`. No texture counts as white.
 *   Alpha is `texel.a x factor.a x tint.a`; the vertex colour's alpha is not an alpha (water carries its depth there).
 * - Coverage. An `opaque` material covers every fragment and ignores alpha, whatever its texture stores. A `masked`
 *   material cuts a fragment whose alpha is below `alphaCutoff`, in the colour pass, the id and depth targets and the
 *   shadow pass alike, lit or unlit. Every texture target stores four channels, so there is always an alpha to read: a
 *   texture cooked from a picture without alpha holds 255 there and nothing of it is cut.
 * - Occlusion, roughness, metallic: the ORM texel's r, g and b (linear); without an ORM texture 1, 1 and 0. Occlusion
 *   is then multiplied by the row's sky sample over 255.
 * - Emissive: the emissive texel decoded from sRGB bytes, as radiance, with no intensity; black without the texture.
 * - Normal, world space. A normal texel is `bytes / 255 * 2 - 1`. `normalSpace: 'world'`: the texel, normalised, as it
 *   is. `tangent`: `normalize(T x + B y + N z)` with the vertex normal N, the vertex tangent T and `B = cross(N, T) * w`.
 *   `none`, or no normal texture: the vertex normal, or world up on `terrain`, which has none. The vertex normal and
 *   tangent are taken to world space by the row: `normalize(mat3(model) x n)` (the row is a rotation and a uniform
 *   scale, see World). The geometric normal the stylised look blends with is the vertex normal, or the shading normal
 *   itself on `terrain`.
 * - The look's sampling controls. A look with `normalMipBias` (the stylised one) samples the normal texture with that
 *   much added to the level of detail; a look without it adds 0. Every look has `colourMipBias`: the coarse base colour
 *   (`baseColorCoarse`) is the base-colour texture sampled with that much added (0 in the realistic look, whose coarse
 *   colour is the fine one). `colourSuppression` and `normalDetail` are then arithmetic of `engine-materials`.
 * - Sun visibility, 0 to 1 (`sunVisibilityOf`). A material with a light texture (terrain) has two baked values: r,
 *   from the terrain alone, and g, from the terrain and the occluders that stay drawn at distance; a material without
 *   one has the row's sun sample over 255 for both. Without a shadow block visibility is the far baked value (g, or the
 *   row's sample). With one, the map decides near the camera: `min(r, map)` under a light texture, the map alone without
 *   one; that value blends linearly to the far baked value from `fadeStart` to 1 of `max(|x|, |y|)` of the fragment's
 *   shadow clip position, and beyond the map's edge it is the far baked value.
 * - The shadow map (`shadowReceive` is the arithmetic; the fixtures compute their expectations through it). One square
 *   depth map of `mapSize` texels a side, cleared to depth 1 and drawn from `shadow.draw` under `shadow.viewProjection`
 *   (the shadow plan of `planDraw`), with masked casters cut as in the colour pass; column 0 is the projection's left
 *   (clip x = -1) and row 0 its top (clip y = +1). The projection is affine. The fade weight is measured at the
 *   receiver's own position; the lookup uses the position moved `normalBias` metres along the geometric normal. A texel
 *   is shadowed when the moved receiver's shadow depth, less `depthBias` metres (converted to depth units by the length
 *   of the projection's depth row), is GREATER than the stored depth; at equality it is lit. A receiver whose shadow depth
 *   lies outside 0..1 is lit by the map whatever the map holds there, so ground beyond the light's far plane is never
 *   shadowed by nothing; a texel outside the map counts as cleared. The map's answer is a 3 by 3 percentage-closer
 *   filter of nine explicit comparisons at the receiver's texel and the eight around it, each weighed by separable
 *   quadratic weights of the receiver's place in its texel: per axis `f = fract(texel coordinate) - 0.5` and the
 *   weights `0.5 (0.5 - f)^2`, `0.75 - f^2` and `0.5 (0.5 + f)^2` for the texel below, its own and the one above
 *   (`shadowFilterWeights`), the two axes' weights multiplied. The answer is then continuous as a receiver crosses a
 *   texel, and the comparisons stay explicit (a comparison sampler filters as the implementation chooses). The receiver's
 *   own comparison alone stays available for diagnostics (`shadowReceive`'s `texel`). `texelWorld` is the
 *   size of one texel in metres (the frame rules hold it to the projection's width over `mapSize` within 1 %): the
 *   filter and `normalBias` are measured against it. The shadow pass culls no face: a triangle casts
 *   whichever way it faces the light.
 * - The camera. Its position is the view matrix's (`eyeOf`: the matrix is a rotation and a translation), whatever the
 *   projection is: `view` is the unit vector from the fragment to it, `distance` the length of that segment, `height`
 *   the fragment's world y and `cameraHeight` the camera's.
 * - Scene-wide inputs are the frame's lighting block as it is.
 *
 * Shading. With `lighting` the colour is `shadeLit(LOOKS[look], surface, light)` of `@pof-std/engine-materials` over
 * those inputs, written as `toByte(display)` per channel (`litFragment`). That package is the normative arithmetic and
 * each term is checked on its own by a conformance step, within 6 of 255. Two things a shader port must do to agree
 * with it: declare `precision highp float;` in fragment shaders (WebGL2's default there is `mediump`, which the
 * specular lobe, the fog exponentials and the water accent do not survive); and write the GGX denominator without
 * cancellation, `d = dot(cross(N, H), cross(N, H)) + N.H^2 alpha^2`, because `1 - N.H^2` loses its digits near the
 * lobe's peak. Without `lighting` the colour is the base colour alone, encoded back to sRGB bytes (`unlitFragment`): it
 * is version 2's `shade()` times the row's tint, so a white tint draws what version 2 drew. Material time, the one clock
 * of anything animated in a material, is `materialTime(tick, alpha)` of the frame and nothing else (its modulo is the
 * mathematical one on non-negative operands, which the frame rules guarantee: `tick` is an integer in 0..4294967295 and
 * `alpha` is in 0..1).
 *
 * Water (`waterFragment` is the arithmetic; ledger R44, corrected in R48). In a lit frame a material of kind `water`
 * takes the water path: `toByte(toDisplay(look, waterColor(look, depth, normal, light), lighting.exposure))`. Water
 * reflects the sky only (`skyReflection`: the horizon colour on and below the horizon, never the ground).
 * - Depth: the vertex colour's alpha (a byte over 255) times `WATER_DEPTH_RANGE`, 4 m (`WATER_DEPTH_RANGE_METRES` of
 *   `@pof-std/contracts`, restated by the boundary). The colour's rgb and the base-colour texture do not enter.
 * - The wave normal (`waterUv`, `waterNormal`): the normal texture sampled twice, with the material's sampler, the
 *   look's `normalMipBias` and the frame's anisotropy like any normal texture, at `a = uv + t x WATER_SCROLL_A / 60` and
 *   `b = (1.75u - 0.75v, 0.75u + 1.75v) + t x WATER_SCROLL_B / 60` (`WATER_TRANSFORM_B`: a turn and a scale, so the two
 *   samples' tiles never line up), where uv = (u, v) is the material's (mesh uv x scale + offset), t is material time in
 *   seconds, and `WATER_SCROLL_A` is (1, 1) and `WATER_SCROLL_B` (-1, 2) whole tiles per 60 s. Each entry of the transform
 *   is a multiple of 1/4, so the 4-tile uv jump at a cell border (`WATER_CELL_TILES`: 32 m cells, 8 m tiles) stays
 *   whole in b (`waterTransformKeepsCellBorders`): no seam. Each texel
 *   decodes as any tangent-space normal texel; the two combine as `normalize(a.x + b.x, a.y + b.y, a.z x b.z)` and go to
 *   world space with the row's tangent frame as any tangent-space normal does. Without a normal texture, the vertex
 *   normal.
 * - Sun visibility: that of any placed row (`sunVisibilityOf` without a light texture: the map near the camera, received
 *   at the vertex normal, faded to the row's sun sample). Water casts nothing (the runtime never lists it as a caster).
 * - Fog, exposure and the display curve as `waterColor` and `toDisplay` state. It is opaque, depth-tested and
 *   depth-writing, and writes its entity id like any opaque row.
 * - Debug outputs on water: `role` the stored texels of the role's texture, as for any material; `normal` the wave
 *   normal; `visibility` the sun visibility above; `roughness` the look's `waterRoughness` as a grey level (1 in a look
 *   without one, as any surface without roughness data reads); `ambient` `waterBodyLight` with sun visibility 0; `radiance` `waterColor`'s linear result over `max`.
 *
 * Background. A pixel no fragment covers has entity id 0 and depth 1. In a lit frame it shows the sky (`background`):
 * `skyColor(look, light, direction)` through the frame's `lighting.exposure` and the look's display curve, where `direction` is the world
 * direction of the view ray through the pixel's centre (`viewRay`: under an orthographic projection every ray is the
 * camera's forward axis); no fog is applied to it. In an unlit frame it is black, as version 2, and under every debug
 * output it is black.
 *
 * Debug outputs. With `FrameRequest.debugOutput` the output is that instead of the colour, each an 8-bit encoding:
 * `role`, that role's stored texel bytes as sampled, or 255, 0, 255 where the material has no texture in the role;
 * `normal`, the shading normal as `n * 0.5 + 0.5`; `visibility`, the sun visibility, grey; `ambient`, the ambient term's
 * linear radiance; `roughness`, the roughness, grey; `radiance`, the linear radiance after fog divided by `max`. On a
 * water row each is the water path's own, as the water paragraph above states. Every
 * value but a stored role is clamped to 0..1, multiplied by 255 and rounded to nearest (`toByte`), with no exposure, no
 * display curve and no sRGB transfer.
 *
 * Drawing. `render(f)` draws colour only, with a depth buffer for the depth test, to the presentation surface
 * (the canvas given at init) at `f.viewport` size, resizing the canvas backing store first when it differs. It
 * writes no id target and no readable depth target. It answers `{ drawn: true }` only when a frame was submitted
 * to the presentation surface; without a canvas (where `init` succeeded without one), on a loss or a presentation
 * failure it answers `{ drawn: false }` and `stats().lastRenderError` says why. The CPU reference has no
 * presentation surface: it draws into its own buffer and answers `{ drawn: true }`. `capture(f)` draws colour, entity ids and depth to
 * offscreen targets (created on the first capture) and reads them back. A frame with a shadow block draws the shadow
 * map first, in `render` and in `capture` alike.
 *
 * Stats. `stats().passes` reports the last frame pass by pass (colour, shadow, id), a pass that did not run omitted;
 * the top-level `drawCalls`, `triangles` and `instances` stay the colour pass's. `pipelines` counts the pipelines or
 * programs compiled so far in this life. `resourceBytes.shadowMapGpu` is the shadow map.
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
 *
 * Skinning (`skinning.ts`; additive: it changes no byte of PRS3, PWC3 or PFR3 and no rule above, and `BOUNDARY_VERSION`
 * stays 3). An executor states it in `info.capabilities.skinning`; a caller checks that before it sends a `skin1` mesh or
 * calls `applyPoses`, which is optional on `Executor`.
 * - The layout. `skin1` (32 bytes a vertex, `SKIN1_LAYOUT_OFFSETS`) is `pms1`'s 24 bytes, decoded as `pms1` is, then four
 *   joint indices (u8) at 24 and four weights (unorm8) at 28 that total 255 at every vertex (a rule of
 *   `commandViolation`, after the decode numbers). PRS3 carries it as layout code 3. An executor without the capability
 *   refuses a `skin1` mesh as `failed` with a detail naming `unsupported-layout`, in command order like any broken
 *   rule (`CommandLimits.skinning` omitted or false); nothing of the batch is applied.
 * - The pose. `applyPoses(b)` gives rows their palettes: per entry a handle, its mesh's joint count and 12 floats per
 *   joint, each the joint's transform in the row's object space times its inverse bind, column-major rotation then
 *   translation (a row transform without its last row, `paletteOf`), and the radius of a sphere about the row's
 *   translation that holds the posed geometry. The binary form is PPP1 (`encodePoses`, `decodePoses`), a layout of its
 *   own whose digit is its own version. The palette belongs to the row, not the mesh: two rows may share one `skin1`
 *   mesh under different palettes. `seq` follows the resource batch's rule (the applied seq + 1, starting at 1; 0 again
 *   after `destroy` and `init`), and `stats().appliedPoseSeq` is the last one applied.
 * - The rules (`createPoseTable`, the same in every executor), in this order: arrays that disagree with their counts
 *   `malformed`; a seq that is not the next `seq-gap`; then per entry a handle that is not live `stale-handle`, a handle
 *   already in the batch `duplicate-handle`, a row whose mesh is not held or not `skin1` `not-skinned`, a joint count
 *   other than the mesh's largest joint index + 1 over every slot `joint-count`, a palette float or radius that is NaN or
 *   infinite `non-finite`, a radius below 0 `negative-bounds`. The first broken rule wins and a refused batch changes
 *   nothing: every row keeps its previous pose and the seq stays. Poses are data, like the world: `applyPoses` works on
 *   a lost executor. A destroyed row's pose is dropped with it.
 * - Drawing. A skinned position is `model x p'` with `p' = p + sum_i (w_i / 255) (P[j_i] x p - p)` over the vertex's four
 *   influences (`skinPositions`). That is the weighted sum of the palette's images, because the weights total 255, and
 *   it leaves a vertex whose joints have the identity palette exactly where it was: such a row draws byte-identically to
 *   the same mesh as `pms1`. The normal and the tangent use the same matrices, `n' = n + sum_i (w_i / 255) (R[j_i] x n -
 *   n)` (`skinDirections`), then `normalize(mat3(model) x n')` as for any row. Palettes are rigid or uniformly scaled, as
 *   row transforms are, so no inverse transpose is needed; nothing is refused on that ground. A `skin1` row with no pose,
 *   or whose pose's joint count no longer matches its mesh (the mesh was replaced), draws its bind pose (the identity
 *   palette). Skinning applies in every pass the executor draws: colour, depth, entity id and the shadow map.
 * - Bounds. A row's effective bounds radius is the larger of its create-time radius and its latest pose's
 *   (`effectiveBoundsRadius`). Whatever culls a row or chooses the casters by its bounds (the runtime, an executor that
 *   culls) uses it, so a raised limb that leaves the rest-pose sphere is neither culled nor dropped from the shadow map.
 */
export interface Executor {
  init(o: ExecutorInit): Promise<InitResult>;
  applyResources(b: ResourceBatch): Promise<ResourceResult>;
  applyWorld(b: WorldChangeBatch): { ok: true; revision: number } | { ok: false; refusal: ApplyRefusal };
  /** Only on an executor whose `info.capabilities.skinning` is true; see Skinning in the contract above. */
  applyPoses?(b: PoseBatch): PoseResult;
  render(f: FrameRequest): { drawn: boolean };
  capture(f: FrameRequest): Promise<Capture>;
  stats(): ExecutorStats;
  isLost(): boolean;
  /** Loses the context or device on purpose; see Loss in the contract above. */
  forceLoss(): void;
  destroy(): void;
}
