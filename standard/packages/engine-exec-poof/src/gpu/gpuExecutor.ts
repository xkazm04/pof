/**
 * Poof's WebGPU backend. Textured triangles, opaque or masked, instanced by (mesh, LOD, part, material) as `planDraw`
 * groups them: per-instance model matrix, base colour, entity id, row tint and light sample are instance-step vertex
 * attributes in one shared buffer (`drawGroups.ts`), so each group is one `drawIndexed` with its own `firstInstance`.
 *
 * Boundary version 3, lit. A frame without a lighting block is drawn unlit, as version 2 drew it, times the row's
 * tint. A frame with one is shaded in the look it names (`litShaders.ts`, a line-by-line port of
 * `@pof-std/engine-materials`, the twin of the WebGL2 backend's): the material and light terms of both looks on both
 * mesh layouts, sun visibility (the bake, the light texture's channels or the row's sun sample, and with a shadow block
 * the shadow map near the camera, received as `shadowReceive` states and faded to the bake), fog, exposure and the
 * display curve, the sky where nothing is drawn, masked coverage in colour, id, depth and the shadow pass, and every
 * debug output. A frame with a shadow block draws the shadow map first, in a render pass of its own in the same command
 * encoder (`shadowPass.ts`). A row whose material is of kind `water` takes the water path in a lit frame
 * (`waterModuleWgsl`, the twin of the WebGL2 backend's). No look parameter is a default here: the light is the frame's lighting block (`frameBlock.ts`), and a
 * look's own numbers are constants of the modules compiled for it (`lookConstants.ts`).
 *
 * Resources. A mesh keeps its vertex bytes as they arrive in one buffer and each LOD's indices, at the width they
 * arrive with, in a buffer of its own (a buffer is allocated in whole 4-byte words, as `writeBuffer` requires); a pms1
 * mesh also gets a small uniform with its decode. A texture is created with exactly its level count
 * (`mipLevelCount`) in the sRGB format when `srgb` (`textures.ts`), and every level is written with its own layout.
 * `meshGpu` is the vertex bytes plus every LOD's index bytes, `textureGpu` the sum of the level bytes, as they arrived.
 * A material holds a small uniform (uv transform, flags and alpha cutoff) and, per anisotropy a frame samples with, a
 * bind group of its sampler (repeat or clamp, trilinear) and its five role textures, rebuilt when a texture it names is
 * replaced. An unlit frame samples without anisotropy; a lit one with `min(look.anisotropy, info.maxAnisotropy)`.
 * WebGPU has no query for the device's limit: a sampler's `maxAnisotropy` is clamped by the implementation to what the
 * device filters, and the Direct3D 12 adapters Chrome uses on this machine filter up to 16 (every Direct3D feature
 * level from 10 up requires 16), so `info.maxAnisotropy` reports 16. The device is created with every compressed-texture feature the adapter
 * offers, and a target is reported only when its feature was granted.
 *
 * Counted in no byte entry: each material's 32-byte uniform, each pms1 mesh's 48-byte decode uniform, the 144-byte
 * frame uniform and the 432-byte frame block of a lit frame, the samplers, the 1 x 1 blank texture, the 1 x 1 depth
 * placeholder of the lit frame group, and the up to 3 bytes of padding that round a vertex or index buffer up to whole
 * words. The shadow map is `shadowMapGpu`. None of them is the mesh or texture bytes the
 * boundary delivered (no `ResourceBytes` entry has their scope), and the runtime's ledger reconciles against `meshGpu`
 * and `textureGpu`, which count exactly the bytes that arrived, so leaving them out keeps that reconcile exact.
 *
 * Drawing. One pipeline per variant (mesh layout, coverage, shading, pass: `pipelines.ts`): the four unlit, opaque ones
 * are built with `createRenderPipelineAsync` at init, every other one, each look's sky and each shadow pipeline (layout,
 * coverage), the first time a frame draws with it, and all are counted in `stats().pipelines`. A lit frame without a debug output draws its sky first, one
 * triangle over the viewport that writes no depth, then the groups over it. `render` draws colour only into the canvas's current texture (configured opaque, in
 * the canvas's preferred format: `presentFormatOf`), with a depth32float buffer of its own for the depth test, at
 * `f.viewport` size: the canvas backing store is resized first when it differs. Within one pass a vertex buffer, an
 * index buffer or a bind group is set only when it differs from what the pass has. `capture` draws into offscreen targets created on the first capture (see
 * `targets.ts`) and reads them back with `copyTextureToBuffer` and `mapAsync`, so it never depends on a canvas. Back
 * faces are culled (counter-clockwise is the front).
 *
 * Skinning (`info.capabilities.skinning`; Skinning in the executor contract). It takes `skin1` meshes (with a decode uniform,
 * as `pms1`'s) and `applyPoses` under the shared pose table, which works on a lost device and forgets a destroyed row's pose.
 * A frame that draws a skinned row, in the colour pass or the shadow pass, packs one palette run per such row
 * (`../skin.ts`: its pose when it fits its mesh, else the identity palette) into one storage buffer (group 3) and each
 * skinned instance's palette base into vertex buffer 2 (`skin.ts`); every pass then draws that row through a `skin1`
 * pipeline, `pms1`'s with the decoded position, the normal and the tangent skinned in the vertex stage, so colour, entity
 * id, depth and the shadow map all see the pose. A frame without a skinned row writes neither buffer, and its pipelines,
 * bind groups and draws are those it had before skinning. Both buffers are counted in `instanceGpu` (per-frame row data,
 * as the instances are), their staging in `instanceCpu`. Nothing here culls, and the casters are the frame's list, so no
 * bounds radius is read.
 *
 * Errors. Resource creation, render and capture run inside error scopes that are popped in a `finally`, so a throw
 * leaves no scope pushed. A batch with a GPU error is undone and answers `failed`; a render's error arrives later and
 * is kept in `lastRenderError` under the frame that submitted it. A `popErrorScope` that rejects (not a loss) counts as
 * an error with its reason, never as "no error". A frame that failed also gives back what frames allocate for themselves
 * (`dropFrameObjects`), so one that ran out of memory does not leave the frames after it drawing with an invalid buffer. A device loss is remembered; the backend does not recover by itself.
 */
