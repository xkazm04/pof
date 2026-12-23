/**
 * Poof's WebGL2 backend. Textured triangles, opaque or masked, instanced by (mesh, LOD, part, material) as `planDraw`
 * groups them: per-instance model matrix, base colour, entity id, row tint and light sample are instance attributes
 * (`drawGroups.ts`), so each group is one draw call.
 *
 * Boundary version 3, lit. A frame without a lighting block is drawn unlit, as version 2 drew it, times the row's
 * tint. A frame with one is shaded in the look it names (`litShaders.ts`, a line-by-line port of
 * `@pof-std/engine-materials`): the material and light terms of both looks on both mesh layouts, sun visibility (the
 * bake, the light texture's channels or the row's sun sample, and with a shadow block the shadow map near the camera,
 * received as `shadowReceive` states and faded to the bake), fog, exposure and the display curve, the sky where nothing
 * is drawn, masked coverage in colour, id, depth and the shadow pass, and every debug output. A frame with a shadow
 * block draws the shadow map first (`shadowPass.ts`). A row whose material is of kind `water` takes the water path in a
 * lit frame (`waterFragmentGlsl`: two scrolling samples of its wave normal texture at material time, the whiteout blend
 * turned by the row's tangent frame, the depth from the vertex colour's alpha, `waterColor`). No look parameter is a default here:
 * the light is the frame's lighting block (`frameBlock.ts`), and a look's own numbers are constants of the shaders
 * compiled for it (`lookConstants.ts`).
 *
 * Resources. A mesh keeps its vertex bytes as they arrive in one buffer and each LOD's indices, at the width they
 * arrive with, in a buffer of its own, with one vertex array per LOD; its parts tables stay on the CPU to choose each
 * draw's index range. A texture gets immutable storage of exactly its level count (`texStorage2D`, `TEXTURE_MAX_LEVEL`
 * the last level), every level uploaded with its own size, in the sRGB internal format when `srgb` (`textures.ts`).
 * `meshGpu` is the vertex bytes plus every LOD's index bytes, `textureGpu` the sum of the level bytes, as they arrived.
 * Two sampler objects per anisotropy in use (repeat and clamp, trilinear) are bound by the material's wrap: an unlit
 * frame samples without anisotropy, a lit one with `min(look.anisotropy, info.maxAnisotropy)`, the device's limit being
 * that of `EXT_texture_filter_anisotropic`, or 1 without the extension. All five role textures are bound (a 1 x 1 white
 * texture where a role is empty). Within one pass a texture, a sampler or a vertex
 * array is bound only when it differs from what the unit or the context has, and a LOD's instance attributes are
 * pointed again only when its group starts at another instance than the last time that vertex array was drawn (WebGL2
 * has no base instance, so the offset lives in the attribute pointers, which the vertex array remembers across frames).
 *
 * Counted in no byte entry: the sampler objects, the 1 x 1 blank texture (4 bytes), the 432-byte frame block of a lit
 * frame and the linked programs. The shadow map is `shadowMapGpu`. None
 * of them is a mesh or texture applied through applyResources (no `ResourceBytes` entry has their scope), and the
 * runtime's ledger reconciles against `meshGpu` and `textureGpu` only, so leaving them out cannot unbalance it.
 * Material and decode values are program uniforms set per draw, not buffers, so they hold no bytes of their own.
 *
 * Drawing. One program per variant (mesh layout, coverage, shading, pass: `programs.ts`): the four unlit, opaque ones
 * are linked at init, every other one, each look's sky and each shadow program (layout, coverage), the first time a
 * frame draws with it, and all are counted in `stats().pipelines`. A lit frame without a debug output draws its sky first, one triangle over the viewport with
 * the depth test off, then the groups over it. `render` draws colour only
 * into the canvas's default framebuffer (the context has a depth buffer, and multisamples only when `ExecutorInit.presentSamples`
 * is 4: the context's `antialias`, resolved by the browser), at `f.viewport` size:
 * the canvas backing store is resized first when it differs. `capture` draws into an offscreen framebuffer, created on
 * the first capture: colour 0 RGBA8 (the picture), colour 1 RG32UI (entity id, and the window depth's float bits),
 * plus a DEPTH_COMPONENT24 texture for the depth test. WebGL2 cannot read a depth attachment back, so depth travels
 * through colour 1. RGBA8 and RG32UI are colour-renderable in core WebGL2, and RGBA_INTEGER / UNSIGNED_INT is the
 * read format every implementation accepts for an unsigned-integer buffer, so no extension is needed (SwiftShader
 * included). Back faces are culled (counter-clockwise is the front).
 *
 * Errors (ruling R41, the same in the PlayCanvas executor's WebGL2 path). `getError` is a blocking round trip to the GPU
 * process, so it is called exactly once per operation, where the operation's own calls end: once per resource batch
 * after all its uploads, once per `render` after the draw, once per `capture` after the draw and the readback. Nothing
 * is drained beforehand: every operation ends with its check, so the flag is clean when the next one starts. When the
 * check does find an error, the remaining flags are read too (WebGL keeps one per error kind), so the next operation
 * is judged alone. A frame that fails also gives back what frames allocate for themselves (`dropFrameObjects`), so one
 * that ran out of memory does not leave the frames after it drawing with an empty buffer. A null GL object or a GL error while building a resource batch fails the batch, and nothing changes.
 *
 * Skinning (`info.capabilities.skinning`; Skinning in the executor contract). It takes `skin1` meshes (a vertex array of
 * `pms1`'s attributes at a 32-byte stride, plus the joints as integers and the weights normalised) and `applyPoses` under the
 * shared pose table, which works on a lost context and forgets a destroyed row's pose. A frame that draws a skinned row,
 * in the colour pass or the shadow pass, packs one palette run per such row (`../skin.ts`: its pose when it fits its
 * mesh, else the identity palette) into the `RGBA32F` palette texture at unit `PALETTE_UNIT` and each skinned instance's
 * palette base into a buffer of its own, read as an instance attribute (`skin.ts`); every pass then draws that row through
 * a `skin1` program, `pms1`'s with the decoded position, the normal and the tangent skinned in the vertex stage, so colour,
 * entity id, depth and the shadow map all see the pose. A frame without a skinned row touches neither the palette texture
 * nor the bases buffer, and its programs, vertex arrays and draws are those it had before skinning. The texture and the
 * bases buffer are counted in `instanceGpu` (per-frame row data, as the instances are), their staging in `instanceCpu`.
 * Nothing here culls, and the casters are the frame's list, so no bounds radius is read.
 *
 * A lost context is remembered: the backend stays lost until `destroy`, even if the browser restores the context. An
 * init that fails part-way deletes every GL object it created and releases the context; so does `destroy`, so a page
 * can create many executors in a row (a browser keeps only a few live WebGL contexts).
 */
