/**
 * PlayCanvas Engine behind the render boundary. Poof decides what is drawn (`planDraw`);
 * PlayCanvas's forward renderer draws it, on a WebglGraphicsDevice or a WebgpuGraphicsDevice.
 *
 * Boundary version 3, drawing as version 2 (`boundary-v2-drawing`). It compiles against version 3 and applies every frame
 * rule (`frameViolation`, the look check among them), and it still draws what it drew at version 2: unlit base colour,
 * every material opaque, no row tint, no light sample, no shadow pass, and of the debug outputs the stored roles only.
 * A frame's lighting and shadow blocks, a material's kind, family and coverage and a row's tint and light sample are
 * accepted and ignored until its lit drawing lands. `stats().pipelines` is omitted: this executor does not count what
 * PlayCanvas compiles yet.
 *
 * What carries it (public PlayCanvas API; every internal is reached through `pcShim.ts` and listed in `SHIM_CALLS`):
 *  - an `AppBase` with only the camera component system: PlayCanvas renders a layer through a CameraComponent, and a
 *    CameraComponent needs an application. `autoRender` is false and `start()` is never called, so no tick loop runs:
 *    each `render` / `capture` calls `app.render()` once per pass (`pcShim.renderFrame`, it is `@ignore`);
 *  - one camera entity, re-pointed between passes (target, layer, clear colour); gamma GAMMA_NONE, tone mapping
 *    TONEMAP_NONE, frustum culling off; its own matrices are unused (`shaders.ts` takes the frame's);
 *  - two layers in a composition of their own, the colour layer and the id layer. Each pass that draws a layer empties
 *    it and gives it exactly the plan's draw groups in the plan's order (`opaqueSortMode` NONE keeps it), so the draw
 *    order is the plan's group order and a group that does not draw this frame is not in the layer at all. `render`
 *    draws the colour layer only and leaves the id layer as the last capture left it (the camera does not name it);
 *  - four ShaderMaterials made at init (colour and ids, for each mesh layout), back faces culled, counter-clockwise
 *    front (PlayCanvas flips nothing: no render target here has flipY and no node has a negative scale);
 *  - per draw group (mesh LOD part, material): one instance VertexBuffer and two MeshInstances sharing it (colour layer,
 *    id layer), hardware-instanced with `setInstancing`, so each group is one draw call per pass. The material's
 *    factor, uv transform, flags and five textures are the colour MeshInstance's parameters, set every pass from what
 *    is held then, so a replaced texture is drawn from the batch that replaced it.
 *
 * Meshes. The vertex bytes go into one VertexBuffer per mesh exactly as they arrive (`vertex.ts`: both layouts through
 * VertexFormat, no expansion), each LOD's indices into one IndexBuffer at the width they arrive with, and each (LOD,
 * part) is a PlayCanvas Mesh that references those two buffers with its own primitive (`base`, `count`): a drawable.
 * The executor owns the buffers: a drawable is never destroyed through PlayCanvas (Mesh#destroy would destroy the
 * shared buffers), the executor holds a reference on each so a MeshInstance's destroy cannot destroy it either, and a
 * released mesh destroys its buffers once.
 *
 * Textures. A Texture with `numLevels` equal to the levels given and those levels, in the PlayCanvas pixel format of
 * the target (`targets.ts`), the sRGB format when `srgb`: PlayCanvas generates no mip (it does only when a level is
 * missing) and uploads the levels at construction. Trilinear, anisotropy 1. On WebGL2 PlayCanvas never sets
 * TEXTURE_MAX_LEVEL, so `pcShim.limitWebglMipLevels` does.
 *
 * Wrap variants (ruling R29; feature `wrap-per-texture`). PlayCanvas keeps the sampler state on the texture
 * (`Texture#addressU/V`), not on a material or mesh instance. A texture that held materials name under one wrap gets
 * that address mode. When held materials name one texture under both wraps, the executor keeps a second Texture of
 * the same levels for the second wrap (a wrap variant), made in the batch that first creates the conflict and
 * destroyed by the batch after which no held material needs it, and binds each material to the copy with its wrap.
 * The variant's bytes are counted in `textureGpu` (and in `textureCpu` while PlayCanvas keeps its sources) and shown
 * on their own as `textureVariantGpu`. The runtime's ledger knows nothing of variants: its reconcile compares the
 * ledger with the executor's bytes less `textureVariantGpu` and reports that figure beside the comparison as
 * `variantGpu`, so a variant shows as a non-zero `variantGpu`, not as an unequal reconcile. A variant needs the level bytes: for a texture of the same
 * batch they are the arriving bytes; for a held one, the sources PlayCanvas kept. With `releaseSources` those are gone,
 * so a conflict that first arises in a later batch than the texture's own answers `failed` naming the texture. Neither
 * the mini world nor the 1 km world names a texture under both wraps.
 *
 * What PlayCanvas keeps on the CPU, measured, never assumed: a VertexBuffer or IndexBuffer keeps the array it was given
 * as `storage` (meshCpu), a Texture keeps the levels it was given (textureCpu, from `getSource`). Each gets a copy of
 * exactly the bytes that arrived, so PlayCanvas never pins a larger batch buffer and meshCpu equals meshGpu, textureCpu
 * equals textureGpu. With `releaseSources`, each texture drops its sources once uploaded
 * (`pcShim.releaseTextureSources`) and textureCpu is what then remains; those textures are given the arriving bytes
 * without a copy, since PlayCanvas uploads them in the constructor and drops them at once. Vertex and index copies are
 * kept either way. The walk over every mesh and every texture level is made when `stats()` is first asked after a
 * batch committed or the device was lost, and its sums are kept until the next such change, so a caller that reads
 * `stats()` every frame does not pay for it every frame; the draw groups' instance bytes are measured as each buffer
 * is made.
 *
 * `render` draws the colour pass into the canvas back buffer (with its depth buffer) at `f.viewport` size: the canvas
 * backing store is resized first when it differs, and PlayCanvas rebuilds its back buffer from the canvas size.
 * `capture` draws the colour pass into an RGBA8 target, then the id pass into an RGBA32U target, and reads both back
 * (`targets.ts`); the targets are made on the first capture.
 *
 * Resource batches are staged (`stageResources`) under a GL error check (WebGL2: one `getError` per batch, per render
 * and per capture, ruling R41) or validation and out-of-memory error scopes (WebGPU), so `failed` changes nothing. A batch that is still unsettled when its executor life ends answers
 * `failed` (`lives.ts`). A loss is remembered: PlayCanvas restores a lost WebGL2 device by itself, but this executor
 * stays lost until `destroy` and `init`. `destroy` releases the WebGL2 context too (PlayCanvas does not).
 */