import type {
  Capture, DrawPlan, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, MaterialCommand, MeshCommand, MeshLayout, PassStats,
  PoseBatch, PoseResult, RenderWorld, ResourceBatch, ResourceResult, TextureCommand, TextureTarget,
} from '@pof-std/engine-render3d';
import { LOOKS } from '@pof-std/engine-materials';
import {
  BUSY_DETAIL, DESTROYED_IN_INIT, PALETTE_FLOATS, TEXTURE_ROLES, createPoseTable, createResourceLedger, frameViolation, layoutIsQuantised, notInitialised, planDraw, skinJointCount, stageResources,
} from '@pof-std/engine-render3d';
import {
  INSTANCE_BYTES, drawRange, instanceCapacityFor, instanceRefusal, materialEntry, materialFlags, meshEntry, packInstances, packShadowInstances, poofMaterial, type PoofMaterial,
} from '../drawGroups.ts';
import { FRAME_BLOCK_BYTES, FRAME_BLOCK_FLOATS, packFrameBlock } from '../lit/frameBlock.ts';
import { lookAnisotropy } from '../lit/lookConstants.ts';
import { drawsSky, shadingOf, type DrawPass } from '../lit/variants.ts';
import { applyPosesTo, createPaletteStaging, packPalettes } from '../skin.ts';
import { GPU_TEXTURE_FORMATS, gpuFeaturesToRequest, gpuLevelCopy, gpuTextureTargets } from '../textures.ts';
import { createGpuPipelines, createLayouts, type GpuLayouts, type GpuPipelines } from './pipelines.ts';
import { DECODE_UNIFORM_BYTES, FRAME_UNIFORM_BYTES, MATERIAL_UNIFORM_BYTES } from './shaders.ts';
import { SHADOW_FORMAT, SHADOW_TEXEL_BYTES, createShadowMapTexture } from './shadowPass.ts';
import { PALETTE_BASE_BYTES, PALETTE_JOINT_BYTES } from './skin.ts';
import {
  BUFFER_USAGE, MAP_READ, PRESENT_DEPTH_BYTES_PER_PIXEL, SHADER_STAGE, TARGET_BYTES_PER_PIXEL, TEXTURE_USAGE,
  createPresentDepth, createTargets, destroyTargets, encodeReadback, presentFormatOf, unpackReadback, type Targets,
} from './targets.ts';

const FEATURES = ['opaque-triangles', 'masked-coverage', 'unlit-textured', 'lit-looks', 'instanced', 'back-face-cull', 'no-transparency'];
const FORCED = 'forceLoss() destroyed the device';
/** The anisotropy reported as the device's limit: see the header. A lit frame applies `min(look.anisotropy, this)`. */
const MAX_ANISOTROPY = 16;

interface GpuLod { index: GPUBuffer; format: GPUIndexFormat; parts: Uint32Array }
/** `jointCount`: the joint count a pose for it carries (`skinJointCount`), 0 for a mesh that is not skin1. */
interface GpuMesh { layout: MeshLayout; vertex: GPUBuffer; lods: GpuLod[]; decode?: { buffer: GPUBuffer; group: GPUBindGroup }; bytes: number; jointCount: number }
interface GpuTexture { texture: GPUTexture; view: GPUTextureView; srgb: boolean; bytes: number }
/** A bind group of a material, for one anisotropy, and the textures it was built with. */
interface MaterialGroup { group: GPUBindGroup; key: (GpuTexture | undefined)[] }
/** A material with its uniform and, once drawn, its bind group per anisotropy. */
interface GpuMaterial extends PoofMaterial { uniform: GPUBuffer; groups: Map<number, MaterialGroup> }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number }
/** render's own targets: the depth buffer and, with multisampling, the colour it resolves to the canvas from. */
interface PresentDepth { texture: GPUTexture; view: GPUTextureView; width: number; height: number; colour?: { texture: GPUTexture; view: GPUTextureView } }
/** The repeat and the clamp sampler of one anisotropy. */
interface SamplerPair { repeat: GPUSampler; clamp: GPUSampler }
/** The shadow map: its texture, the view the pass draws into and the lit modules read, and its side. */
interface ShadowMap { texture: GPUTexture; view: GPUTextureView; size: number }
/** The shadow plan as this backend draws it. */
type GpuShadowPlan = NonNullable<DrawPlan<GpuMesh, GpuMaterial>['shadow']>;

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