import type {
  Capture, DrawPlan, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, MeshCommand, MeshDecode, MeshLayout, PassStats,
  PoseBatch, PoseResult, RenderWorld, ResourceBatch, ResourceResult, TextureCommand, TextureTarget,
} from '@pof-std/engine-render3d';
import { LOOKS } from '@pof-std/engine-materials';
import {
  BUSY_DETAIL, LAYOUT_STRIDE, PMS1_LAYOUT_OFFSETS, SKIN1_LAYOUT_OFFSETS, TEXTURE_ROLES, createPoseTable, createResourceLedger, frameViolation, layoutIsQuantised,
  notInitialised, planDraw, skinJointCount, stageResources,
} from '@pof-std/engine-render3d';
import {
  INSTANCE_BYTES, INSTANCE_OFFSETS, drawRange, instanceCapacityFor, materialEntry, materialFlags, meshEntry, packInstances, packShadowInstances, poofMaterial,
  type PoofMaterial,
} from '../drawGroups.ts';
import { FRAME_BLOCK_BYTES, FRAME_BLOCK_FLOATS, packFrameBlock } from '../lit/frameBlock.ts';
import { lookAnisotropy } from '../lit/lookConstants.ts';
import { drawsSky, shadingOf, type DrawPass } from '../lit/variants.ts';
import { applyPosesTo, createPaletteStaging, packPalettes } from '../skin.ts';
import { GL_TEXTURE_FORMATS, glTextureTargets, levelSize } from '../textures.ts';
import { FRAME_BLOCK_BINDING, LIT_LOC } from './litShaders.ts';
import { createGlPrograms, type GlProgram, type GlPrograms } from './programs.ts';
import { LOC } from './shaders.ts';
import { SHADOW_TEXEL_BYTES, SHADOW_UNIT, createShadowMap, deleteShadowMap, type GlShadowMap } from './shadowPass.ts';
import { PALETTE_TEXEL_BYTES, PALETTE_UNIT, PALETTE_WIDTH, SKIN_LOC, createPaletteTexture, uploadPalettes, type GlPalette } from './skin.ts';

const FEATURES = ['opaque-triangles', 'masked-coverage', 'unlit-textured', 'lit-looks', 'instanced', 'back-face-cull', 'no-transparency'];
/** `EXT_texture_filter_anisotropic`: the sampler parameter and the device's limit. */
const ANISOTROPY_EXTENSION = 'EXT_texture_filter_anisotropic';
const TEXTURE_MAX_ANISOTROPY = 0x84fe;
const MAX_TEXTURE_MAX_ANISOTROPY = 0x84ff;
/** Bytes per pixel of the three capture attachments: RGBA8 + RG32UI + DEPTH_COMPONENT24 (stored as 4). */
const CAPTURE_BYTES_PER_PIXEL = 4 + 8 + 4;
/**
 * Bytes per pixel of the canvas's own depth buffer: an estimate. The context asks for a depth buffer without stencil,
 * and WebGL2 does not say how the browser stores it; 24-bit depth is assumed to take 4 bytes.
 */
const PRESENT_DEPTH_BYTES_PER_PIXEL = 4;
/** float bits of 1.0: the cleared depth. */
const DEPTH_ONE_BITS = 0x3f800000;
const LOST = 'the WebGL2 context is lost';
const LAYOUTS: readonly MeshLayout[] = ['pms1', 'terrain'];

/**
 * One LOD on the GPU: its index buffer, the vertex array that binds it, the index type and its parts (first, count
 * pairs). `pointed` is what the vertex array's instance attributes point at now: the instance buffer and the first
 * instance (and on a skin1 mesh the palette bases buffer), or nothing yet.
 */