import {
  ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, AppBase, AppOptions, BUFFER_DYNAMIC, BUFFER_STATIC, CULLFACE_BACK, CameraComponentSystem, Color, Entity,
  FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, FUNC_LESS, GAMMA_NONE, GraphNode, INDEXFORMAT_UINT16, INDEXFORMAT_UINT32, IndexBuffer, Layer,
  LayerComposition, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PRIMITIVE_TRIANGLES, SORTMODE_NONE, ShaderMaterial, TONEMAP_NONE, Texture, VertexBuffer,
  WebglGraphicsDevice, WebgpuGraphicsDevice, version,
} from 'playcanvas';
import type { CameraComponent, GraphicsDevice, RenderTarget, ScopeId, VertexFormat } from 'playcanvas';
import {
  BOUNDARY_2_DRAWING, DEFAULT_EXECUTOR_CAPACITY, DESTROYED_IN_INIT, INITIALISING, TEXTURE_ROLES, createRenderWorld, createResourceLedger, frameViolation, layoutHasTangents, materialReady, needsTangent, notInitialised, planDraw,
  presentSamplesViolation, stageResources,
} from '@pof-std/engine-render3d';
import type {
  Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, MaterialCommand, MeshCommand, MeshDecode, MeshLayout, UnskinnedLayout,
  PassStats, RenderWorld, ResourceBatch, ResourceLedger, ResourceResult, TextureCommand, TextureTarget,
} from '@pof-std/engine-render3d';
import { createBatchGate, createLives } from './lives.ts';
import {
  PINNED_PLAYCANVAS, deviceContextLost, initWebgpuDevice, layerForwardDrawCalls, limitWebglMipLevels, loseWebglContext, releaseTextureSources,
  renderFrame, trackedGpuBytes, versionRefusal, webgpuCompression, webgpuDeviceOf,
} from './pcShim.ts';
import { FLAG, ROLE_TEXTURES, attributesOf, glslOf, wgslOf } from './shaders.ts';
import { DEPTH_ONE_BITS, createTargets, destroyTargets, pcTextureFormat, readTargets, unpack, webglTextureTargets, webgpuTextureTargets, type Targets } from './targets.ts';
import { INSTANCE_BYTES, INSTANCE_FLOATS, instanceFormatOf, vertexFormatOf } from './vertex.ts';

export interface PlayCanvasExecutorOptions {
  /** Release each texture's level sources once uploaded (adds the feature `release-sources`); default false. */
  releaseSources?: boolean;
  /** Test-only: the PlayCanvas version to treat as loaded, so a test reaches the version refusal. Omitted, the library's own `version`. */
  loadedVersion?: string;
}

/** The feature string of the `releaseSources` configuration; the harness derives its retention from it. */
export const RELEASE_SOURCES_FEATURE = 'release-sources';

/** Always reported: it describes the library (sampler state per texture), whether or not a variant exists. */
export const WRAP_PER_TEXTURE_FEATURE = 'wrap-per-texture';

/** Whether the options ask for released sources (destructured: `Texture#releaseSources` is @ignore, so this package reads no member of that name). */
const released = ({ releaseSources = false }: PlayCanvasExecutorOptions): boolean => releaseSources;

/** The features an executor of these options reports. */
export function featuresOf(o: PlayCanvasExecutorOptions = {}): string[] {
  return [
    'opaque-triangles', 'unlit-textured', 'instanced', 'back-face-cull', 'no-transparency', BOUNDARY_2_DRAWING, `playcanvas@${version}`,
    // PlayCanvas keeps sampler state per texture: a texture named under both wraps costs a second GPU copy (R29).
    WRAP_PER_TEXTURE_FEATURE,
    ...(released(o) ? [RELEASE_SOURCES_FEATURE] : []),
  ];
}

/** Bytes per pixel of the capture textures: RGBA8 colour, RGBA32U ids, a depth texture (stored as 4). */
const CAPTURE_BYTES_PER_PIXEL = 4 + 16 + 4;
/** Bytes per pixel of the back buffer's depth: an estimate (24-bit depth, assumed stored as 4); the browser owns it. */
const PRESENT_DEPTH_BYTES_PER_PIXEL = 4;
/** A WebGPU device that has not appeared by then is reported as init-failed rather than awaited forever. */
const DEVICE_TIMEOUT_MS = 20_000;
const LAYOUTS: readonly UnskinnedLayout[] = ['pms1', 'terrain'];

const DRAW_COUNTER_UNAVAILABLE = `PlayCanvas draw-call counter is unavailable; this executor is pinned to playcanvas ${PINNED_PLAYCANVAS}`;
const NO_COMPRESSION_FLAGS = `PlayCanvas exposed no WebGPU compression flags (see SHIM_CALLS webgpuCompression); this executor is pinned to playcanvas ${PINNED_PLAYCANVAS}`;
const NO_RELEASE = 'release-sources: PlayCanvas offered no way to release a texture\'s sources (see SHIM_CALLS releaseTextureSources)';
const RELEASED_VARIANT = 'release-sources: cannot make a wrap variant of a texture whose source was released';
const NO_MIP_LIMIT = 'PlayCanvas exposed no WebGL texture to limit to its levels (see SHIM_CALLS limitWebglMipLevels)';

const CLEAR_COLOUR = new Color(0, 0, 0, 1);
const CLEAR_IDS = new Color(0, DEPTH_ONE_BITS, 0, 0);

/** One (LOD, part) of a mesh: a PlayCanvas Mesh over the mesh's vertex buffer and the LOD's index buffer. */
interface Drawable { pcMesh: Mesh; indexCount: number }
interface PcLod { ib: IndexBuffer; parts: Drawable[] }
interface PcMesh { layout: UnskinnedLayout; vb: VertexBuffer; lods: PcLod[]; decode: MeshDecode; bytes: number }
interface PcTexture {
  pcTexture: Texture; srgb: boolean; bytes: number; levels: number;
  /** The same levels for the other wrap, while held materials name this texture under both (R29). */
  variant?: { pcTexture: Texture; wrap: number };
  /** The arriving levels, kept only while the texture's own batch is staged, so a variant can be made from them. */
  pending?: Uint8Array[];
  command: Pick<TextureCommand, 'target' | 'srgb' | 'width' | 'height'>;
}
interface PcMaterial { factor: Float32Array; uv: Float32Array; textures: readonly number[]; wrap: number; tint: boolean; needsTangent: boolean }
/**
 * One draw group. `instanceWords` is a u32 view of the instance buffer's storage, kept while the storage is the same object
 * (a view per group per frame is avoidable garbage); `gpuBytes` and `cpuBytes` are what its instance buffer holds, as
 * measured when the buffer was made.
 */
interface Group {
  vb: VertexBuffer; capacity: number; colour: MeshInstance; id: MeshInstance;
  instanceWords?: Uint32Array; gpuBytes: number; cpuBytes: number;
}
/** The byte sums `stats()` reports for the held meshes and textures, as last measured. */
interface Measured { meshGpu: number; meshCpu: number; textureGpu: number; textureCpu: number; textureVariantGpu: number }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number }

interface Gpu {
  api: 'webgl2' | 'webgpu';
  pcDevice: GraphicsDevice;
  canvas: HTMLCanvasElement;
  /** The WebGL2 context this executor made and handed PlayCanvas (WebGL2 only): its error flag is checked. */
  glContext?: WebGL2RenderingContext;
  application: AppBase;
  cameraComponent: CameraComponent;
  colourLayer: Layer;
  idLayer: Layer;
  /** The node every draw group's MeshInstances hang from: identity, never moved (the model matrix is per instance). */
  node: GraphNode;
  colourMaterials: Record<UnskinnedLayout, ShaderMaterial>;
  idMaterials: Record<UnskinnedLayout, ShaderMaterial>;
  vertexFormats: Record<UnskinnedLayout, VertexFormat>;
  instanceFormat: VertexFormat;
  /** 1 x 1 white RGBA8: bound for a texture role the material leaves empty. */
  blank: Texture;
  uniforms: { view: ScopeId; projection: ScopeId; role: ScopeId };
  textureTargets: TextureTarget[];
  maxTextureSize: number;
  /** Set once the device is lost and never cleared, even when PlayCanvas restores the device. */
  lost?: string;
  /** Rejects when the device is lost; raced against every wait on the GPU so none can hang. */
  lostRejection: Promise<never>;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const capacityFor = (n: number): number => Math.max(16, 1 << Math.ceil(Math.log2(Math.max(n, 1))));
const byteLengthOf = (x: unknown): number => (x instanceof ArrayBuffer || ArrayBuffer.isView(x) ? x.byteLength : 0);

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} did not settle within ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/** Pops `n` error scopes and answers the first error, or undefined. Never rejects: a rejected pop is an error with its reason. */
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