/** `presentSamples`: 1, or 4 to draw `render` multisampled (`ExecutorInit.presentSamples`); captures and the shadow pass are single-sampled. */
export function createGpuExecutor(world: RenderWorld, presentSamples: 1 | 4 = 1, skyClear?: [number, number, number, number], doubleSidedSkin = false): Executor {
  const black: [number, number, number, number] = [0, 0, 0, 1];
  const background = (f: FrameRequest) => skyClear && drawsSky(f) ? skyClear : black;
  let device: GPUDevice | undefined;
  /** Raised by `destroy`, so an `init` still waiting on the browser sees that its life is over. */
  let destroys = 0;
  let lostMessage: string | undefined;
  /** Rejects once the device is lost; raced against every wait on the GPU so none can hang. */
  let lostRejection: Promise<never> = new Promise<never>(() => {});
  let layouts: GpuLayouts | undefined;
  let pipelines: GpuPipelines | undefined;
  /** The unlit frame uniform (matrices and the stored-role output) and its bind group. */
  let frameUniform: GPUBuffer | undefined;
  let frameGroup: GPUBindGroup | undefined;
  /**
   * The frame block of a lit frame (`frameBlock.ts`); its two bind groups, one with the placeholder map (a frame without
   * a shadow block) and one with the shadow map (the view it was made with is `litGroupShadowView`), so frames that
   * alternate between the two make no group; and the shadow pass's group, the same block alone, so the map it draws
   * into is not bound in that pass.
   */
  let litUniform: GPUBuffer | undefined;
  let litGroupPlaceholder: GPUBindGroup | undefined;
  let litGroupShadow: GPUBindGroup | undefined;
  let litGroupShadowView: GPUTextureView | undefined;
  let shadowGroup: GPUBindGroup | undefined;
  /** Group 1 of an opaque caster's pipeline, which reads no material. */
  let emptyGroup: GPUBindGroup | undefined;
  /** 1 x 1 depth: what the lit frame group holds until the first frame with a shadow block makes the map. */
  let placeholderMap: ShadowMap | undefined;
  /** The shadow map, made by the first frame with a shadow block (`shadowPass.ts`). */
  let shadowMap: ShadowMap | undefined;
  /** The shadow pass of the last frame, or undefined when that frame had no shadow block. */
  let lastShadow: PassStats | undefined;
  const litBlock = new Float32Array(FRAME_BLOCK_FLOATS);
  /** The sampler pairs by anisotropy: 1 (an unlit frame) from init, a look's when its first frame is drawn. */
  const samplers = new Map<number, SamplerPair>();
  /** 1 x 1 white: bound for a texture role the material leaves empty. */
  let blank: GpuTexture | undefined;
  let instanceBuffer: GPUBuffer | undefined;
  let instanceCapacity = 0; // instances the GPU buffer and the CPU staging hold
  /** The largest instance buffer in bytes: the device's `maxBufferSize`. */
  let instanceLimit = 0;
  let staging = new ArrayBuffer(0);
  let targets: Targets | undefined;
  let presentDepth: PresentDepth | undefined;
  /** The canvas's format, which a multisampled colour target of `render` shares. */
  let canvasFormat: GPUTextureFormat = 'rgba8unorm';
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
  const frameData = new ArrayBuffer(FRAME_UNIFORM_BYTES);
  /** The rows' poses, under the shared rules (`createPoseTable`); a new table each life. */
  let poses = createPoseTable();
  /** The CPU side of a frame's palettes (`../skin.ts`). */
  const paletteStaging = createPaletteStaging();
  /** The palettes' storage buffer and its group-3 bind group, and the joints it holds; made by the first frame that draws a skinned row. */
  let palettes: { buffer: GPUBuffer; group: GPUBindGroup; joints: number } | undefined;
  /** Vertex buffer 2 of a skinned pipeline: one palette base per instance, and the instances it holds. */
  let bases: { buffer: GPUBuffer; instances: number } | undefined;

  const race = <T>(p: Promise<T>): Promise<T> => Promise.race([p, lostRejection]);
  const live = (): GPUDevice => {
    if (!device) throw notInitialised();
    return device;
  };
  const lostDetail = (): string => `the WebGPU device is lost: ${lostMessage}`;

  function ensureInstances(dev: GPUDevice, n: number): void {
    if (n <= instanceCapacity && instanceBuffer) return;
    const cap = instanceCapacityFor(n, instanceLimit);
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
      if (layoutIsQuantised(c.layout)) {
        const d = c.decode;
        const b = uniformBuffer(dev, 'poof decode', DECODE_UNIFORM_BYTES);
        made.push(b);
        dev.queue.writeBuffer(b, 0, Float32Array.of(...d.positionOffset, 0, ...d.positionScale, 0, ...d.uvOffset, ...d.uvScale));
        decode = { buffer: b, group: dev.createBindGroup({ label: 'poof decode', layout: layouts!.mesh, entries: [{ binding: 0, resource: { buffer: b } }] }) };
      }
      const bytes = c.vertices.byteLength + c.lods.reduce((n, l) => n + l.indices.byteLength, 0);
      return { layout: c.layout, vertex, lods, ...(decode === undefined ? {} : { decode }), bytes, jointCount: c.layout === 'skin1' ? skinJointCount(c) : 0 };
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
    return { ...poofMaterial(c), uniform: uniformBuffer(dev, 'poof material', MATERIAL_UNIFORM_BYTES), groups: new Map() };
  }

  /** A trilinear sampler pair of one anisotropy, made the first time a frame samples with it. */
  function samplersOf(dev: GPUDevice, anisotropy: number): SamplerPair {
    let pair = samplers.get(anisotropy);
    if (!pair) {
      const sampler = (mode: GPUAddressMode): GPUSampler => dev.createSampler({
        addressModeU: mode, addressModeV: mode, magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: anisotropy,
      });
      samplers.set(anisotropy, (pair = { repeat: sampler('repeat'), clamp: sampler('clamp-to-edge') }));
    }
    return pair;
  }

  /**
   * The material's bind group for the textures held now, sampled with `anisotropy`; rebuilt (with its uniform) when one
   * of them changed.
   */
  function materialGroup(dev: GPUDevice, m: GpuMaterial, anisotropy: number): GPUBindGroup {
    const held = m.textures.map((id) => (id === 0 ? undefined : textures.get(id)));
    const had = m.groups.get(anisotropy);
    if (had && held.every((t, i) => t === had.key[i])) return had.group;
    const data = new ArrayBuffer(MATERIAL_UNIFORM_BYTES);
    new Float32Array(data, 0, 4).set(m.uv);
    new Uint32Array(data, 16, 1)[0] = materialFlags(m, (id) => textures.get(id)?.srgb);
    new Float32Array(data, 20, 1)[0] = m.alphaCutoff;
    dev.queue.writeBuffer(m.uniform, 0, data);
    const pair = samplersOf(dev, anisotropy);
    const group = dev.createBindGroup({
      label: 'poof material', layout: layouts!.material,
      entries: [
        { binding: 0, resource: m.wrap === 'repeat' ? pair.repeat : pair.clamp },
        ...held.map((t, r) => ({ binding: r + 1, resource: (t ?? blank!).view })),
        { binding: 6, resource: { buffer: m.uniform } },
      ],
    });
    m.groups.set(anisotropy, { group, key: held });
    return group;
  }

  /** The shadow map of `size` texels a side: made by the first frame that needs it, and again only for another size. */
  function shadowMapOf(dev: GPUDevice, size: number): ShadowMap {
    if (shadowMap && shadowMap.size === size) return shadowMap;
    const texture = createShadowMapTexture(dev, size);
    // Work already submitted that reads the old map completes first: destroy only stops its future use.
    shadowMap?.texture.destroy();
    shadowMap = { texture, view: texture.createView(), size };
    return shadowMap;
  }

  /**
   * The lit frame group: with the shadow map when the frame drew one, else with the placeholder. Each is made once and
   * kept; the shadow map's again only when the map is made again (another size).
   */
  function litGroupOf(dev: GPUDevice, shadowed: boolean): GPUBindGroup {
    const make = (map: ShadowMap, label: string): GPUBindGroup => dev.createBindGroup({
      label, layout: layouts!.litFrame, entries: [{ binding: 0, resource: { buffer: litUniform! } }, { binding: 1, resource: map.view }],
    });
    if (!shadowed) return (litGroupPlaceholder ??= make(placeholderMap!, 'poof lit frame'));
    if (litGroupShadow === undefined || litGroupShadowView !== shadowMap!.view) {
      litGroupShadow = make(shadowMap!, 'poof lit frame with its shadow map');
      litGroupShadowView = shadowMap!.view;
    }
    return litGroupShadow;
  }

  /**
   * Writes the frame's palettes and palette bases (`packPalettes`) to their buffers, each made, or made again larger,
   * when it is too small. Answers false, writing nothing, when the frame draws no skinned row.
   */
  function uploadPalettes(dev: GPUDevice, plan: DrawPlan<GpuMesh, GpuMaterial>): boolean {
    const joints = packPalettes(world.view(), plan, (h) => poses.get(h), paletteStaging);
    if (joints === 0) return false;
    const capacity = paletteStaging.palettes.length / PALETTE_FLOATS;
    if (!palettes || palettes.joints < capacity) {
      palettes?.buffer.destroy();
      const buffer = dev.createBuffer({ label: 'poof palettes', size: capacity * PALETTE_JOINT_BYTES, usage: BUFFER_USAGE.STORAGE | BUFFER_USAGE.COPY_DST });
      palettes = { buffer, joints: capacity, group: dev.createBindGroup({ label: 'poof palettes', layout: layouts!.palette, entries: [{ binding: 0, resource: { buffer } }] }) };
    }
    const instances = paletteStaging.bases.length;
    if (!bases || bases.instances < instances) {
      bases?.buffer.destroy();
      bases = { buffer: dev.createBuffer({ label: 'poof palette bases', size: instances * PALETTE_BASE_BYTES, usage: BUFFER_USAGE.VERTEX | BUFFER_USAGE.COPY_DST }), instances };
    }
    dev.queue.writeBuffer(palettes.buffer, 0, paletteStaging.palettes.buffer as ArrayBuffer, 0, joints * PALETTE_JOINT_BYTES);
    dev.queue.writeBuffer(bases.buffer, 0, paletteStaging.bases.buffer as ArrayBuffer, 0, (plan.instances + (plan.shadow?.instances ?? 0)) * PALETTE_BASE_BYTES);
    return true;
  }

  /** Sets the palettes (group 3) and the palette bases (vertex buffer 2) on a pass about to draw its first skinned group; they stay set across its pipelines. */
  function setSkin(pass: GPURenderPassEncoder): void {
    pass.setBindGroup(3, palettes!.group);
    pass.setVertexBuffer(2, bases!.buffer);
  }

  /**
   * The shadow pass (`shadowPass.ts`), recorded into `encoder` before the colour pass: the map cleared to depth 1, then
   * every caster group of the plan into it at its LOD and part, no face culled, a masked caster cut by its base colour's
   * alpha. Its instances start at `base` in the shared instance buffer. The frame block is written by the caller.
   */
  function drawShadow(dev: GPUDevice, encoder: GPUCommandEncoder, f: FrameRequest, plan: GpuShadowPlan, base: number, anisotropy: number): void {
    const map = shadowMapOf(dev, f.shadow!.mapSize);
    const pass = encoder.beginRenderPass({
      label: 'poof shadow pass', colorAttachments: [],
      depthStencilAttachment: { view: map.view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    pass.setBindGroup(0, shadowGroup!);
    pass.setVertexBuffer(1, instanceBuffer!);
    /** Whether this pass has the palettes (group 3) and the palette bases (vertex buffer 2) set: by its first skinned group. */
    let skinned = false;
    let current: GPURenderPipeline | undefined;
    let material: GPUBindGroup | undefined;
    let decode: GPUBindGroup | undefined;
    let vertex: GPUBuffer | undefined;
    let index: GPUBuffer | undefined;
    let triangles = 0;
    for (const c of plan.groups) {
      const m = c.mesh;
      const p = pipelines!.shadow(m.layout, c.masked);
      if (p !== current) {
        pass.setPipeline(p);
        current = p;
      }
      // Group 1: a masked caster's material, or the empty group an opaque pms1 or skin1 caster's pipeline has there.
      const group = c.masked && c.material ? materialGroup(dev, c.material, anisotropy) : m.layout !== 'terrain' ? emptyGroup! : undefined;
      if (group && group !== material) {
        pass.setBindGroup(1, group);
        material = group;
      }
      if (m.decode && m.decode.group !== decode) {
        pass.setBindGroup(2, m.decode.group);
        decode = m.decode.group;
      }
      if (m.jointCount > 0 && !skinned) {
        skinned = true;
        setSkin(pass);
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
      if (count > 0) pass.drawIndexed(count, c.rows.length, from, 0, base + c.first);
      triangles += (count / 3) * c.rows.length;
    }
    pass.end();
    lastShadow = { drawCalls: plan.groups.length, triangles, instances: plan.instances };
  }

  /** What the frame draws, decided before anything of it is touched. */
  const planOf = (f: FrameRequest): DrawPlan<GpuMesh, GpuMaterial> =>
    planDraw(world.view(), f, (id) => meshEntry(meshes.get(id)), (id) => materialEntry(materials.get(id), textures));
  /** Why the plan's instances do not fit the largest buffer the device makes, or undefined. */
  const tooMany = (plan: DrawPlan<GpuMesh, GpuMaterial>): string | undefined => instanceRefusal(plan.instances + (plan.shadow?.instances ?? 0), instanceLimit);

  /**
   * Uploads the frame's instances and uniforms, records the shadow pass when the frame has a shadow block, then begins the
   * colour pass (`begin`), records its draws for `drawPass` and ends it.
   */
  function draw(dev: GPUDevice, encoder: GPUCommandEncoder, begin: () => GPURenderPassEncoder, f: FrameRequest, plan: DrawPlan<GpuMesh, GpuMaterial>, drawPass: DrawPass): void {
    const v = world.view();
    const shading = shadingOf(f);
    const lit = f.lighting !== undefined;
    const casters = plan.shadow?.instances ?? 0;
    ensureInstances(dev, plan.instances + casters);
    let bytes = packInstances(v, plan, staging);
    if (plan.shadow) bytes += packShadowInstances(v, plan.shadow, staging, plan.instances);
    if (bytes > 0) dev.queue.writeBuffer(instanceBuffer!, 0, staging, 0, bytes);
    uploadPalettes(dev, plan);
    // An unlit frame samples as version 2 did; a lit one with the look's anisotropy, as far as the device applies it.
    const anisotropy = lit ? lookAnisotropy(LOOKS[f.lighting!.look], MAX_ANISOTROPY) : 1;
    if (lit) {
      // The frame block: the matrices, the camera, the lighting block and the shadow block as the frame gives them.
      packFrameBlock(f, litBlock);
      dev.queue.writeBuffer(litUniform!, 0, litBlock);
    }
    lastShadow = undefined;
    if (plan.shadow) drawShadow(dev, encoder, f, plan.shadow, plan.instances, anisotropy);
    const pass = begin();
    if (shading === 'unlit') {
      // The unlit frame uniform: the matrices and the stored-role output (-1 for none), the one debug output it holds.
      const fd = new Float32Array(frameData);
      fd.set(f.projection, 0);
      fd.set(f.view, 16);
      new Int32Array(frameData, 128, 1)[0] = f.debugOutput?.kind === 'role' ? TEXTURE_ROLES.indexOf(f.debugOutput.role) : -1;
      dev.queue.writeBuffer(frameUniform!, 0, frameData);
      pass.setBindGroup(0, frameGroup!);
    } else {
      // The lit frame block, with the map the frame drew (the placeholder, which nothing reads, for a frame without one).
      pass.setBindGroup(0, litGroupOf(dev, f.shadow !== undefined));
    }
    if (!skyClear && drawsSky(f)) {
      // The sky first: one triangle over the viewport that writes no depth, so every group draws over it.
      pass.setPipeline(pipelines!.sky(f.lighting!.look, drawPass));
      pass.draw(3);
    }

    pass.setVertexBuffer(1, instanceBuffer!);
    // What this pass has set: a pass keeps its vertex buffers, index buffer and bind groups across pipelines, so each
    // is set again only when the group needs another one.
    let current: GPURenderPipeline | undefined;
    let material: GPUBindGroup | undefined;
    let decode: GPUBindGroup | undefined;
    let vertex: GPUBuffer | undefined;
    let index: GPUBuffer | undefined;
    /** Whether this pass has the palettes (group 3) and the palette bases (vertex buffer 2) set: by its first skinned group. */
    let skinned = false;
    let triangles = 0;
    for (const c of plan.groups) {
      const m = c.mesh;
      const p = pipelines!.get({ layout: m.layout, coverage: c.material.masked ? 'masked' : 'opaque', shading, pass: drawPass, ...(c.material.water && shading !== 'unlit' ? { water: true as const } : {}) });
      if (p !== current) {
        pass.setPipeline(p);
        current = p;
      }
      const group = materialGroup(dev, c.material, anisotropy);
      if (group !== material) {
        pass.setBindGroup(1, group);
        material = group;
      }
      if (m.decode && m.decode.group !== decode) {
        pass.setBindGroup(2, m.decode.group);
        decode = m.decode.group;
      }
      if (m.jointCount > 0 && !skinned) {
        skinned = true;
        setSkin(pass);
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

  /**
   * Destroys what frames allocate for themselves (the instance buffer, the palettes, the shadow map, the depth and
   * capture targets) and forgets it. Also run after a frame that failed: an allocation the device refused leaves an
   * object that says it has the new size and is invalid, and every later frame of that size would draw with it and fail
   * again. Work already submitted that reads one completes first.
   */
  function dropFrameObjects(): void {
    if (targets) destroyTargets(targets);
    presentDepth?.texture.destroy();
    presentDepth?.colour?.texture.destroy();
    instanceBuffer?.destroy();
    palettes?.buffer.destroy();
    bases?.buffer.destroy();
    shadowMap?.texture.destroy();
    targets = undefined;
    presentDepth = undefined;
    instanceBuffer = undefined;
    instanceCapacity = 0;
    staging = new ArrayBuffer(0);
    palettes = undefined;
    bases = undefined;
    paletteStaging.palettes = new Float32Array(0);
    paletteStaging.bases = new Uint32Array(0);
    shadowMap = undefined;
    litGroupShadow = undefined;
    litGroupShadowView = undefined;
  }

  /** Destroys every GPU object this backend created (the device last) and forgets its resources. */
  function releaseAll(): void {
    dropFrameObjects();
    for (const m of meshes.values()) deleteMesh(m);
    for (const t of textures.values()) t.texture.destroy();
    for (const m of materials.values()) m.uniform.destroy();
    frameUniform?.destroy();
    litUniform?.destroy();
    placeholderMap?.texture.destroy();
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
    frameUniform = undefined;
    frameGroup = undefined;
    litUniform = undefined;
    litGroupPlaceholder = undefined;
    shadowGroup = undefined;
    emptyGroup = undefined;
    placeholderMap = undefined;
    blank = undefined;
    samplers.clear();
    layouts = undefined;
    pipelines = undefined;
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
    const checked = ledger.check(b, { mesh: meshes.keys(), material: materials.keys(), texture: textures.keys() }, { maxTextureSize, textureTargets, skinning: true });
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
      drew = false;
      const unavailable = (detail: string): InitResult => ({ ok: false, reason: 'api-unavailable', detail });
      const failed = (detail: string): InitResult => ({ ok: false, reason: 'init-failed', detail });
      const life = destroys;
      const over = (): boolean => destroys !== life;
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
      if (over()) return failed(DESTROYED_IN_INIT);
      if (!adapter) return unavailable('navigator.gpu.requestAdapter returned no adapter');
      let dev: GPUDevice;
      try {
        dev = await adapter.requestDevice({ label: 'poof', requiredFeatures: gpuFeaturesToRequest(adapter.features ?? new Set()) });
      } catch (e) {
        return failed(`requestDevice failed: ${message(e)}`);
      }
      if (over()) {
        dev.destroy();
        return failed(DESTROYED_IN_INIT);
      }
      device = dev;
      lostMessage = undefined;
      lastRenderError = undefined;
      // The present pipelines are built for the format the canvas will be configured with.
      const presentFormat = presentFormatOf(gpu);
      canvasFormat = presentFormat;
      lostRejection = dev.lost.then((info) => {
        lostMessage ??= info.message !== '' ? info.message : `reason '${info.reason}'`;
        throw new Error(lostDetail());
      });
      lostRejection.catch(() => {}); // observed by `race`; this only keeps an unraced loss from being unhandled

      dev.pushErrorScope('validation');
      let popped = false;
      try {
        maxTextureSize = dev.limits.maxTextureDimension2D;
        instanceLimit = dev.limits.maxBufferSize;
        textureTargets = gpuTextureTargets(dev.features ?? new Set());
        applying = false;
        ledger = createResourceLedger();
        poses = createPoseTable();
        const l = (layouts = createLayouts(dev, { vertex: SHADER_STAGE.VERTEX, fragment: SHADER_STAGE.FRAGMENT }));
        frameUniform = uniformBuffer(dev, 'poof frame', FRAME_UNIFORM_BYTES);
        frameGroup = dev.createBindGroup({ label: 'poof frame', layout: l.frame, entries: [{ binding: 0, resource: { buffer: frameUniform } }] });
        litUniform = uniformBuffer(dev, 'poof lit frame', FRAME_BLOCK_BYTES);
        shadowGroup = dev.createBindGroup({ label: 'poof shadow frame', layout: l.frame, entries: [{ binding: 0, resource: { buffer: litUniform } }] });
        emptyGroup = dev.createBindGroup({ label: 'poof empty', layout: l.empty, entries: [] });
        const placeholder = dev.createTexture({ label: 'poof no shadow map', size: [1, 1], format: SHADOW_FORMAT, mipLevelCount: 1, usage: TEXTURE_USAGE.TEXTURE_BINDING });
        placeholderMap = { texture: placeholder, view: placeholder.createView(), size: 1 };
        samplersOf(dev, 1);
        const white = dev.createTexture({ label: 'poof blank', size: [1, 1], format: 'rgba8unorm', mipLevelCount: 1, usage: TEXTURE_USAGE.TEXTURE_BINDING | TEXTURE_USAGE.COPY_DST });
        blank = { texture: white, view: white.createView(), srgb: false, bytes: 0 };
        dev.queue.writeTexture({ texture: white }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4, rowsPerImage: 1 }, [1, 1]);
        // A life starts here: what an earlier, failed init built does not count.
        pipelines = createGpuPipelines(dev, l, presentFormat, race, presentSamples, doubleSidedSkin);
        await pipelines.warm();
        if (over()) throw new Error(DESTROYED_IN_INIT);
        ensureInstances(dev, 0);
        popped = true;
        const error = await race(popScopes(dev, 1));
        if (over()) throw new Error(DESTROYED_IN_INIT);
        if (error !== undefined) throw new Error(`validation: ${error}`);
        if (lostMessage !== undefined) throw new Error(lostDetail());
      } catch (e) {
        if (!popped) void popScopes(dev, 1);
        if (over()) return failed(DESTROYED_IN_INIT); // `destroy` released what this init had made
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
      // maxAnisotropy is stated, not measured: WebGPU has no query for it. The number is the Direct3D requirement every
      // adapter Chrome uses on this machine meets (feature level 10 and up filter 16 samples), and a sampler asking for
      // more is clamped by the implementation, never refused. It changes nothing drawn today: both looks ask for 4.
      const info: ExecutorInfo = {
        executor: 'poof', api: 'webgpu', adapter: named !== '' ? named : 'webgpu', features: [...FEATURES], textureTargets: [...textureTargets], maxTextureSize,
        maxAnisotropy: MAX_ANISOTROPY, presentSamples,
        // It skins (gpu/skin.ts): skin1 meshes and applyPoses, every pass drawing the posed rows.
        capabilities: { skinning: true },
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
      const r = world.apply(b);
      // A destroyed row's pose goes with it, so a handle created again starts in its bind pose.
      if (r.ok) poses.forget(b.destroy.handles);
      return r;
    },

    applyPoses(b: PoseBatch): PoseResult {
      live();
      // Poses are data, like the world: they are taken on a lost device too.
      return applyPosesTo(poses, b, world.view(), (id) => {
        const m = meshes.get(id);
        return m && m.jointCount > 0 ? m.jointCount : undefined;
      });
    },

    render(f: FrameRequest) {
      const dev = live();
      const issued = ++renders;
      if (lostMessage !== undefined) return notDrawn(f.frame, lostDetail());
      if (!canvasContext || !canvas) return notDrawn(f.frame, noSurface ?? 'no presentation surface');
      const bad = frameViolation(f, { maxTextureSize });
      if (bad !== undefined) return notDrawn(f.frame, bad);
      const plan = planOf(f);
      const over = tooMany(plan);
      if (over !== undefined) return notDrawn(f.frame, over);
      const { width: w, height: h } = f.viewport;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvasContext;
      let error: Promise<string | undefined>;
      try {
        ({ error } = scoped(dev, ['out-of-memory', 'validation'], () => {
          const out = ctx.getCurrentTexture();
          if (!presentDepth || presentDepth.width !== w || presentDepth.height !== h) {
            presentDepth?.texture.destroy();
            presentDepth?.colour?.texture.destroy();
            presentDepth = undefined;
            const texture = createPresentDepth(dev, w, h, presentSamples);
            const colour = presentSamples === 1 ? undefined : dev.createTexture({
              label: 'poof present colour (multisampled)', size: [w, h], format: canvasFormat, sampleCount: presentSamples, mipLevelCount: 1,
              usage: TEXTURE_USAGE.RENDER_ATTACHMENT,
            });
            presentDepth = { texture, view: texture.createView(), width: w, height: h, ...(colour ? { colour: { texture: colour, view: colour.createView() } } : {}) };
          }
          const encoder = dev.createCommandEncoder({ label: 'poof render' });
          const depth = presentDepth.view;
          const ms = presentDepth.colour;
          const attachment: GPURenderPassColorAttachment = ms
            ? { view: ms.view, resolveTarget: out.createView(), clearValue: background(f), loadOp: 'clear', storeOp: 'discard' }
            : { view: out.createView(), clearValue: background(f), loadOp: 'clear', storeOp: 'store' };
          draw(dev, encoder, () => encoder.beginRenderPass({
            label: 'poof present pass',
            colorAttachments: [attachment],
            depthStencilAttachment: { view: depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
          }), f, plan, 'present');
          dev.queue.submit([encoder.finish()]);
        }));
      } catch (e) {
        dropFrameObjects(); // the next frame makes its own
        return notDrawn(f.frame, `render threw: ${message(e)}`);
      }
      // A GPU error surfaces after this call returns: it is remembered for stats().lastRenderError under the number of
      // the frame that was submitted, and only while no newer render has been issued (a newer one, clean or refused,
      // has said what the last render did).
      const submitted = f.frame;
      void error.then((e) => {
        if (e === undefined || lostMessage !== undefined || device !== dev) return;
        dropFrameObjects(); // the next frame makes its own
        if (renders === issued) lastRenderError = { frame: submitted, message: `render: ${e}` };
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
      const plan = planOf(f);
      const over = tooMany(plan);
      if (over !== undefined) throw new Error(`capture failed: ${over}`);
      const { width: w, height: h } = f.viewport;
      const { value, error } = scoped(dev, ['out-of-memory', 'validation'], () => {
        if (!targets || targets.width !== w || targets.height !== h) {
          if (targets) destroyTargets(targets);
          targets = undefined;
          targets = createTargets(dev, w, h);
        }
        const t = targets;
        const encoder = dev.createCommandEncoder({ label: 'poof capture' });
        draw(dev, encoder, () => encoder.beginRenderPass({
          label: 'poof capture pass',
          colorAttachments: [
            { view: t.colorView, clearValue: background(f), loadOp: 'clear', storeOp: 'store' },
            { view: t.idsView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
          ],
          depthStencilAttachment: { view: t.depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        }), f, plan, 'capture');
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
        if (lostMessage === undefined && device === dev) dropFrameObjects(); // the next frame makes its own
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
        // A capture writes colour and entity ids in one pass, so there is no id pass to report; the shadow pass only for a
        // frame with a shadow block. The sky's triangle is part of the colour pass and is not one of the plan's draw
        // groups, so it is not counted.
        passes: drew ? { colour: { drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances }, ...(lastShadow ? { shadow: { ...lastShadow } } : {}) } : {},
        pipelines: pipelines?.built() ?? 0,
        resourceBytes: {
          meshGpu,
          meshCpu: 0, // mesh data is uploaded and not kept
          textureGpu,
          textureCpu: 0, // texture levels are uploaded and not kept
          // Per-frame row data: the instances, and once a frame has drawn a skinned row its palettes and palette bases.
          instanceGpu: instanceCapacity * INSTANCE_BYTES + (palettes ? palettes.joints * PALETTE_JOINT_BYTES : 0) + (bases ? bases.instances * PALETTE_BASE_BYTES : 0),
          instanceCpu: staging.byteLength + paletteStaging.palettes.byteLength + paletteStaging.bases.byteLength,
          worldCpu: world.byteLength(),
          // The depth buffer, and with multisampling every sample of it and of the colour it resolves from (4 bytes each).
          presentTargetsGpu: presentDepth ? presentDepth.width * presentDepth.height * PRESENT_DEPTH_BYTES_PER_PIXEL * presentSamples * (presentDepth.colour ? 2 : 1) : 0,
          captureTargetsGpu: targets ? targets.width * targets.height * TARGET_BYTES_PER_PIXEL : 0,
          shadowMapGpu: shadowMap ? shadowMap.size * shadowMap.size * SHADOW_TEXEL_BYTES : 0,
        },
        appliedRevision: world.revision(), appliedResourceSeq: ledger.seq(), appliedPoseSeq: poses.seq(),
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
      destroys++;
      releaseAll();
      last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
      lastShadow = undefined;
      drew = false;
    },
  };
}