interface GlLod {
  vao: WebGLVertexArrayObject; ibo: WebGLBuffer; type: number; indexBytes: number; parts: Uint32Array;
  pointed?: { buffer: WebGLBuffer; first: number; bases?: WebGLBuffer };
}
/** `jointCount`: the joint count a pose for it carries (`skinJointCount`), 0 for a mesh that is not skin1. */
interface GlMesh { layout: MeshLayout; vbo: WebGLBuffer; lods: GlLod[]; decode: MeshDecode; bytes: number; jointCount: number }
interface GlTexture { texture: WebGLTexture; srgb: boolean; bytes: number }
interface Target { fbo: WebGLFramebuffer; color: WebGLTexture; idDepth: WebGLTexture; depth: WebGLTexture; width: number; height: number }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number }
/** The repeat and the clamp sampler of one anisotropy. */
interface SamplerPair { repeat: WebGLSampler; clamp: WebGLSampler }
/** The shadow plan as this backend draws it. */
type GlShadowPlan = NonNullable<DrawPlan<GlMesh, PoofMaterial>['shadow']>;

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** `presentSamples`: 1, or 4 to ask the context to multisample `render` (`ExecutorInit.presentSamples`); captures draw single-sampled into their own framebuffer. */
export function createGlExecutor(world: RenderWorld, presentSamples: 1 | 4 = 1, skyClear?: [number, number, number, number], doubleSidedSkin = false): Executor {
  const black: [number, number, number, number] = [0, 0, 0, 1];
  const background = (f: FrameRequest) => skyClear && drawsSky(f) ? skyClear : black;
  /** The samples the context granted to the default framebuffer: what `render` draws with. */
  let grantedSamples = 1;
  let gl: WebGL2RenderingContext | undefined;
  let canvas: HTMLCanvasElement | OffscreenCanvas | undefined;
  /** Every program this backend linked (`programs.ts`), so a part-way init and `destroy` delete them all. */
  let programs: GlPrograms | undefined;
  /** Every sampler, each kept as soon as it exists, so a failure creating one still deletes those before it. */
  let samplerObjects: WebGLSampler[] = [];
  /** The sampler pairs by anisotropy: 1 (an unlit frame) from init, a look's when its first frame is drawn. */
  const samplers = new Map<number, SamplerPair>();
  /** The most anisotropy the device applies: the extension's limit, or 1 without it. */
  let maxAnisotropy = 1;
  /** The frame block of a lit frame: its uniform buffer and the floats written to it. */
  let frameBuffer: WebGLBuffer | undefined;
  const frameBlock = new Float32Array(FRAME_BLOCK_FLOATS);
  /** A vertex array with no attribute: the sky's triangle comes from the vertex index alone. */
  let skyArray: WebGLVertexArrayObject | undefined;
  /** Counts draws (`render` and `capture`), so a program's per-frame uniforms are set once in each. */
  let draws = 0;
  /** 1 x 1 white RGBA8: bound for a texture role the material leaves empty. */
  let blank: WebGLTexture | undefined;
  let instanceBuffer: WebGLBuffer | undefined;
  let instanceCapacity = 0; // instances the GPU buffer and the CPU staging hold
  /** The instances and bytes the frame being drawn made the instance buffer for, or undefined when it had room. */
  let grown: { instances: number; bytes: number } | undefined;
  let staging = new ArrayBuffer(0);
  let target: Target | undefined;
  let lost: string | undefined;
  let lastRenderError: { frame: number; message: string } | undefined;
  let maxTextureSize = 0;
  let textureTargets: TextureTarget[] = ['rgba8'];
  let applying = false;
  const meshes = new Map<number, GlMesh>();
  const materials = new Map<number, PoofMaterial>();
  const textures = new Map<number, GlTexture>();
  let ledger = createResourceLedger();
  let last: Pass = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
  /** The shadow pass of the last frame, or undefined when that frame had no shadow block. */
  let lastShadow: PassStats | undefined;
  /** The shadow map, made by the first frame with a shadow block (`shadowPass.ts`). */
  let shadowMap: GlShadowMap | undefined;
  /** false until the first frame of this life was drawn: `stats().passes` is empty until then. */
  let drew = false;
  /** What each texture unit has during one pass (reset when a pass starts: uploads and captures rebind in between). */
  const unitTexture: (WebGLTexture | undefined)[] = TEXTURE_ROLES.map(() => undefined);
  const unitSampler: (WebGLSampler | undefined)[] = TEXTURE_ROLES.map(() => undefined);
  /** The rows' poses, under the shared rules (`createPoseTable`); a new table each life. */
  let poses = createPoseTable();
  /** The CPU side of a frame's palettes (`../skin.ts`). */
  const paletteStaging = createPaletteStaging();
  /** The palette texture (`skin.ts`), made by the first frame that draws a skinned row. */
  let palette: GlPalette | undefined;
  /** The palette bases, one u32 per instance, and the instances the buffer holds. */
  let bases: { buffer: WebGLBuffer; instances: number } | undefined;

  const live = (): WebGL2RenderingContext => {
    if (!gl) throw notInitialised();
    return gl;
  };

  /** The loss, remembered from the first time it is seen. */
  function lostNow(g: WebGL2RenderingContext): string | undefined {
    if (lost === undefined && g.isContextLost()) lost = LOST;
    return lost;
  }

  /** A trilinear sampler of one wrap; `anisotropy` above 1 is set through the extension, which `maxAnisotropy` says is there. */
  function sampler(g: WebGL2RenderingContext, wrap: number, anisotropy: number): WebGLSampler {
    const s = g.createSampler();
    if (!s) throw new Error('createSampler returned null');
    samplerObjects.push(s);
    g.samplerParameteri(s, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.samplerParameteri(s, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.samplerParameteri(s, g.TEXTURE_WRAP_S, wrap);
    g.samplerParameteri(s, g.TEXTURE_WRAP_T, wrap);
    if (anisotropy > 1) g.samplerParameterf(s, TEXTURE_MAX_ANISOTROPY, anisotropy);
    return s;
  }

  /** The repeat and clamp samplers of `anisotropy`, made the first time a frame samples with it. */
  function samplersOf(g: WebGL2RenderingContext, anisotropy: number): SamplerPair {
    let pair = samplers.get(anisotropy);
    if (!pair) samplers.set(anisotropy, (pair = { repeat: sampler(g, g.REPEAT, anisotropy), clamp: sampler(g, g.CLAMP_TO_EDGE, anisotropy) }));
    return pair;
  }

  function texture(g: WebGL2RenderingContext, internal: number, w: number, h: number): WebGLTexture {
    const t = g.createTexture();
    if (!t) throw new Error('createTexture returned null');
    g.bindTexture(g.TEXTURE_2D, t);
    g.texStorage2D(g.TEXTURE_2D, 1, internal, w, h);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
    return t;
  }

  function deleteTarget(g: WebGL2RenderingContext, t: Target): void {
    g.deleteFramebuffer(t.fbo);
    g.deleteTexture(t.color);
    g.deleteTexture(t.idDepth);
    g.deleteTexture(t.depth);
  }

  /** The capture framebuffer at `w` x `h`, built on first use and rebuilt when the size changes. */
  function captureTarget(g: WebGL2RenderingContext, w: number, h: number): Target {
    if (target && target.width === w && target.height === h) return target;
    const fbo = g.createFramebuffer();
    if (!fbo) throw new Error('createFramebuffer returned null');
    const made: WebGLTexture[] = [];
    const make = (internal: number): WebGLTexture => {
      const x = texture(g, internal, w, h);
      made.push(x);
      return x;
    };
    let t: Target;
    try {
      t = { fbo, width: w, height: h, color: make(g.RGBA8), idDepth: make(g.RG32UI), depth: make(g.DEPTH_COMPONENT24) };
    } catch (e) {
      g.deleteFramebuffer(fbo);
      for (const x of made) g.deleteTexture(x);
      throw e;
    }
    g.bindTexture(g.TEXTURE_2D, null);
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t.color, 0);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT1, g.TEXTURE_2D, t.idDepth, 0);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, t.depth, 0);
    g.drawBuffers([g.COLOR_ATTACHMENT0, g.COLOR_ATTACHMENT1]);
    const status = g.checkFramebufferStatus(g.FRAMEBUFFER);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    if (status !== g.FRAMEBUFFER_COMPLETE) {
      deleteTarget(g, t);
      throw new Error(`capture framebuffer RGBA8 + RG32UI + DEPTH_COMPONENT24 is incomplete at ${w}x${h}: 0x${status.toString(16)}`);
    }
    if (target) deleteTarget(g, target);
    target = t;
    return t;
  }

  function ensureInstances(g: WebGL2RenderingContext, n: number): void {
    grown = undefined;
    if (n <= instanceCapacity && instanceBuffer) return;
    const cap = instanceCapacityFor(n);
    grown = { instances: n, bytes: cap * INSTANCE_BYTES };
    if (!instanceBuffer) {
      const b = g.createBuffer();
      if (!b) throw new Error('createBuffer returned null');
      instanceBuffer = b;
    }
    g.bindBuffer(g.ARRAY_BUFFER, instanceBuffer);
    g.bufferData(g.ARRAY_BUFFER, cap * INSTANCE_BYTES, g.DYNAMIC_DRAW);
    staging = new ArrayBuffer(cap * INSTANCE_BYTES);
    instanceCapacity = cap;
  }

  function deleteMesh(g: WebGL2RenderingContext, m: GlMesh): void {
    for (const l of m.lods) {
      g.deleteVertexArray(l.vao);
      g.deleteBuffer(l.ibo);
    }
    g.deleteBuffer(m.vbo);
  }

  /**
   * The one error check of an operation (R41): the GL error its calls left, or undefined. On an error the remaining
   * flags are read as well (bounded), so the next operation's check speaks for that operation alone.
   */
  function glError(g: WebGL2RenderingContext): string | undefined {
    const error = g.getError();
    if (error === g.NO_ERROR) return undefined;
    for (let i = 0; i < 16 && g.getError() !== g.NO_ERROR; i++);
    return `GL error 0x${error.toString(16)}`;
  }

  /**
   * What a frame says of its GL error: WebGL2 names no buffer limit, so a frame with more instances than the context can
   * hold is known by its out-of-memory error alone, and is refused with the count and the bytes it asked for.
   */
  function frameError(g: WebGL2RenderingContext, error: string, where: string): string {
    const asked = grown && error === `GL error 0x${g.OUT_OF_MEMORY.toString(16)}` ? `: the frame's ${grown.instances} instances asked for a buffer of ${grown.bytes} bytes` : '';
    return `${error} ${where}${asked}`;
  }

  /** The vertex layout's attributes on the bound vertex array, reading the bound ARRAY_BUFFER. */
  function vertexAttributes(g: WebGL2RenderingContext, layout: MeshLayout): void {
    g.enableVertexAttribArray(LOC.position);
    g.enableVertexAttribArray(LOC.uv);
    if (layout !== 'terrain') {
      // u16 x4 position (the fourth unused), u16 x2 uv and u8 x4 colour, all normalised; decode is applied in the shader.
      // skin1 has the same 24 bytes at its own stride, then its joints and weights.
      const stride = LAYOUT_STRIDE[layout];
      g.vertexAttribPointer(LOC.position, 4, g.UNSIGNED_SHORT, true, stride, 0);
      g.vertexAttribPointer(LOC.uv, 2, g.UNSIGNED_SHORT, true, stride, 16);
      g.enableVertexAttribArray(LOC.tint);
      g.vertexAttribPointer(LOC.tint, 4, g.UNSIGNED_BYTE, true, stride, 20);
      // The normal and the tangent (w the bitangent's sign) as signed normalised bytes: read by the lit programs only.
      g.enableVertexAttribArray(LIT_LOC.normal);
      g.vertexAttribPointer(LIT_LOC.normal, 4, g.BYTE, true, stride, PMS1_LAYOUT_OFFSETS.normal);
      g.enableVertexAttribArray(LIT_LOC.tangent);
      g.vertexAttribPointer(LIT_LOC.tangent, 4, g.BYTE, true, stride, PMS1_LAYOUT_OFFSETS.tangent);
      if (layout === 'skin1') {
        // Four joint indices (u8, read as integers) and four weights (unorm8: w / 255); the palette base per instance,
        // pointed at the bases buffer with the instance attributes (`bindInstances`).
        g.enableVertexAttribArray(SKIN_LOC.joints);
        g.vertexAttribIPointer(SKIN_LOC.joints, 4, g.UNSIGNED_BYTE, stride, SKIN1_LAYOUT_OFFSETS.joints);
        g.enableVertexAttribArray(SKIN_LOC.weights);
        g.vertexAttribPointer(SKIN_LOC.weights, 4, g.UNSIGNED_BYTE, true, stride, SKIN1_LAYOUT_OFFSETS.weights);
        g.enableVertexAttribArray(SKIN_LOC.palette);
        g.vertexAttribDivisor(SKIN_LOC.palette, 1);
      }
    } else {
      g.vertexAttribPointer(LOC.position, 3, g.FLOAT, false, 20, 0);
      g.vertexAttribPointer(LOC.uv, 2, g.FLOAT, false, 20, 12);
    }
    for (let c = 0; c < 4; c++) {
      g.enableVertexAttribArray(LOC.model + c);
      g.vertexAttribDivisor(LOC.model + c, 1);
    }
    g.enableVertexAttribArray(LOC.color);
    g.vertexAttribDivisor(LOC.color, 1);
    g.enableVertexAttribArray(LOC.entity);
    g.vertexAttribDivisor(LOC.entity, 1);
    g.enableVertexAttribArray(LOC.rowTint);
    g.vertexAttribDivisor(LOC.rowTint, 1);
    g.enableVertexAttribArray(LOC.rowLight);
    g.vertexAttribDivisor(LOC.rowLight, 1);
  }

  function createMesh(g: WebGL2RenderingContext, c: MeshCommand): GlMesh {
    const buffers: WebGLBuffer[] = [];
    const arrays: WebGLVertexArrayObject[] = [];
    const buffer = (): WebGLBuffer => {
      const b = g.createBuffer();
      if (!b) throw new Error('createBuffer returned null');
      buffers.push(b);
      return b;
    };
    try {
      const vbo = buffer();
      g.bindVertexArray(null);
      g.bindBuffer(g.ARRAY_BUFFER, vbo);
      g.bufferData(g.ARRAY_BUFFER, c.vertices, g.STATIC_DRAW);
      const lods = c.lods.map((l): GlLod => {
        const vao = g.createVertexArray();
        if (!vao) throw new Error('createVertexArray returned null');
        arrays.push(vao);
        const ibo = buffer();
        g.bindVertexArray(vao);
        g.bindBuffer(g.ARRAY_BUFFER, vbo);
        vertexAttributes(g, c.layout);
        g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, ibo);
        g.bufferData(g.ELEMENT_ARRAY_BUFFER, l.indices, g.STATIC_DRAW);
        g.bindVertexArray(null);
        const wide = l.indices instanceof Uint32Array;
        return { vao, ibo, type: wide ? g.UNSIGNED_INT : g.UNSIGNED_SHORT, indexBytes: wide ? 4 : 2, parts: l.parts.slice() };
      });
      const bytes = c.vertices.byteLength + c.lods.reduce((n, l) => n + l.indices.byteLength, 0);
      return { layout: c.layout, vbo, lods, decode: c.decode, bytes, jointCount: c.layout === 'skin1' ? skinJointCount(c) : 0 };
    } catch (e) {
      g.bindVertexArray(null);
      for (const a of arrays) g.deleteVertexArray(a);
      for (const b of buffers) g.deleteBuffer(b);
      throw e;
    }
  }

  function createTexture(g: WebGL2RenderingContext, c: TextureCommand): GlTexture {
    // Not reachable: ledger.check refuses a target outside textureTargets first (R28). Kept so that a target the device
    // lacks can never reach the WebGL2 API.
    if (!textureTargets.includes(c.target)) throw new Error(`texture target ${c.target} is not supported by this executor`);
    const fmt = GL_TEXTURE_FORMATS[c.target];
    const internal = c.srgb ? fmt.srgb : fmt.linear;
    const t = g.createTexture();
    if (!t) throw new Error('createTexture returned null');
    try {
      g.bindTexture(g.TEXTURE_2D, t);
      g.texStorage2D(g.TEXTURE_2D, c.levels.length, internal, c.width, c.height);
      c.levels.forEach((data, l) => {
        const [w, h] = levelSize(c.width, c.height, l);
        if (fmt.compressed) g.compressedTexSubImage2D(g.TEXTURE_2D, l, 0, 0, w, h, internal, data);
        else g.texSubImage2D(g.TEXTURE_2D, l, 0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, data);
      });
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_BASE_LEVEL, 0);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAX_LEVEL, c.levels.length - 1);
      g.bindTexture(g.TEXTURE_2D, null);
    } catch (e) {
      g.bindTexture(g.TEXTURE_2D, null);
      g.deleteTexture(t);
      throw e;
    }
    return { texture: t, srgb: c.srgb, bytes: c.levels.reduce((n, l) => n + l.byteLength, 0) };
  }

  /**
   * Points the bound vertex array's instance attributes at instance `first` of the shared instance buffer, and on a skin1
   * mesh its palette base at entry `first` of the bases buffer.
   */
  function bindInstances(g: WebGL2RenderingContext, first: number, skinned: boolean): void {
    const base = first * INSTANCE_BYTES;
    g.bindBuffer(g.ARRAY_BUFFER, instanceBuffer!);
    for (let c = 0; c < 4; c++) g.vertexAttribPointer(LOC.model + c, 4, g.FLOAT, false, INSTANCE_BYTES, base + INSTANCE_OFFSETS.model + c * 16);
    g.vertexAttribIPointer(LOC.entity, 1, g.UNSIGNED_INT, INSTANCE_BYTES, base + INSTANCE_OFFSETS.entity);
    g.vertexAttribPointer(LOC.color, 4, g.UNSIGNED_BYTE, true, INSTANCE_BYTES, base + INSTANCE_OFFSETS.factor);
    g.vertexAttribPointer(LOC.rowTint, 3, g.FLOAT, false, INSTANCE_BYTES, base + INSTANCE_OFFSETS.tint);
    g.vertexAttribPointer(LOC.rowLight, 4, g.UNSIGNED_BYTE, true, INSTANCE_BYTES, base + INSTANCE_OFFSETS.light);
    if (skinned) {
      g.bindBuffer(g.ARRAY_BUFFER, bases!.buffer);
      g.vertexAttribIPointer(SKIN_LOC.palette, 1, g.UNSIGNED_INT, 4, first * 4);
    }
  }

  /** Whether the LOD's vertex array must be pointed again for a group from instance `first` (and, skinned, at the bases buffer). */
  const repoint = (lod: GlLod, first: number, skinned: boolean): boolean => {
    const p = lod.pointed;
    return p === undefined || p.buffer !== instanceBuffer || p.first !== first || (skinned && p.bases !== bases!.buffer);
  };
  const pointedAt = (first: number, skinned: boolean): GlLod['pointed'] => ({ buffer: instanceBuffer!, first, ...(skinned ? { bases: bases!.buffer } : {}) });

  /**
   * Packs the frame's palettes and palette bases (`packPalettes`) and uploads them: the palette texture at
   * `PALETTE_UNIT` (made, or made again larger, when it is too small) and the bases buffer. Writes nothing and touches no
   * texture unit when the frame draws no skinned row. Leaves the palette texture bound at its unit for the frame. A frame
   * with a shadow block (`mapSize`) makes its shadow map first: making it binds and unbinds a texture on the active unit,
   * which would unbind the palette texture if it came after.
   */
  function uploadSkin(g: WebGL2RenderingContext, plan: DrawPlan<GlMesh, PoofMaterial>, mapSize: number | undefined): void {
    const joints = packPalettes(world.view(), plan, (h) => poses.get(h), paletteStaging);
    if (joints === 0) return;
    if (mapSize !== undefined) shadowMapOf(g, mapSize);
    g.activeTexture(g.TEXTURE0 + PALETTE_UNIT);
    const rows = paletteStaging.palettes.length / (PALETTE_WIDTH * 4);
    if (!palette || palette.rows < rows) {
      const made = createPaletteTexture(g, rows);
      if (palette) g.deleteTexture(palette.texture);
      palette = made;
    } else {
      g.bindTexture(g.TEXTURE_2D, palette.texture);
    }
    uploadPalettes(g, paletteStaging.palettes, joints);
    const instances = paletteStaging.bases.length;
    if (!bases || bases.instances < instances) {
      const b = bases?.buffer ?? g.createBuffer();
      if (!b) throw new Error('createBuffer returned null');
      g.bindBuffer(g.ARRAY_BUFFER, b);
      g.bufferData(g.ARRAY_BUFFER, instances * 4, g.DYNAMIC_DRAW);
      bases = { buffer: b, instances };
    }
    g.bindBuffer(g.ARRAY_BUFFER, bases.buffer);
    g.bufferSubData(g.ARRAY_BUFFER, 0, paletteStaging.bases, 0, plan.instances + (plan.shadow?.instances ?? 0));
  }

  /**
   * The sky behind a lit frame: one triangle over the viewport, drawn before the groups with the depth test off, so it
   * writes no depth and every group draws over it. The frame block is bound and written by the caller.
   */
  function drawSky(g: WebGL2RenderingContext, f: FrameRequest, pass: DrawPass): void {
    if (!skyArray) {
      const array = g.createVertexArray();
      if (!array) throw new Error('createVertexArray returned null');
      skyArray = array;
    }
    g.useProgram(programs!.sky(f.lighting!.look, pass).program);
    g.bindVertexArray(skyArray);
    g.disable(g.DEPTH_TEST);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.enable(g.DEPTH_TEST);
  }

  /** The shadow map of `size` texels a side: made by the first frame that needs it, and again only for another size. */
  function shadowMapOf(g: WebGL2RenderingContext, size: number): GlShadowMap {
    if (shadowMap && shadowMap.size === size) return shadowMap;
    const made = createShadowMap(g, size);
    if (shadowMap) deleteShadowMap(g, shadowMap);
    shadowMap = made;
    return made;
  }

  /**
   * The shadow pass (`shadowPass.ts`): the map cleared to depth 1, then every caster group of the plan into it at its
   * LOD and part, no face culled, a masked caster cut by its base colour's alpha. Its instances start at `base` in the
   * shared instance buffer. Leaves `back`, the colour pass's framebuffer, bound. The frame block is written by the caller.
   */
  function drawShadow(g: WebGL2RenderingContext, f: FrameRequest, plan: GlShadowPlan, base: number, pair: SamplerPair, back: WebGLFramebuffer | null): void {
    const map = shadowMapOf(g, f.shadow!.mapSize);
    g.bindFramebuffer(g.FRAMEBUFFER, map.fbo);
    g.viewport(0, 0, map.size, map.size);
    g.clearBufferfv(g.DEPTH, 0, [1]);
    g.disable(g.CULL_FACE);
    const srgbOf = (id: number): boolean | undefined => textures.get(id)?.srgb;
    let current: GlProgram | undefined;
    let boundVao: WebGLVertexArrayObject | undefined;
    let triangles = 0;
    for (const c of plan.groups) {
      const m = c.mesh;
      const p = programs!.shadow(m.layout, c.masked);
      if (p !== current) {
        g.useProgram(p.program);
        current = p;
      }
      if (layoutIsQuantised(m.layout)) {
        const d = m.decode;
        g.uniform3f(p.positionOffset, d.positionOffset[0], d.positionOffset[1], d.positionOffset[2]);
        g.uniform3f(p.positionScale, d.positionScale[0], d.positionScale[1], d.positionScale[2]);
        g.uniform4f(p.uvDecode, d.uvOffset[0], d.uvOffset[1], d.uvScale[0], d.uvScale[1]);
      }
      const mat = c.material;
      if (c.masked && mat) {
        // The cut reads the base colour as the colour pass does: the material's uv transform, wrap and texture.
        g.uniform4f(p.uvTransform, mat.uv[0], mat.uv[1], mat.uv[2], mat.uv[3]);
        g.uniform1ui(p.flags, materialFlags(mat, srgbOf));
        g.uniform1f(p.alphaCutoff, mat.alphaCutoff);
        const t = textures.get(mat.textures[0])?.texture ?? blank!;
        const s = mat.wrap === 'repeat' ? pair.repeat : pair.clamp;
        if (unitTexture[0] !== t) {
          g.activeTexture(g.TEXTURE0);
          g.bindTexture(g.TEXTURE_2D, t);
          unitTexture[0] = t;
        }
        if (unitSampler[0] !== s) {
          g.bindSampler(0, s);
          unitSampler[0] = s;
        }
      }
      const lod = m.lods[c.lod];
      const { from, count } = drawRange(m, c.lod, c.part);
      if (boundVao !== lod.vao) {
        g.bindVertexArray(lod.vao);
        boundVao = lod.vao;
      }
      const first = base + c.first;
      const skinned = m.jointCount > 0;
      if (repoint(lod, first, skinned)) {
        bindInstances(g, first, skinned);
        lod.pointed = pointedAt(first, skinned);
      }
      if (count > 0) g.drawElementsInstanced(g.TRIANGLES, count, lod.type, from * lod.indexBytes, c.rows.length);
      triangles += (count / 3) * c.rows.length;
    }
    g.bindVertexArray(null);
    g.enable(g.CULL_FACE);
    g.bindFramebuffer(g.FRAMEBUFFER, back);
    lastShadow = { drawCalls: plan.groups.length, triangles, instances: plan.instances };
  }

  /**
   * Draws the frame for `pass` into `back`, which the caller has bound, cleared and sized to `w` x `h`. A frame with a
   * shadow block draws the shadow map first.
   */
  function draw(g: WebGL2RenderingContext, f: FrameRequest, pass: DrawPass, w: number, h: number, back: WebGLFramebuffer | null): void {
    const v = world.view();
    const shading = shadingOf(f);
    const lit = f.lighting !== undefined;
    const plan = planDraw(v, f, (id) => meshEntry(meshes.get(id)), (id) => materialEntry(materials.get(id), textures));
    const casters = plan.shadow?.instances ?? 0;
    ensureInstances(g, plan.instances + casters);
    let bytes = packInstances(v, plan, staging);
    if (plan.shadow) bytes += packShadowInstances(v, plan.shadow, staging, plan.instances);
    if (bytes > 0) {
      g.bindBuffer(g.ARRAY_BUFFER, instanceBuffer!);
      g.bufferSubData(g.ARRAY_BUFFER, 0, new Uint8Array(staging), 0, bytes);
    }
    uploadSkin(g, plan, f.shadow?.mapSize);
    // An unlit frame samples as version 2 did; a lit one with the look's anisotropy, as far as the device applies it.
    const pair = samplersOf(g, lit ? lookAnisotropy(LOOKS[f.lighting!.look], maxAnisotropy) : 1);
    unitTexture.fill(undefined);
    unitSampler.fill(undefined);
    if (lit) {
      // The frame block: the matrices, the camera, the lighting block and the shadow block as the frame gives them.
      packFrameBlock(f, frameBlock);
      g.bindBufferBase(g.UNIFORM_BUFFER, FRAME_BLOCK_BINDING, frameBuffer!);
      g.bufferSubData(g.UNIFORM_BUFFER, 0, frameBlock);
    }
    lastShadow = undefined;
    if (plan.shadow) drawShadow(g, f, plan.shadow, plan.instances, pair, back);
    g.viewport(0, 0, w, h);
    const drawing = ++draws;
    if (shading !== 'unlit') {
      // The map the lit programs read (a blank texture they do not read when the frame has no shadow block).
      g.activeTexture(g.TEXTURE0 + SHADOW_UNIT);
      g.bindTexture(g.TEXTURE_2D, f.shadow ? shadowMap!.texture : blank!);
      if (!skyClear && drawsSky(f)) drawSky(g, f, pass);
    }
    // A stored texture role is the one debug output the unlit programs hold; a lit program reads its output's code from the frame block.
    const role = f.debugOutput?.kind === 'role' ? TEXTURE_ROLES.indexOf(f.debugOutput.role) : -1;
    const srgbOf = (id: number): boolean | undefined => textures.get(id)?.srgb;
    let current: GlProgram | undefined;
    let boundVao: WebGLVertexArrayObject | undefined;
    let triangles = 0;
    for (const c of plan.groups) {
      const m = c.mesh;
      const mat = c.material;
      const p = programs!.get({ layout: m.layout, coverage: mat.masked ? 'masked' : 'opaque', shading, pass, ...(mat.water && shading !== 'unlit' ? { water: true as const } : {}) });
      if (p !== current) {
        g.useProgram(p.program);
        current = p;
        if (p.setIn !== drawing) {
          // An unlit program's per-frame uniforms, set the first time this draw uses it (a lit one has the frame block).
          if (shading === 'unlit') {
            g.uniformMatrix4fv(p.view, false, f.view);
            g.uniformMatrix4fv(p.projection, false, f.projection);
            g.uniform1i(p.role, role);
          }
          p.setIn = drawing;
        }
      }
      if (layoutIsQuantised(m.layout)) {
        const d = m.decode;
        g.uniform3f(p.positionOffset, d.positionOffset[0], d.positionOffset[1], d.positionOffset[2]);
        g.uniform3f(p.positionScale, d.positionScale[0], d.positionScale[1], d.positionScale[2]);
        g.uniform4f(p.uvDecode, d.uvOffset[0], d.uvOffset[1], d.uvScale[0], d.uvScale[1]);
      }
      g.uniform4f(p.uvTransform, mat.uv[0], mat.uv[1], mat.uv[2], mat.uv[3]);
      g.uniform1ui(p.flags, materialFlags(mat, srgbOf));
      if (mat.masked) g.uniform1f(p.alphaCutoff, mat.alphaCutoff);
      const s = mat.wrap === 'repeat' ? pair.repeat : pair.clamp;
      for (let r = 0; r < TEXTURE_ROLES.length; r++) {
        const t = textures.get(mat.textures[r])?.texture ?? blank!;
        if (unitTexture[r] !== t) {
          g.activeTexture(g.TEXTURE0 + r);
          g.bindTexture(g.TEXTURE_2D, t);
          unitTexture[r] = t;
        }
        if (unitSampler[r] !== s) {
          g.bindSampler(r, s);
          unitSampler[r] = s;
        }
      }
      const lod = m.lods[c.lod];
      const { from, count } = drawRange(m, c.lod, c.part);
      if (boundVao !== lod.vao) {
        g.bindVertexArray(lod.vao);
        boundVao = lod.vao;
      }
      const skinned = m.jointCount > 0;
      if (repoint(lod, c.first, skinned)) {
        bindInstances(g, c.first, skinned);
        lod.pointed = pointedAt(c.first, skinned);
      }
      if (count > 0) {
        if (skinned && doubleSidedSkin) g.disable(g.CULL_FACE);
        g.drawElementsInstanced(g.TRIANGLES, count, lod.type, from * lod.indexBytes, c.rows.length);
        if (skinned && doubleSidedSkin) g.enable(g.CULL_FACE);
      }
      triangles += (count / 3) * c.rows.length;
    }
    g.bindVertexArray(null);
    last = { drawCalls: plan.groups.length, triangles, instances: plan.instances, skipped: plan.skipped, ignored: plan.ignored };
    drew = true;
  }

  function fixedState(g: WebGL2RenderingContext): void {
    g.disable(g.BLEND);
    g.disable(g.DITHER);
    g.disable(g.SCISSOR_TEST);
    g.enable(g.CULL_FACE);
    g.cullFace(g.BACK);
    g.frontFace(g.CCW);
    g.enable(g.DEPTH_TEST);
    g.depthFunc(g.LESS);
    g.depthMask(true);
    g.colorMask(true, true, true, true);
  }

  function readBack(g: WebGL2RenderingContext, t: Target): Capture {
    const { width: w, height: h } = t;
    const rawColor = new Uint8Array(w * h * 4);
    const rawIds = new Uint32Array(w * h * 4);
    g.bindFramebuffer(g.READ_FRAMEBUFFER, t.fbo);
    g.readBuffer(g.COLOR_ATTACHMENT0);
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, rawColor);
    g.readBuffer(g.COLOR_ATTACHMENT1);
    g.readPixels(0, 0, w, h, g.RGBA_INTEGER, g.UNSIGNED_INT, rawIds);
    g.bindFramebuffer(g.READ_FRAMEBUFFER, null);

    // readPixels rows run bottom-up; row 0 of a capture is the top row.
    const color = new Uint8Array(w * h * 4);
    const entityIds = new Uint32Array(w * h);
    const depthBits = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) {
      const src = (h - 1 - y) * w;
      const dst = y * w;
      color.set(rawColor.subarray(src * 4, (src + w) * 4), dst * 4);
      for (let x = 0; x < w; x++) {
        entityIds[dst + x] = rawIds[(src + x) * 4];
        depthBits[dst + x] = rawIds[(src + x) * 4 + 1];
      }
    }
    return { width: w, height: h, color, entityIds, depth: new Float32Array(depthBits.buffer) };
  }

  /**
   * Deletes what frames allocate for themselves (the instance buffer, the palettes, the shadow map, the capture target)
   * and forgets it. Also run after a frame that failed: an allocation that ran out of memory leaves an object that says
   * it has the new size and holds nothing, and every later frame of that size would draw with it and fail again.
   */
  function dropFrameObjects(g: WebGL2RenderingContext | undefined): void {
    if (g) {
      if (target) deleteTarget(g, target);
      if (shadowMap) deleteShadowMap(g, shadowMap);
      if (instanceBuffer) g.deleteBuffer(instanceBuffer);
      if (palette) g.deleteTexture(palette.texture);
      if (bases) g.deleteBuffer(bases.buffer);
    }
    target = undefined;
    shadowMap = undefined;
    instanceBuffer = undefined;
    instanceCapacity = 0;
    staging = new ArrayBuffer(0);
    palette = undefined;
    bases = undefined;
    paletteStaging.palettes = new Float32Array(0);
    paletteStaging.bases = new Uint32Array(0);
  }

  /** Deletes every GL object this backend created and forgets its resources. Safe on a lost context. */
  function releaseAll(g: WebGL2RenderingContext | undefined): void {
    dropFrameObjects(g);
    if (g) {
      for (const m of meshes.values()) deleteMesh(g, m);
      for (const t of textures.values()) g.deleteTexture(t.texture);
      if (frameBuffer) g.deleteBuffer(frameBuffer);
      if (skyArray) g.deleteVertexArray(skyArray);
      programs?.release();
      for (const s of samplerObjects) g.deleteSampler(s);
      if (blank) g.deleteTexture(blank);
    }
    meshes.clear();
    materials.clear();
    textures.clear();
    frameBuffer = undefined;
    skyArray = undefined;
    programs = undefined;
    samplerObjects = [];
    samplers.clear();
    blank = undefined;
  }

  /** Releases the context itself, so the browser can reuse its slot. Skipped when it is lost already. */
  function releaseContext(g: WebGL2RenderingContext): void {
    if (lost !== undefined || g.isContextLost()) return;
    g.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** Answers drawn: false and remembers why, for frame `frame`. */
  const notDrawn = (frame: number, why: string): { drawn: boolean } => {
    lastRenderError = { frame, message: why };
    return { drawn: false };
  };

  function apply(g: WebGL2RenderingContext, b: ResourceBatch): ResourceResult {
    const l = lostNow(g);
    if (l) return { ok: false, reason: 'failed', detail: l };
    // Seq, the command rules and every release are checked before anything is created.
    const checked = ledger.check(b, { mesh: meshes.keys(), material: materials.keys(), texture: textures.keys() }, { maxTextureSize, textureTargets, skinning: true });
    if (!checked.ok) return checked;
    const staged = stageResources(checked.commands, { meshes, materials, textures }, {
      createMesh: (c) => createMesh(g, c),
      createMaterial: poofMaterial,
      createTexture: (c) => createTexture(g, c),
      destroyMesh: (m) => deleteMesh(g, m),
      destroyMaterial: () => {},
      destroyTexture: (t) => g.deleteTexture(t.texture),
    });
    // The batch's one error check, after every upload it made (also when a create threw, so the flag is left clean).
    const error = glError(g);
    if (!staged.ok) return { ok: false, reason: 'failed', detail: lostNow(g) ?? staged.detail };
    const l2 = lostNow(g);
    if (l2 || error !== undefined) {
      staged.staged.abort();
      return { ok: false, reason: 'failed', detail: l2 ?? `${error} while uploading the batch` };
    }
    staged.staged.commit();
    ledger.commit(b);
    return { ok: true, seq: ledger.seq() };
  }

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      if (gl) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      drew = false;
      const unavailable = (detail: string): InitResult => ({ ok: false, reason: 'api-unavailable', detail });
      if (o.api !== 'webgl2') return unavailable(`the WebGL2 backend draws api 'webgl2' only, not '${o.api}'`);
      if (!o.canvas) return unavailable('no canvas was given, so there is no WebGL2 context to draw with');
      if (!(o.width > 0 && o.height > 0)) return { ok: false, reason: 'init-failed', detail: 'width and height must be positive' };
      let g: WebGL2RenderingContext | null;
      try {
        g = o.canvas.getContext('webgl2', {
          alpha: true, antialias: presentSamples > 1, depth: true, stencil: false, premultipliedAlpha: false,
          preserveDrawingBuffer: false, powerPreference: 'high-performance',
        }) as WebGL2RenderingContext | null;
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `asking the canvas for a WebGL2 context threw: ${message(e)}` };
      }
      if (!g) return unavailable('the canvas gave no WebGL2 context');
      lost = undefined;
      try {
        if (g.isContextLost()) throw new Error('the canvas\'s WebGL2 context is lost (an executor destroyed on it released it): give a new canvas');
        if ((g.getParameter(g.MAX_DRAW_BUFFERS) as number) < 2 || (g.getParameter(g.MAX_COLOR_ATTACHMENTS) as number) < 2) {
          throw new Error('WebGL2 context lacks two draw buffers (MAX_DRAW_BUFFERS / MAX_COLOR_ATTACHMENTS < 2)');
        }
        maxTextureSize = g.getParameter(g.MAX_TEXTURE_SIZE) as number;
        textureTargets = glTextureTargets((name) => g!.getExtension(name) !== null);
        g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
        g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
        g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
        // A life starts here: what an earlier, failed init linked does not count.
        programs = createGlPrograms(g, doubleSidedSkin);
        programs.warm();
        maxAnisotropy = g.getExtension(ANISOTROPY_EXTENSION) !== null ? Math.max(1, Math.floor(g.getParameter(MAX_TEXTURE_MAX_ANISOTROPY) as number)) : 1;
        samplersOf(g, 1);
        const block = g.createBuffer();
        if (!block) throw new Error('createBuffer returned null');
        frameBuffer = block;
        g.bindBuffer(g.UNIFORM_BUFFER, block);
        g.bufferData(g.UNIFORM_BUFFER, FRAME_BLOCK_BYTES, g.DYNAMIC_DRAW);
        g.bindBuffer(g.UNIFORM_BUFFER, null);
        const white = g.createTexture();
        if (!white) throw new Error('createTexture returned null');
        blank = white;
        g.bindTexture(g.TEXTURE_2D, white);
        g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA8, 1, 1);
        g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
        g.bindTexture(g.TEXTURE_2D, null);
        ensureInstances(g, 0);
        const error = g.getError();
        if (error !== g.NO_ERROR) throw new Error(`GL error 0x${error.toString(16)} during init`);
      } catch (e) {
        releaseAll(g);
        releaseContext(g);
        return { ok: false, reason: 'init-failed', detail: message(e) };
      }
      gl = g;
      canvas = o.canvas;
      lastRenderError = undefined;
      applying = false;
      ledger = createResourceLedger();
      poses = createPoseTable();
      const dbg = g.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null;
      // The browser picks the default framebuffer's sample count when it multisamples: read what it granted.
      grantedSamples = presentSamples > 1 ? Math.max(1, Math.floor(Number(g.getParameter(g.SAMPLES)) || 1)) : 1;
      const info: ExecutorInfo = {
        executor: 'poof', api: 'webgl2',
        adapter: typeof renderer === 'string' && renderer !== '' ? renderer : 'webgl2',
        features: [...FEATURES], textureTargets: [...textureTargets], maxTextureSize, maxAnisotropy, presentSamples: grantedSamples,
        // It skins (gl/skin.ts): skin1 meshes and applyPoses, every pass drawing the posed rows.
        capabilities: { skinning: true },
      };
      return { ok: true, info };
    },

    async applyResources(b: ResourceBatch): Promise<ResourceResult> {
      const g = live();
      if (applying) return { ok: false, reason: 'busy', detail: BUSY_DETAIL };
      applying = true;
      try {
        // Settle one microtask later, so a call made before this one returns sees it pending.
        await Promise.resolve();
        return apply(g, b);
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
      // Poses are data, like the world: they are taken on a lost context too.
      return applyPosesTo(poses, b, world.view(), (id) => {
        const m = meshes.get(id);
        return m && m.jointCount > 0 ? m.jointCount : undefined;
      });
    },

    render(f: FrameRequest) {
      const g = live();
      const l = lostNow(g);
      if (l) return notDrawn(f.frame, l);
      const bad = frameViolation(f, { maxTextureSize });
      if (bad !== undefined) return notDrawn(f.frame, bad);
      const { width: w, height: h } = f.viewport;
      const c = canvas!;
      if (c.width !== w) c.width = w;
      if (c.height !== h) c.height = h;
      // The browser may grant a smaller drawing buffer than the canvas asks for: the frame would be cut off at its edge.
      if (g.drawingBufferWidth < w || g.drawingBufferHeight < h) {
        return notDrawn(f.frame, `the browser gave the canvas a ${g.drawingBufferWidth}x${g.drawingBufferHeight} drawing buffer for a ${w}x${h} frame`);
      }
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      fixedState(g);
      g.clearColor(...background(f));
      g.clearDepth(1);
      g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      let threw: string | undefined;
      try {
        draw(g, f, 'present', w, h, null);
      } catch (e) {
        threw = `render threw: ${message(e)}`;
      }
      // The frame's one error check, after the draw (also when the draw threw, so the flag is left clean).
      const error = glError(g);
      if (threw !== undefined || error !== undefined) dropFrameObjects(g); // the next frame makes its own
      if (threw !== undefined) return notDrawn(f.frame, threw);
      const l2 = lostNow(g);
      if (l2) return notDrawn(f.frame, l2);
      if (error !== undefined) return notDrawn(f.frame, frameError(g, error, 'while drawing to the canvas'));
      lastRenderError = undefined;
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const g = live();
      // On a lost context readPixels writes nothing: never return those zeros as a measurement.
      const l = lostNow(g);
      if (l) throw new Error(`capture failed: ${l}`);
      const bad = frameViolation(f, { maxTextureSize });
      if (bad !== undefined) throw new Error(`capture failed: ${bad}`);
      const { width: w, height: h } = f.viewport;
      let c: Capture;
      try {
        // Inside the try: a target that cannot be made leaves its GL error in the flag, which would fail the next frame.
        const t = captureTarget(g, w, h);
        g.bindFramebuffer(g.FRAMEBUFFER, t.fbo);
        fixedState(g);
        g.clearBufferfv(g.COLOR, 0, background(f));
        g.clearBufferuiv(g.COLOR, 1, [0, DEPTH_ONE_BITS, 0, 0]);
        g.clearBufferfv(g.DEPTH, 0, [1]);
        draw(g, f, 'capture', w, h, t.fbo);
        g.bindFramebuffer(g.FRAMEBUFFER, null);
        c = readBack(g, t);
      } catch (e) {
        g.bindFramebuffer(g.FRAMEBUFFER, null);
        glError(g); // leave the flag clean for the next operation
        dropFrameObjects(g); // the next frame makes its own
        throw new Error(`capture failed: ${lostNow(g) ?? message(e)}`);
      }
      // The capture's one error check, after the draw and the readback: an error means the pixels are not a measurement.
      const error = glError(g);
      if (error !== undefined) dropFrameObjects(g); // the next frame makes its own
      const l2 = lostNow(g);
      if (l2) throw new Error(`capture failed: ${l2}`);
      if (error !== undefined) throw new Error(`capture failed: ${frameError(g, error, 'while drawing')}`);
      return c;
    },

    stats(): ExecutorStats {
      live();
      let meshGpu = 0;
      for (const m of meshes.values()) meshGpu += m.bytes;
      let textureGpu = 0;
      for (const t of textures.values()) textureGpu += t.bytes;
      const c = canvas!;
      return {
        drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances, skippedInstances: last.skipped,
        ignoredHandles: last.ignored,
        // A capture writes colour and entity ids in one pass, so there is no id pass to report; the shadow pass only for a
        // frame with a shadow block. The sky's triangle is part of the colour pass and is not one of the plan's draw
        // groups, so it is not counted.
        passes: drew ? { colour: { drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances }, ...(lastShadow ? { shadow: { ...lastShadow } } : {}) } : {},
        pipelines: programs!.linked(),
        resourceBytes: {
          meshGpu,
          meshCpu: 0, // mesh data is uploaded and not kept
          textureGpu,
          textureCpu: 0, // texture levels are uploaded and not kept
          // Per-frame row data: the instances, and once a frame has drawn a skinned row its palettes and palette bases.
          instanceGpu: instanceCapacity * INSTANCE_BYTES + (palette ? palette.rows * PALETTE_WIDTH * PALETTE_TEXEL_BYTES : 0) + (bases ? bases.instances * 4 : 0),
          instanceCpu: staging.byteLength + paletteStaging.palettes.byteLength + paletteStaging.bases.byteLength,
          worldCpu: world.byteLength(),
          // An estimate (see PRESENT_DEPTH_BYTES_PER_PIXEL): the depth buffer, and when the context multisamples, its colour
          // and depth at the granted sample count (the resolve target is the canvas's own).
          presentTargetsGpu: c.width * c.height * PRESENT_DEPTH_BYTES_PER_PIXEL * grantedSamples * (grantedSamples > 1 ? 2 : 1),
          captureTargetsGpu: target ? target.width * target.height * CAPTURE_BYTES_PER_PIXEL : 0,
          shadowMapGpu: shadowMap ? shadowMap.size * shadowMap.size * SHADOW_TEXEL_BYTES : 0,
        },
        appliedRevision: world.revision(), appliedResourceSeq: ledger.seq(), appliedPoseSeq: poses.seq(),
        ...(lastRenderError === undefined ? {} : { lastRenderError: { ...lastRenderError } }),
      };
    },

    isLost() {
      return lostNow(live()) !== undefined;
    },

    forceLoss() {
      const g = live();
      g.getExtension('WEBGL_lose_context')?.loseContext();
      lost ??= LOST;
    },

    destroy() {
      const g = gl;
      releaseAll(g);
      if (g) releaseContext(g);
      gl = undefined;
      canvas = undefined;
      last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
      lastShadow = undefined;
      drew = false;
    },
  };
}