function shaderMaterial(layout: MeshLayout, ids: boolean): ShaderMaterial {
  const glsl = glslOf(layout, ids);
  const wgsl = wgslOf(layout, ids);
  const m = new ShaderMaterial({
    uniqueName: `poof-${ids ? 'ids' : 'colour'}-${layout}`, attributes: attributesOf(layout, ids), vertexGLSL: glsl.vertex, fragmentGLSL: glsl.fragment,
    vertexWGSL: wgsl.vertex, fragmentWGSL: wgsl.fragment, ...(ids ? { fragmentOutputTypes: 'uvec4' } : {}),
  });
  m.cull = CULLFACE_BACK; // counter-clockwise is the front (Material#frontFace default)
  m.depthFunc = FUNC_LESS; // strict nearer wins: at equal depth the fragment drawn first stays
  m.depthWrite = true;
  m.depthTest = true;
  m.update();
  return m;
}

export function createPlayCanvasExecutor(o: PlayCanvasExecutorOptions = {}): Executor {
  const releaseSources = released(o);
  let world: RenderWorld | undefined;
  let ledger: ResourceLedger = createResourceLedger();
  const meshes = new Map<number, PcMesh>();
  const materials = new Map<number, PcMaterial>();
  const textures = new Map<number, PcTexture>();
  /** Draw groups by drawable, then material. Kept across frames; a group not in this frame's plan is not in the layers. */
  const groups = new Map<Drawable, Map<PcMaterial, Group>>();
  let gpu: Gpu | undefined;
  let targets: Targets | undefined;
  let last: Pass = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
  /** The id pass of the last frame, when it was a capture: PlayCanvas draws ids in a pass of their own. */
  let lastId: PassStats | undefined;
  /** false until the first frame of this life was drawn: `stats().passes` is empty until then. */
  let drew = false;
  let lastRenderError: { frame: number; message: string } | undefined;
  /** Counts render calls, so a late GPU error of an older frame never overwrites what a newer render said. */
  let renders = 0;
  /** The measured sums; undefined until `stats()` asks, and again when a batch commits or the device is lost. */
  let measured: Measured | undefined;
  /** What the draw groups' instance buffers hold in all, kept as each buffer is made, grown or destroyed. */
  const instances = { gpu: 0, cpu: 0 };
  const lives = createLives();
  /** The life whose `init` has not settled, or undefined. */
  let starting: number | undefined;
  const gate = createBatchGate(lives);

  const live = (): Gpu => {
    if (!gpu || !world) throw notInitialised();
    return gpu;
  };

  function destroyGroup(g: Gpu, group: Group): void {
    instances.gpu -= group.gpuBytes;
    instances.cpu -= group.cpuBytes;
    g.colourLayer.removeMeshInstances([group.colour]);
    g.idLayer.removeMeshInstances([group.id]);
    group.colour.destroy();
    group.id.destroy();
    group.vb.destroy();
  }

  function releaseMesh(g: Gpu, m: PcMesh): void {
    for (const lod of m.lods) {
      for (const d of lod.parts) {
        for (const group of groups.get(d)?.values() ?? []) destroyGroup(g, group);
        groups.delete(d);
        d.pcMesh.decRefCount(); // dropped, never destroyed: Mesh#destroy would destroy the shared buffers
      }
      lod.ib.destroy();
    }
    m.vb.destroy();
  }

  function releaseMaterial(g: Gpu, m: PcMaterial): void {
    for (const byMaterial of groups.values()) {
      const group = byMaterial.get(m);
      if (group) {
        destroyGroup(g, group);
        byMaterial.delete(m);
      }
    }
  }

  function makeInstanceBuffer(g: Gpu, capacity: number): VertexBuffer {
    return new VertexBuffer(g.pcDevice, g.instanceFormat, capacity, { usage: BUFFER_DYNAMIC });
  }

  function groupFor(g: Gpu, m: PcMesh, d: Drawable, material: PcMaterial, n: number): Group {
    let byMaterial = groups.get(d);
    if (!byMaterial) groups.set(d, (byMaterial = new Map()));
    let group = byMaterial.get(material);
    if (!group) {
      const capacity = capacityFor(n);
      const vb = makeInstanceBuffer(g, capacity);
      const colour = new MeshInstance(d.pcMesh, g.colourMaterials[m.layout], g.node);
      const id = new MeshInstance(d.pcMesh, g.idMaterials[m.layout], g.node);
      for (const mi of [colour, id]) {
        mi.setInstancing(vb, false);
        mi.castShadows = false;
        mi.receiveShadows = false;
        if (m.layout === 'pms1') {
          const k = m.decode;
          mi.setParameter('poof_positionOffset', [k.positionOffset[0], k.positionOffset[1], k.positionOffset[2], 0]);
          mi.setParameter('poof_positionScale', [k.positionScale[0], k.positionScale[1], k.positionScale[2], 0]);
          mi.setParameter('poof_uvDecode', [k.uvOffset[0], k.uvOffset[1], k.uvScale[0], k.uvScale[1]]);
        }
      }
      group = { vb, capacity, colour, id, gpuBytes: 0, cpuBytes: 0 };
      measureGroup(group);
      byMaterial.set(material, group);
    } else if (n > group.capacity) {
      const capacity = capacityFor(n);
      const vb = makeInstanceBuffer(g, capacity);
      group.colour.setInstancing(vb, false);
      group.id.setInstancing(vb, false);
      group.vb.destroy();
      group.vb = vb;
      group.capacity = capacity;
      delete group.instanceWords;
      measureGroup(group);
    }
    return group;
  }

  /** Measures what the group's instance buffer holds now and moves the totals by the difference. */
  function measureGroup(group: Group): void {
    const gpuBytes = group.vb.numBytes;
    const cpuBytes = byteLengthOf(group.vb.storage);
    instances.gpu += gpuBytes - group.gpuBytes;
    instances.cpu += cpuBytes - group.cpuBytes;
    group.gpuBytes = gpuBytes;
    group.cpuBytes = cpuBytes;
  }

  /** The material's flags for what is held now (`FLAG`). */
  function flagsOf(m: PcMaterial): number {
    let f = m.tint ? FLAG.tint : 0;
    m.textures.forEach((id, role) => {
      if (id === 0) return;
      f |= FLAG.present(role);
      if (textures.get(id)?.srgb === true) f |= FLAG.srgb(role);
    });
    return f;
  }

  function setWrap(t: Texture, wrap: number): void {
    if (t.addressU !== wrap) t.addressU = wrap;
    if (t.addressV !== wrap) t.addressV = wrap;
  }

  function destroyTexture(t: PcTexture): void {
    t.pcTexture.destroy();
    t.variant?.pcTexture.destroy();
  }

  /** Sets the colour MeshInstance's material parameters from what is held now, and each texture's address mode to the material's wrap. */
  function bindMaterial(g: Gpu, mi: MeshInstance, m: PcMaterial): void {
    mi.setParameter('poof_factor', m.factor);
    mi.setParameter('poof_uv', m.uv);
    mi.setParameter('poof_flags', flagsOf(m));
    for (let r = 0; r < TEXTURE_ROLES.length; r++) {
      const t = m.textures[r] === 0 ? undefined : textures.get(m.textures[r]);
      let bound = t?.pcTexture;
      if (t?.variant && t.variant.wrap === m.wrap) bound = t.variant.pcTexture;
      else if (t && !t.variant) setWrap(t.pcTexture, m.wrap); // one wrap among the held materials: the texture takes it
      mi.setParameter(ROLE_TEXTURES[r], bound ?? g.blank);
    }
  }

  /**
   * Decides what this frame draws, fills the instance buffers, puts the plan's groups in the colour layer in plan
   * order (and in the id layer when `withIds`: only a capture draws it) and sets the frame uniforms.
   */
  function prepare(g: Gpu, w: RenderWorld, f: FrameRequest, withIds: boolean): Omit<Pass, 'drawCalls'> {
    const v = w.view();
    const plan = planDraw(v, f, (id) => {
      const m = meshes.get(id);
      return m && { mesh: m, lods: m.lods.length, parts: m.lods[0].parts.length, tangents: layoutHasTangents(m.layout) };
    }, (id) => {
      const m = materials.get(id);
      return m && { material: m, ready: materialReady(m.textures, textures), needsTangent: m.needsTangent };
    });
    const colours: MeshInstance[] = [];
    const ids: MeshInstance[] = [];
    // The world's matrices as 32-bit words: each row is copied bit for bit, with no view object per row.
    const matrices = new Uint32Array(v.transforms.buffer, v.transforms.byteOffset, v.transforms.length);
    const entityIds = v.entityIds;
    let triangles = 0;
    for (const dg of plan.groups) {
      const { rows, mesh: held, lod, part, material } = dg;
      const n = rows.length;
      const d = held.lods[lod].parts[part];
      const group = groupFor(g, held, d, material, n);
      const storage = group.vb.lock();
      const buf = ArrayBuffer.isView(storage) ? storage.buffer : storage;
      let words = group.instanceWords;
      if (!words || words.buffer !== buf) words = group.instanceWords = new Uint32Array(buf);
      let at = 0;
      for (let i = 0; i < n; i++) {
        const r = rows[i];
        const from = r * 16;
        for (let k = 0; k < 16; k++) words[at + k] = matrices[from + k];
        words[at + 16] = entityIds[r];
        at += INSTANCE_FLOATS;
      }
      group.vb.unlock(0, n * INSTANCE_BYTES);
      group.colour.instancingCount = n;
      group.id.instancingCount = n;
      bindMaterial(g, group.colour, material);
      colours.push(group.colour);
      if (withIds) ids.push(group.id);
      triangles += (d.indexCount / 3) * n;
    }
    g.colourLayer.clearMeshInstances();
    g.colourLayer.addMeshInstances(colours, true);
    if (withIds) {
      g.idLayer.clearMeshInstances();
      g.idLayer.addMeshInstances(ids, true);
    }
    g.uniforms.view.setValue(f.view);
    g.uniforms.projection.setValue(f.projection);
    // Of the debug outputs only a stored role is drawn yet (boundary-v2-drawing); the lit ones draw the colour.
    g.uniforms.role.setValue(f.debugOutput?.kind === 'role' ? TEXTURE_ROLES.indexOf(f.debugOutput.role) : -1);
    return { triangles, instances: plan.instances, skipped: plan.skipped, ignored: plan.ignored };
  }

  /** Points the one camera at a target (null: the canvas back buffer) and a layer, changing only what differs. */
  function aim(g: Gpu, target: RenderTarget | null, layer: Layer, clear: Color): void {
    const cam = g.cameraComponent;
    if (cam.renderTarget !== target) cam.renderTarget = target;
    if (cam.layers.length !== 1 || cam.layers[0] !== layer.id) cam.layers = [layer.id];
    if (!cam.clearColor.equals(clear)) cam.clearColor = clear;
  }

  /** One colour pass through PlayCanvas; returns its stats with the draw calls PlayCanvas counted. `withIds` also fills the id layer for the pass that follows. */
  function colourPass(g: Gpu, w: RenderWorld, f: FrameRequest, target: RenderTarget | null, withIds: boolean): Pass {
    const pass = prepare(g, w, f, withIds);
    aim(g, target, g.colourLayer, CLEAR_COLOUR);
    renderFrame(g.application);
    // PlayCanvas's own count of this layer's draws. init refused to start without it, so it is never guessed.
    const drawCalls = layerForwardDrawCalls(g.colourLayer);
    if (drawCalls === undefined) throw new Error(DRAW_COUNTER_UNAVAILABLE);
    return { ...pass, drawCalls };
  }

  /**
   * Gives back what frames allocate for themselves: the draw groups with their instance buffers, and the capture targets.
   * Called when a frame failed: PlayCanvas keeps an object whose allocation failed as one of the size asked for, and every
   * later frame of that size would draw with it and fail again. The next frame makes its own.
   */
  function dropFrameObjects(g: Gpu): void {
    aim(g, null, g.colourLayer, CLEAR_COLOUR); // the camera must not hold a target that is destroyed
    for (const byMaterial of groups.values()) for (const group of byMaterial.values()) destroyGroup(g, group);
    groups.clear();
    if (targets) destroyTargets(targets);
    targets = undefined;
  }

  function releaseAll(): void {
    const g = gpu;
    if (g) {
      try {
        for (const m of meshes.values()) releaseMesh(g, m);
        for (const m of materials.values()) releaseMaterial(g, m);
        for (const t of textures.values()) destroyTexture(t);
        if (targets) destroyTargets(targets);
        g.blank.destroy();
        for (const layout of LAYOUTS) {
          g.colourMaterials[layout].destroy();
          g.idMaterials[layout].destroy();
        }
      } catch {
        // An object a lost device already took cannot be freed twice; the application and the device go below anyway.
      }
      try {
        g.application.destroy(); // destroys the scene, the renderer and the graphics device
      } catch {
        // A device already torn down by a loss leaves nothing more to free here.
      }
      // PlayCanvas does not release the WebGL2 context it was handed; release it so a page can make many executors.
      if (g.glContext && !g.glContext.isContextLost()) loseWebglContext(g.glContext);
    }
    meshes.clear();
    materials.clear();
    textures.clear();
    groups.clear();
    measured = undefined;
    instances.gpu = 0;
    instances.cpu = 0;
    targets = undefined;
    gpu = undefined;
    world = undefined;
    ledger = createResourceLedger();
    lastRenderError = undefined;
  }

  /**
   * Walks every held mesh and every texture level and measures what PlayCanvas holds, and measures every draw group's
   * instance buffer again. Called when `stats()` finds no kept sums: after a batch committed, after a loss, at first.
   */
  function measure(): Measured {
    let meshGpu = 0;
    let meshCpu = 0;
    for (const m of meshes.values()) {
      meshGpu += m.bytes;
      // What PlayCanvas still holds: each buffer keeps the array it was given as its storage.
      meshCpu += byteLengthOf(m.vb.storage);
      for (const lod of m.lods) meshCpu += byteLengthOf(lod.ib.storage);
    }
    let textureGpu = 0;
    let textureCpu = 0;
    let textureVariantGpu = 0;
    for (const t of textures.values()) {
      textureGpu += t.bytes;
      // What PlayCanvas still holds of the levels it was given (null once released).
      for (let l = 0; l < t.levels; l++) textureCpu += byteLengthOf(t.pcTexture.getSource(l) as unknown);
      if (t.variant) {
        textureGpu += t.bytes;
        textureVariantGpu += t.bytes;
        for (let l = 0; l < t.levels; l++) textureCpu += byteLengthOf(t.variant.pcTexture.getSource(l) as unknown);
      }
    }
    for (const byMaterial of groups.values()) {
      for (const group of byMaterial.values()) measureGroup(group);
    }
    return { meshGpu, meshCpu, textureGpu, textureCpu, textureVariantGpu };
  }

  function resourceBytes(g: Gpu, w: RenderWorld): ExecutorStats['resourceBytes'] {
    const m = (measured ??= measure());
    // PlayCanvas's own tracked total for this executor's device, read again on every call, after a loss too. It
    // includes the uniform buffers PlayCanvas allocates for itself (on WebGPU its pool of dynamic uniform buffers, which
    // grows with the draws of a frame), so it overlaps the entries above and is not their sum. Omitted when unreadable.
    const libraryGpu = trackedGpuBytes(g.pcDevice);
    return {
      ...m, instanceGpu: instances.gpu, instanceCpu: instances.cpu, worldCpu: w.byteLength(),
      presentTargetsGpu: g.canvas.width * g.canvas.height * PRESENT_DEPTH_BYTES_PER_PIXEL, // an estimate: see PRESENT_DEPTH_BYTES_PER_PIXEL
      captureTargetsGpu: targets ? targets.width * targets.height * CAPTURE_BYTES_PER_PIXEL : 0,
      ...(libraryGpu === undefined ? {} : { libraryGpu }),
    };
  }

  /** `alive` answers false once `destroy` ended the life this device is for; the caller checks it again on what is returned. */
  async function createDevice(o: ExecutorInit, canvas: HTMLCanvasElement, alive: () => boolean):
    Promise<{ ok: true; pcDevice: GraphicsDevice; adapter: string; glContext?: WebGL2RenderingContext } | { ok: false; result: InitResult }> {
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
      if (gl.isContextLost()) return failed('the canvas\'s WebGL2 context is lost (an executor destroyed on it released it): give a new canvas');
      try {
        const device = new WebglGraphicsDevice(canvas, { gl, antialias: false, alpha: true, depth: true, stencil: false });
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null;
        return { ok: true, pcDevice: device, glContext: gl, adapter: typeof renderer === 'string' && renderer !== '' ? renderer : 'webgl2' };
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
    if (!alive()) return failed(DESTROYED_IN_INIT);
    if (!probe) return unavailable('navigator.gpu.requestAdapter returned no adapter');
    // Destructured: `device` is a tagged PlayCanvas member name, and this is the browser's GPUAdapterInfo.
    const { description = '', vendor = '', architecture = '', device: chip = '' } = (probe.info as GPUAdapterInfo | undefined) ?? {};
    const named = description || [vendor, architecture, chip].filter((s) => s !== '').join(' ');
    let device: WebgpuGraphicsDevice | undefined;
    try {
      // PlayCanvas requests every compressed-texture feature the adapter offers (WebgpuGraphicsDevice#_applyFeatures).
      // alpha false: PlayCanvas then configures the canvas opaque, as Poof's WebGPU backend does; with alpha true it
      // configures it premultiplied, and the browser has to blend a canvas whose every pixel is opaque anyway.
      device = new WebgpuGraphicsDevice(canvas, {
        antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance',
      });
      // No glslang / twgsl URLs: every shader here comes with WGSL, so PlayCanvas needs no GLSL transpiler.
      await withTimeout(initWebgpuDevice(device), DEVICE_TIMEOUT_MS, 'PlayCanvas WebgpuGraphicsDevice.initWebGpu');
    } catch (e) {
      try {
        device?.destroy();
      } catch {
        // nothing more to free
      }
      return failed(`PlayCanvas could not create its WebGPU device: ${message(e)}`);
    }
    return { ok: true, pcDevice: device, adapter: named !== '' ? named : 'webgpu' };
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
      if (gl && !gl.isContextLost()) loseWebglContext(gl);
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

    const instanceFormat = instanceFormatOf(device);
    if (instanceFormat.size !== INSTANCE_BYTES) throw new Error(`instance vertex format is ${instanceFormat.size} bytes, expected ${INSTANCE_BYTES}`);
    const vertexFormats = { pms1: vertexFormatOf(device, 'pms1'), terrain: vertexFormatOf(device, 'terrain') };
    const blank = new Texture(device, {
      name: 'poof-blank', width: 1, height: 1, format: PIXELFORMAT_RGBA8, mipmaps: false, levels: [new Uint8Array([255, 255, 255, 255])],
    });
    // WebGPU: the families PlayCanvas was granted. Flags that are gone fail init rather than report rgba8 alone.
    const granted = gl ? undefined : webgpuCompression(device);
    if (!gl && !granted) {
      blank.destroy();
      throw new Error(NO_COMPRESSION_FLAGS);
    }
    const textureTargets = gl ? webglTextureTargets((name) => gl.getExtension(name) !== null) : webgpuTextureTargets(granted!);
    const g: Gpu = {
      api, pcDevice: device, canvas, ...(gl ? { glContext: gl } : {}), application: app, cameraComponent: camera, colourLayer, idLayer, node: new GraphNode('poof-draw-groups'),
      colourMaterials: { pms1: shaderMaterial('pms1', false), terrain: shaderMaterial('terrain', false) },
      idMaterials: { pms1: shaderMaterial('pms1', true), terrain: shaderMaterial('terrain', true) },
      vertexFormats, instanceFormat, blank,
      uniforms: { view: device.scope.resolve('poof_view'), projection: device.scope.resolve('poof_projection'), role: device.scope.resolve('poof_role') },
      textureTargets, maxTextureSize: device.maxTextureSize,
      lostRejection: new Promise<never>(() => {}),
    };
    g.lostRejection = new Promise<never>((_, reject) => {
      device.on('devicelost', () => {
        g.lost ??= `the ${api === 'webgpu' ? 'WebGPU device' : 'WebGL2 context'} was lost`;
        measured = undefined; // what PlayCanvas holds after a loss is measured again
        reject(new Error(g.lost));
      });
    });
    g.lostRejection.catch(() => {}); // observed by the races; this only keeps an unraced loss from being unhandled
    return g;
  }

  /** The loss, remembered from the first time it is seen (PlayCanvas may restore the device; this does not forget). */
  function lostNow(g: Gpu): string | undefined {
    if (g.lost === undefined && (deviceContextLost(g.pcDevice) === true || g.glContext?.isContextLost())) {
      g.lost = 'the graphics context is lost';
      measured = undefined; // what PlayCanvas holds after a loss is measured again
    }
    return g.lost;
  }

  /**
   * The one error check of an operation on WebGL2 (ruling R41, the same in Poof's WebGL2 backend): the GL error its
   * calls left, or undefined; undefined on WebGPU, where error scopes do this. `getError` is a blocking round trip to
   * the GPU process, so it is called exactly once per resource batch (after all its uploads), per `render` (after the
   * draw) and per `capture` (after its two passes), and nothing is drained beforehand: every operation ends with its
   * check, so the flag is clean when the next one starts. On an error the remaining flags are read too (bounded), so
   * the next operation is judged alone.
   */
  function glErrorOf(gl: WebGL2RenderingContext | undefined): string | undefined {
    if (!gl) return undefined;
    const error = gl.getError();
    if (error === gl.NO_ERROR) return undefined;
    for (let i = 0; i < 16 && gl.getError() !== gl.NO_ERROR; i++);
    return `GL error 0x${error.toString(16)}`;
  }

  const notDrawn = (frame: number, why: string): { drawn: boolean } => {
    lastRenderError = { frame, message: why };
    return { drawn: false };
  };

  function createMesh(g: Gpu, c: MeshCommand): PcMesh {
    const made: { destroy(): void }[] = [];
    // A type, not a check: the ledger refused any skin1 mesh, since this executor reports no skinning capability.
    const layout = c.layout as UnskinnedLayout;
    try {
      const format = g.vertexFormats[layout];
      // A copy of exactly the bytes that arrived: PlayCanvas keeps what it is given as the buffer's storage.
      const vb = new VertexBuffer(g.pcDevice, format, c.vertices.byteLength / format.size, { usage: BUFFER_STATIC, data: c.vertices.slice() });
      made.push(vb);
      const lods = c.lods.map((l): PcLod => {
        const wide = l.indices instanceof Uint32Array;
        const ib = new IndexBuffer(g.pcDevice, wide ? INDEXFORMAT_UINT32 : INDEXFORMAT_UINT16, l.indices.length, BUFFER_STATIC, l.indices.slice());
        made.push(ib);
        const parts: Drawable[] = [];
        for (let p = 0; p < l.parts.length / 2; p++) {
          const mesh = new Mesh(g.pcDevice);
          mesh.vertexBuffer = vb;
          mesh.indexBuffer[0] = ib;
          mesh.primitive[0] = { type: PRIMITIVE_TRIANGLES, base: l.parts[p * 2], baseVertex: 0, count: l.parts[p * 2 + 1], indexed: true };
          mesh.incRefCount(); // this executor's own reference: destroying a MeshInstance must not destroy the drawable
          parts.push({ pcMesh: mesh, indexCount: l.parts[p * 2 + 1] });
        }
        return { ib, parts };
      });
      const bytes = c.vertices.byteLength + c.lods.reduce((n, l) => n + l.indices.byteLength, 0);
      return { layout, vb, lods, decode: c.decode, bytes };
    } catch (e) {
      for (const b of made) b.destroy();
      throw e;
    }
  }

  /** One PlayCanvas Texture of `levels` (copied), with the address mode `wrap`; sources released in that configuration. */
  function makeTexture(g: Gpu, c: Pick<TextureCommand, 'target' | 'srgb' | 'width' | 'height'>, levels: readonly Uint8Array[], wrap: number): Texture {
    const texture = new Texture(g.pcDevice, {
      name: `poof-${c.target}`, width: c.width, height: c.height, format: pcTextureFormat(c.target, c.srgb),
      // mipmaps must stay true for numLevels above 1 to count (Texture#_updateNumLevels); with every level given PlayCanvas generates none.
      mipmaps: true, numLevels: levels.length,
      minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, anisotropy: 1, addressU: wrap, addressV: wrap,
      // Stock: copies of exactly the bytes that arrived, because PlayCanvas keeps what it is given and must not pin
      // the batch's buffer. With releaseSources PlayCanvas uploads these in the constructor and the sources are
      // dropped just below, so the arriving bytes are handed over as they are and nothing is copied to be thrown away.
      levels: releaseSources ? [...levels] : levels.map((l) => l.slice()),
    });
    try {
      if (texture.numLevels !== levels.length) throw new Error(`PlayCanvas made ${texture.numLevels} levels of ${levels.length}`);
      if (g.glContext && !limitWebglMipLevels(g.glContext, texture, levels.length)) throw new Error(NO_MIP_LIMIT);
      // Never report release-sources while keeping the sources.
      if (releaseSources && !releaseTextureSources(texture)) throw new Error(NO_RELEASE);
    } catch (e) {
      texture.destroy();
      throw e;
    }
    return texture;
  }

  function createTexture(g: Gpu, c: TextureCommand): PcTexture {
    // Not reachable: ledger.check refuses a target outside textureTargets first (R28). Kept so a target the device lacks
    // can never reach PlayCanvas.
    if (!g.textureTargets.includes(c.target)) throw new Error(`texture target ${c.target} is not supported by this executor`);
    const texture = makeTexture(g, c, c.levels, ADDRESS_CLAMP_TO_EDGE);
    return {
      pcTexture: texture, srgb: c.srgb, bytes: c.levels.reduce((n, l) => n + l.byteLength, 0), levels: c.levels.length, pending: c.levels,
      command: { target: c.target, srgb: c.srgb, width: c.width, height: c.height },
    };
  }

  /** What the held state after `commands` needs in wrap variants (R29): the variants to make, and the textures whose variant goes. */
  interface VariantPlan { make: { t: PcTexture; pcTexture: Texture; wrap: number; other: number }[]; drop: PcTexture[] }

  /**
   * Walks the batch over the held maps to the state it commits, finds every texture its materials then name under both
   * wraps, and makes the missing variants (from the arriving bytes for a texture of this batch, else from the sources
   * PlayCanvas kept). Throws naming the texture when a variant cannot be made; the caller frees what was made.
   */
  function planVariants(g: Gpu, commands: readonly ResourceBatch['commands'][number][], created: ReadonlyMap<number, PcTexture>, plan: VariantPlan): void {
    const wrapsOf = new Map<number, { wrap: number; textures: readonly number[] }>();
    for (const [id, m] of materials) wrapsOf.set(id, { wrap: m.wrap, textures: m.textures });
    const next = new Map<number, PcTexture>(textures);
    commands.forEach((c, i) => {
      if (c.op === 'createMaterial') wrapsOf.set(c.id, { wrap: c.wrap === 'repeat' ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE, textures: c.textures });
      else if (c.op === 'createTexture') next.set(c.id, created.get(i)!);
      else if (c.op === 'release' && c.kind === 'material') wrapsOf.delete(c.id);
      else if (c.op === 'release' && c.kind === 'texture') next.delete(c.id);
    });
    const needed = new Map<number, Set<number>>();
    for (const m of wrapsOf.values()) {
      for (const id of m.textures) {
        if (id === 0) continue;
        let set = needed.get(id);
        if (!set) needed.set(id, (set = new Set()));
        set.add(m.wrap);
      }
    }
    for (const [id, t] of next) {
      const both = (needed.get(id)?.size ?? 0) > 1;
      if (!both) {
        if (t.variant) plan.drop.push(t);
        continue;
      }
      if (t.variant) continue;
      // The primary keeps its address mode; the variant takes the other wrap.
      const other = t.pcTexture.addressU === ADDRESS_REPEAT ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE;
      const wrap = other === ADDRESS_REPEAT ? ADDRESS_CLAMP_TO_EDGE : ADDRESS_REPEAT;
      let levels: Uint8Array[] | undefined = t.pending;
      if (!levels) {
        const kept = Array.from({ length: t.levels }, (_, l) => t.pcTexture.getSource(l) as unknown);
        if (kept.every((x): x is Uint8Array => x instanceof Uint8Array)) levels = kept;
      }
      if (!levels) throw new Error(`texture ${id}: ${releaseSources ? RELEASED_VARIANT : 'PlayCanvas kept no sources to make a wrap variant from'}`);
      plan.make.push({ t, pcTexture: makeTexture(g, t.command, levels, wrap), wrap, other });
    }
  }

  function createMaterial(c: MaterialCommand): PcMaterial {
    return {
      factor: Float32Array.of(c.baseColor[0] / 255, c.baseColor[1] / 255, c.baseColor[2] / 255, c.baseColor[3] / 255),
      uv: Float32Array.of(c.uv[0], c.uv[1], c.uv[2], c.uv[3]),
      textures: [...c.textures],
      wrap: c.wrap === 'repeat' ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE,
      tint: c.vertexColor === 'tint',
      needsTangent: needsTangent(c),
    };
  }

  async function apply(g: Gpu, b: ResourceBatch, alive: () => boolean): Promise<ResourceResult> {
    const lost = lostNow(g);
    if (lost) return { ok: false, reason: 'failed', detail: lost };
    // Seq, the command rules (the device's targets included, R28) and every release are checked before anything is created.
    const held = { mesh: meshes.keys(), material: materials.keys(), texture: textures.keys() };
    const checked = ledger.check(b, held, { maxTextureSize: g.maxTextureSize, textureTargets: g.textureTargets });
    if (!checked.ok) return checked;
    const gpuDevice = g.api === 'webgpu' ? webgpuDeviceOf(g.pcDevice) : undefined;
    gpuDevice?.pushErrorScope('out-of-memory');
    gpuDevice?.pushErrorScope('validation');
    let staged: ReturnType<typeof stageResources<PcMesh, PcMaterial, PcTexture>>;
    let errors: Promise<string | undefined> | undefined;
    const created = new Map<number, PcTexture>();
    const variants: VariantPlan = { make: [], drop: [] };
    let variantError: string | undefined;
    try {
      staged = stageResources(checked.commands, { meshes, materials, textures }, {
        createMesh: (c) => createMesh(g, c),
        createMaterial,
        createTexture: (c, i) => {
          const t = createTexture(g, c);
          created.set(i, t);
          return t;
        },
        destroyMesh: (m) => releaseMesh(g, m),
        destroyMaterial: (m) => releaseMaterial(g, m),
        destroyTexture,
      });
      if (staged.ok) {
        try {
          planVariants(g, checked.commands, created, variants);
        } catch (e) {
          variantError = message(e);
        }
      }
    } finally {
      // Popped whatever happened, so no scope is left pushed.
      if (gpuDevice) errors = popScopes(gpuDevice, 2);
    }
    let gpuError: string | undefined;
    if (errors) {
      try {
        gpuError = await Promise.race([errors, g.lostRejection]);
      } catch {
        // lost while waiting: reported below
      }
    } else {
      // WebGL2: the batch's one error check, after every upload it made.
      gpuError = glErrorOf(g.glContext);
    }
    for (const t of created.values()) delete t.pending; // the arriving bytes are kept only while the batch is staged
    /** Frees what this batch made and changes nothing else; never throws, so applyResources always answers. */
    const undo = (): void => {
      try {
        for (const v of variants.make) v.pcTexture.destroy();
        if (staged.ok) staged.staged.abort();
      } catch {
        // An object a lost or destroyed device already took cannot be freed twice.
      }
    };
    // The life may have ended while the error scopes were popped: nothing of this batch may reach the next life.
    if (!alive()) {
      undo();
      return gate.destroyed();
    }
    if (!staged.ok) return { ok: false, reason: 'failed', detail: lostNow(g) ?? `PlayCanvas failed to build a resource: ${staged.detail}` };
    const lostAfter = lostNow(g);
    if (lostAfter || gpuError !== undefined || variantError !== undefined) {
      undo();
      return { ok: false, reason: 'failed', detail: lostAfter ?? (variantError !== undefined ? variantError : `a GPU error while PlayCanvas built the batch: ${gpuError}`) };
    }
    // The maps and the seq move together: nothing that can throw stands between the two commits, so a batch is never
    // half applied (maps changed, seq not advanced, the promise rejected).
    staged.staged.commit();
    ledger.commit(b);
    measured = undefined; // what the executor holds changed: stats() measures it again
    for (const v of variants.make) {
      v.t.variant = { pcTexture: v.pcTexture, wrap: v.wrap };
      setWrap(v.t.pcTexture, v.other);
    }
    const stillHeld = new Set(textures.values());
    for (const t of variants.drop) {
      // A texture the batch retired was destroyed whole by the commit; only a held one still has its variant to free.
      if (!t.variant || !stillHeld.has(t)) continue;
      const gone = t.variant.pcTexture;
      delete t.variant;
      try {
        gone.destroy();
      } catch {
        // An object a lost device already took cannot be freed twice; the batch is committed either way.
      }
    }
    return { ok: true, seq: ledger.seq() };
  }

  /** One `init` that no other init of this life overlaps; `alive` answers false once `destroy` ended the life. */
  async function start(i: ExecutorInit, alive: () => boolean): Promise<InitResult> {
    // Another PlayCanvas than the pinned one is refused before anything is touched: see pcShim.ts.
    const refusal = versionRefusal(o.loadedVersion ?? version);
    if (refusal !== undefined) return { ok: false, reason: 'init-failed', detail: refusal };
    const unavailable = (detail: string): InitResult => ({ ok: false, reason: 'api-unavailable', detail });
    if (i.api !== 'webgl2' && i.api !== 'webgpu') return unavailable(`playcanvas draws api 'webgl2' and 'webgpu', not '${i.api}'`);
    if (!(i.width > 0 && i.height > 0)) return { ok: false, reason: 'init-failed', detail: 'width and height must be positive' };
    const badSamples = presentSamplesViolation(i.presentSamples);
    if (badSamples !== undefined) return { ok: false, reason: 'init-failed', detail: badSamples };
    if (!i.canvas) return unavailable(`no canvas was given, so PlayCanvas has no ${i.api === 'webgpu' ? 'WebGPU' : 'WebGL2'} surface to draw with`);
    let nextWorld: RenderWorld;
    try {
      nextWorld = createRenderWorld(i.capacity ?? DEFAULT_EXECUTOR_CAPACITY);
    } catch (e) {
      return { ok: false, reason: 'init-failed', detail: `capacity: ${message(e)}` };
    }
    const canvas = i.canvas as HTMLCanvasElement;
    let made: Awaited<ReturnType<typeof createDevice>>;
    try {
      made = await createDevice(i, canvas, alive);
    } catch (e) {
      return { ok: false, reason: 'init-failed', detail: `creating the graphics device threw: ${message(e)}` };
    }
    if (!made.ok) return made.result;
    if (!alive()) {
      try {
        made.pcDevice.destroy();
      } catch {
        // a device that cannot be torn down cleanly is held by nothing else
      }
      if (made.glContext && !made.glContext.isContextLost()) loseWebglContext(made.glContext);
      return { ok: false, reason: 'init-failed', detail: DESTROYED_IN_INIT };
    }
    let g: Gpu;
    try {
      g = build(i.api, made.pcDevice, canvas, made.glContext);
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
    last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
    lastId = undefined;
    drew = false;
    const info: ExecutorInfo = {
      executor: 'playcanvas', api: i.api, adapter: made.adapter, features: featuresOf(o), textureTargets: [...g.textureTargets], maxTextureSize: g.maxTextureSize,
      // No anisotropy is applied yet (boundary-v2-drawing): the device's limit is read when lit drawing lands.
      maxAnisotropy: 1,
      // It draws no skin1 mesh: its ledger refuses one as unsupported-layout (the limits it passes say no skinning).
      capabilities: { skinning: false },
    };
    return { ok: true, info };
  }

  return {
    async init(i: ExecutorInit): Promise<InitResult> {
      if (gpu) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      const life = lives.token();
      if (starting === life) return { ok: false, reason: 'init-failed', detail: INITIALISING };
      starting = life;
      try {
        return await start(i, () => lives.token() === life);
      } finally {
        if (starting === life) starting = undefined;
      }
    },

    async applyResources(b: ResourceBatch): Promise<ResourceResult> {
      const g = live();
      return gate.run((alive) => apply(g, b, alive));
    },

    applyWorld: (b) => {
      live();
      return world!.apply(b);
    },

    render(f: FrameRequest) {
      const g = live();
      const issued = ++renders;
      const lost = lostNow(g);
      if (lost) return notDrawn(f.frame, lost);
      const bad = frameViolation(f, { maxTextureSize: g.maxTextureSize });
      if (bad !== undefined) return notDrawn(f.frame, bad);
      const { width: w, height: h } = f.viewport;
      // PlayCanvas sizes its back buffer from the canvas (GraphicsDevice#width is canvas.width).
      if (g.canvas.width !== w) g.canvas.width = w;
      if (g.canvas.height !== h) g.canvas.height = h;
      // As in Poof's WebGL2 backend: a drawing buffer the browser made smaller would cut the frame off at its edge.
      const { drawingBufferWidth: bw = w, drawingBufferHeight: bh = h } = g.glContext ?? {};
      if (bw < w || bh < h) return notDrawn(f.frame, `the browser gave the canvas a ${bw}x${bh} drawing buffer for a ${w}x${h} frame`);
      const gpuDevice = g.api === 'webgpu' ? webgpuDeviceOf(g.pcDevice) : undefined;
      gpuDevice?.pushErrorScope('out-of-memory');
      gpuDevice?.pushErrorScope('validation');
      let error: Promise<string | undefined> | undefined;
      try {
        last = colourPass(g, world!, f, null, false);
        lastId = undefined;
        drew = true;
      } catch (e) {
        glErrorOf(g.glContext); // leave the flag clean for the next operation
        dropFrameObjects(g);
        return notDrawn(f.frame, `PlayCanvas failed to draw the frame: ${message(e)}`);
      } finally {
        if (gpuDevice) error = popScopes(gpuDevice, 2);
      }
      // A WebGPU error (no memory, or a call it refused) surfaces after this call returns: it is kept for stats().lastRenderError under the
      // number of the frame that was submitted, and only while no newer render has been issued.
      const submitted = f.frame;
      void error?.then((e) => {
        if (e === undefined || g.lost !== undefined || gpu !== g) return;
        dropFrameObjects(g);
        if (renders === issued) lastRenderError = { frame: submitted, message: `render: ${e}` };
      });
      // WebGL2: the frame's one error check, after the draw.
      const glError = glErrorOf(g.glContext);
      const lostAfter = lostNow(g);
      if (lostAfter) return notDrawn(f.frame, lostAfter);
      if (glError !== undefined) {
        dropFrameObjects(g);
        return notDrawn(f.frame, `${glError} while drawing to the canvas`);
      }
      lastRenderError = undefined;
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const g = live();
      // On a lost device the readback has nothing real to return: never resolve with it.
      const lostBefore = lostNow(g);
      if (lostBefore) throw new Error(`capture failed: ${lostBefore}`);
      const bad = frameViolation(f, { maxTextureSize: g.maxTextureSize });
      if (bad !== undefined) throw new Error(`capture failed: ${bad}`);
      const { width: w, height: h } = f.viewport;
      const gpuDevice = g.api === 'webgpu' ? webgpuDeviceOf(g.pcDevice) : undefined;
      gpuDevice?.pushErrorScope('out-of-memory');
      gpuDevice?.pushErrorScope('validation');
      let scopes: Promise<string | undefined> | undefined;
      let t: Targets;
      try {
        if (!targets || targets.width !== w || targets.height !== h) {
          if (targets) destroyTargets(targets);
          targets = undefined;
          targets = createTargets(g.pcDevice, w, h);
        }
        t = targets;
        last = colourPass(g, world!, f, t.colorTarget, true);
        aim(g, t.idTarget, g.idLayer, CLEAR_IDS);
        renderFrame(g.application);
        // PlayCanvas's own count of the id layer's draws, as for the colour layer: never guessed.
        const idCalls = layerForwardDrawCalls(g.idLayer);
        if (idCalls === undefined) throw new Error(DRAW_COUNTER_UNAVAILABLE);
        lastId = { drawCalls: idCalls, triangles: last.triangles, instances: last.instances };
        drew = true;
      } catch (e) {
        glErrorOf(g.glContext); // leave the flag clean for the next operation
        dropFrameObjects(g);
        throw new Error(`capture failed: ${message(e)}`);
      } finally {
        if (gpuDevice) scopes = popScopes(gpuDevice, 2);
      }
      // WebGL2: the capture's one error check, after its two passes and before the readback is awaited.
      const glError = glErrorOf(g.glContext);
      if (glError !== undefined) {
        if (lostNow(g) === undefined) dropFrameObjects(g);
        throw new Error(`capture failed: ${glError} while drawing`);
      }
      let raw: { color: Uint8Array; ids: Uint32Array };
      try {
        const [read, scope] = await Promise.race([Promise.all([readTargets(t), scopes]), g.lostRejection]);
        if (scope !== undefined) throw new Error(scope);
        raw = read;
      } catch (e) {
        if (lostNow(g) === undefined && gpu === g) dropFrameObjects(g);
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
        passes: drew
          ? { colour: { drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances }, ...(lastId ? { id: { ...lastId } } : {}) }
          : {},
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
      if (g.glContext) loseWebglContext(g.glContext);
      else webgpuDeviceOf(g.pcDevice)?.destroy();
      // Sticky, set here and never cleared. On WebGPU it is what makes this forced loss visible at all: PlayCanvas fires
      // no 'devicelost' for a loss whose reason is 'destroyed' (WebgpuGraphicsDevice treats that as its own teardown),
      // and device.contextLost stays false, so lostNow would otherwise never see it.
      g.lost ??= `forceLoss() lost the ${g.api === 'webgpu' ? 'WebGPU device' : 'WebGL2 context'}`;
      measured = undefined; // what PlayCanvas holds after a loss is measured again
    },

    destroy() {
      lives.end(); // an init or an applyResources still unsettled belongs to the life that ends here
      releaseAll();
      last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
      lastId = undefined;
      drew = false;
    },
  };
}
