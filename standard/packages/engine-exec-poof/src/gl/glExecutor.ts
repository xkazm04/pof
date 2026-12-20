/**
 * Poof's WebGL2 backend. Opaque unlit textured triangles, instanced by (mesh, LOD, part,
 * material) as `planDraw` groups them: per-instance model matrix, base colour and entity id are instance attributes,
 * so each group is one draw call.
 *
 * Boundary version 3, drawing as version 2 (`boundary-v2-drawing`). This backend compiles against version 3 and applies
 * every frame rule (`frameViolation`, the look check among them), and it still draws what it drew at version 2: unlit
 * base colour, every material opaque, no row tint, no light sample, no shadow pass, and of the debug outputs the stored
 * roles only. A frame's lighting and shadow blocks, a material's kind, family and coverage and a row's tint and light
 * sample are accepted and ignored until its lit drawing lands.
 *
 * Resources. A mesh keeps its vertex bytes as they arrive in one buffer and each LOD's indices, at the width they
 * arrive with, in a buffer of its own, with one vertex array per LOD; its parts tables stay on the CPU to choose each
 * draw's index range. A texture gets immutable storage of exactly its level count (`texStorage2D`, `TEXTURE_MAX_LEVEL`
 * the last level), every level uploaded with its own size, in the sRGB internal format when `srgb` (`textures.ts`).
 * `meshGpu` is the vertex bytes plus every LOD's index bytes, `textureGpu` the sum of the level bytes, as they arrived.
 * Two sampler objects (repeat and clamp: trilinear, no anisotropy) are bound by the material's wrap; all five role
 * textures are bound (a 1 x 1 white texture where a role is empty). Within one pass a texture, a sampler or a vertex
 * array is bound only when it differs from what the unit or the context has, and a LOD's instance attributes are
 * pointed again only when its group starts at another instance than the last time that vertex array was drawn (WebGL2
 * has no base instance, so the offset lives in the attribute pointers, which the vertex array remembers across frames).
 *
 * Counted in no byte entry: the two sampler objects, the 1 x 1 blank texture (4 bytes) and the linked programs. None
 * of them is a mesh or texture applied through applyResources (no `ResourceBytes` entry has their scope), and the
 * runtime's ledger reconciles against `meshGpu` and `textureGpu` only, so leaving them out cannot unbalance it.
 * Material and decode values are program uniforms set per draw, not buffers, so they hold no bytes of their own.
 *
 * Drawing. Four programs, one per mesh layout per pass, linked at init (`shaders.ts`). `render` draws colour only
 * into the canvas's default framebuffer (the context has a depth buffer and no antialiasing), at `f.viewport` size:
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
 * is judged alone. A null GL object or a GL error while building a resource batch fails the batch, and nothing changes.
 *
 * A lost context is remembered: the backend stays lost until `destroy`, even if the browser restores the context. An
 * init that fails part-way deletes every GL object it created and releases the context; so does `destroy`, so a page
 * can create many executors in a row (a browser keeps only a few live WebGL contexts).
 */
import type {
  Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, MeshCommand, MeshDecode, MeshLayout, RenderWorld,
  ResourceBatch, ResourceResult, TextureCommand, TextureTarget,
} from '@pof-std/engine-render3d';
import { BOUNDARY_2_DRAWING, BUSY_DETAIL, TEXTURE_ROLES, createResourceLedger, frameViolation, notInitialised, planDraw, stageResources } from '@pof-std/engine-render3d';
import {
  INSTANCE_BYTES, drawRange, instanceCapacityFor, materialEntry, materialFlags, meshEntry, packInstances, poofMaterial, type PoofMaterial,
} from '../drawGroups.ts';
import { GL_TEXTURE_FORMATS, glTextureTargets, levelSize } from '../textures.ts';
import { CAPTURE_FRAGMENT_SHADER, LOC, PMS1_VERTEX_SHADER, PRESENT_FRAGMENT_SHADER, ROLE_SAMPLERS, TERRAIN_VERTEX_SHADER } from './shaders.ts';

const FEATURES = ['opaque-triangles', 'unlit-textured', 'instanced', 'back-face-cull', 'no-transparency', BOUNDARY_2_DRAWING];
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
 * instance, or nothing yet.
 */
interface GlLod {
  vao: WebGLVertexArrayObject; ibo: WebGLBuffer; type: number; indexBytes: number; parts: Uint32Array;
  pointed?: { buffer: WebGLBuffer; first: number };
}
interface GlMesh { layout: MeshLayout; vbo: WebGLBuffer; lods: GlLod[]; decode: MeshDecode; bytes: number }
interface GlTexture { texture: WebGLTexture; srgb: boolean; bytes: number }
interface Target { fbo: WebGLFramebuffer; color: WebGLTexture; idDepth: WebGLTexture; depth: WebGLTexture; width: number; height: number }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number }
interface Program {
  program: WebGLProgram;
  view: WebGLUniformLocation | null;
  projection: WebGLUniformLocation | null;
  uvTransform: WebGLUniformLocation | null;
  flags: WebGLUniformLocation | null;
  role: WebGLUniformLocation | null;
  positionOffset: WebGLUniformLocation | null;
  positionScale: WebGLUniformLocation | null;
  uvDecode: WebGLUniformLocation | null;
}
type Programs = Record<MeshLayout, Program>;

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const VERTEX_SOURCE: Record<MeshLayout, string> = { pms1: PMS1_VERTEX_SHADER, terrain: TERRAIN_VERTEX_SHADER };

export function createGlExecutor(world: RenderWorld): Executor {
  let gl: WebGL2RenderingContext | undefined;
  let canvas: HTMLCanvasElement | OffscreenCanvas | undefined;
  /** Every program this backend linked, so a part-way init and `destroy` delete them all. */
  let linked: WebGLProgram[] = [];
  let capturePrograms: Programs | undefined;
  let presentPrograms: Programs | undefined;
  /** The two samplers, each kept as soon as it exists, so a failure creating the second still deletes the first. */
  let repeatSampler: WebGLSampler | undefined;
  let clampSampler: WebGLSampler | undefined;
  /** 1 x 1 white RGBA8: bound for a texture role the material leaves empty. */
  let blank: WebGLTexture | undefined;
  let instanceBuffer: WebGLBuffer | undefined;
  let instanceCapacity = 0; // instances the GPU buffer and the CPU staging hold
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
  /** false until the first frame of this life was drawn: `stats().passes` is empty until then. */
  let drew = false;
  /** Programs linked in this life (`stats().pipelines`). */
  let programsLinked = 0;
  /** What each texture unit has during one pass (reset when a pass starts: uploads and captures rebind in between). */
  const unitTexture: (WebGLTexture | undefined)[] = TEXTURE_ROLES.map(() => undefined);
  const unitSampler: (WebGLSampler | undefined)[] = TEXTURE_ROLES.map(() => undefined);

  const live = (): WebGL2RenderingContext => {
    if (!gl) throw notInitialised();
    return gl;
  };

  /** The loss, remembered from the first time it is seen. */
  function lostNow(g: WebGL2RenderingContext): string | undefined {
    if (lost === undefined && g.isContextLost()) lost = LOST;
    return lost;
  }

  function compile(g: WebGL2RenderingContext, type: number, src: string): WebGLShader {
    const s = g.createShader(type);
    if (!s) throw new Error('createShader returned null');
    g.shaderSource(s, src);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) {
      const log = g.getShaderInfoLog(s) ?? '';
      g.deleteShader(s);
      throw new Error(`shader compile failed: ${log}`);
    }
    return s;
  }

  /** Links one program; its shaders are deleted whatever happens, and a program that fails to link is deleted. */
  function link(g: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
    const vs = compile(g, g.VERTEX_SHADER, vertex);
    let fs: WebGLShader | undefined;
    let p: WebGLProgram | null = null;
    try {
      fs = compile(g, g.FRAGMENT_SHADER, fragment);
      p = g.createProgram();
      if (!p) throw new Error('createProgram returned null');
      g.attachShader(p, vs);
      g.attachShader(p, fs);
      g.linkProgram(p);
      if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(`program link failed: ${g.getProgramInfoLog(p) ?? ''}`);
      programsLinked++;
      return p;
    } catch (e) {
      if (p) g.deleteProgram(p);
      throw e;
    } finally {
      g.deleteShader(vs);
      if (fs) g.deleteShader(fs);
    }
  }

  function programFor(g: WebGL2RenderingContext, layout: MeshLayout, fragment: string): Program {
    const program = link(g, VERTEX_SOURCE[layout], fragment);
    linked.push(program);
    const at = (name: string) => g.getUniformLocation(program, name);
    g.useProgram(program);
    ROLE_SAMPLERS.forEach((name, unit) => g.uniform1i(at(name), unit));
    g.useProgram(null);
    return {
      program, view: at('u_view'), projection: at('u_projection'), uvTransform: at('u_uvTransform'), flags: at('u_flags'), role: at('u_role'),
      positionOffset: at('u_positionOffset'), positionScale: at('u_positionScale'), uvDecode: at('u_uvDecode'),
    };
  }

  function programsFor(g: WebGL2RenderingContext, fragment: string): Programs {
    const pms1 = programFor(g, 'pms1', fragment);
    return { pms1, terrain: programFor(g, 'terrain', fragment) };
  }

  function sampler(g: WebGL2RenderingContext, wrap: number): WebGLSampler {
    const s = g.createSampler();
    if (!s) throw new Error('createSampler returned null');
    g.samplerParameteri(s, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.samplerParameteri(s, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.samplerParameteri(s, g.TEXTURE_WRAP_S, wrap);
    g.samplerParameteri(s, g.TEXTURE_WRAP_T, wrap);
    return s;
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
    const t: Target = {
      fbo, width: w, height: h,
      color: texture(g, g.RGBA8, w, h),
      idDepth: texture(g, g.RG32UI, w, h),
      depth: texture(g, g.DEPTH_COMPONENT24, w, h),
    };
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
    if (n <= instanceCapacity && instanceBuffer) return;
    const cap = instanceCapacityFor(n);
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

  /** The vertex layout's attributes on the bound vertex array, reading the bound ARRAY_BUFFER. */
  function vertexAttributes(g: WebGL2RenderingContext, layout: MeshLayout): void {
    g.enableVertexAttribArray(LOC.position);
    g.enableVertexAttribArray(LOC.uv);
    if (layout === 'pms1') {
      // u16 x4 position (the fourth unused), u16 x2 uv and u8 x4 colour, all normalised; decode is applied in the shader.
      g.vertexAttribPointer(LOC.position, 4, g.UNSIGNED_SHORT, true, 24, 0);
      g.vertexAttribPointer(LOC.uv, 2, g.UNSIGNED_SHORT, true, 24, 16);
      g.enableVertexAttribArray(LOC.tint);
      g.vertexAttribPointer(LOC.tint, 4, g.UNSIGNED_BYTE, true, 24, 20);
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
      return { layout: c.layout, vbo, lods, decode: c.decode, bytes };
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

  /** Points the bound vertex array's instance attributes at instance `first` of the shared instance buffer. */
  function bindInstances(g: WebGL2RenderingContext, first: number): void {
    const base = first * INSTANCE_BYTES;
    g.bindBuffer(g.ARRAY_BUFFER, instanceBuffer!);
    for (let c = 0; c < 4; c++) g.vertexAttribPointer(LOC.model + c, 4, g.FLOAT, false, INSTANCE_BYTES, base + c * 16);
    g.vertexAttribIPointer(LOC.entity, 1, g.UNSIGNED_INT, INSTANCE_BYTES, base + 64);
    g.vertexAttribPointer(LOC.color, 4, g.UNSIGNED_BYTE, true, INSTANCE_BYTES, base + 68);
  }

  /** Draws the frame with `programs` into the bound framebuffer, which the caller has cleared and sized to `w` x `h`. */
  function draw(g: WebGL2RenderingContext, f: FrameRequest, programs: Programs, w: number, h: number): void {
    const v = world.view();
    const plan = planDraw(v, f, (id) => meshEntry(meshes.get(id)), (id) => materialEntry(materials.get(id), textures));
    ensureInstances(g, plan.instances);
    const bytes = packInstances(v, plan, staging);
    if (bytes > 0) {
      g.bindBuffer(g.ARRAY_BUFFER, instanceBuffer!);
      g.bufferSubData(g.ARRAY_BUFFER, 0, new Uint8Array(staging), 0, bytes);
    }
    g.viewport(0, 0, w, h);
    // Of the debug outputs only a stored role is drawn yet (boundary-v2-drawing); the lit ones draw the colour.
    const role = f.debugOutput?.kind === 'role' ? TEXTURE_ROLES.indexOf(f.debugOutput.role) : -1;
    for (const layout of LAYOUTS) {
      const p = programs[layout];
      g.useProgram(p.program);
      g.uniformMatrix4fv(p.view, false, f.view);
      g.uniformMatrix4fv(p.projection, false, f.projection);
      g.uniform1i(p.role, role);
    }
    const srgbOf = (id: number): boolean | undefined => textures.get(id)?.srgb;
    let current: Program | undefined;
    let boundVao: WebGLVertexArrayObject | undefined;
    unitTexture.fill(undefined);
    unitSampler.fill(undefined);
    const buffer = instanceBuffer!;
    let triangles = 0;
    for (const c of plan.groups) {
      const m = c.mesh;
      const p = programs[m.layout];
      if (p !== current) {
        g.useProgram(p.program);
        current = p;
      }
      if (m.layout === 'pms1') {
        const d = m.decode;
        g.uniform3f(p.positionOffset, d.positionOffset[0], d.positionOffset[1], d.positionOffset[2]);
        g.uniform3f(p.positionScale, d.positionScale[0], d.positionScale[1], d.positionScale[2]);
        g.uniform4f(p.uvDecode, d.uvOffset[0], d.uvOffset[1], d.uvScale[0], d.uvScale[1]);
      }
      const mat = c.material;
      g.uniform4f(p.uvTransform, mat.uv[0], mat.uv[1], mat.uv[2], mat.uv[3]);
      g.uniform1ui(p.flags, materialFlags(mat, srgbOf));
      const s = mat.wrap === 'repeat' ? repeatSampler! : clampSampler!;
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
      if (lod.pointed?.buffer !== buffer || lod.pointed.first !== c.first) {
        bindInstances(g, c.first);
        lod.pointed = { buffer, first: c.first };
      }
      if (count > 0) g.drawElementsInstanced(g.TRIANGLES, count, lod.type, from * lod.indexBytes, c.rows.length);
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

  /** Deletes every GL object this backend created and forgets its resources. Safe on a lost context. */
  function releaseAll(g: WebGL2RenderingContext | undefined): void {
    if (g) {
      for (const m of meshes.values()) deleteMesh(g, m);
      for (const t of textures.values()) g.deleteTexture(t.texture);
      if (target) deleteTarget(g, target);
      if (instanceBuffer) g.deleteBuffer(instanceBuffer);
      for (const p of linked) g.deleteProgram(p);
      if (repeatSampler) g.deleteSampler(repeatSampler);
      if (clampSampler) g.deleteSampler(clampSampler);
      if (blank) g.deleteTexture(blank);
    }
    meshes.clear();
    materials.clear();
    textures.clear();
    target = undefined;
    instanceBuffer = undefined;
    instanceCapacity = 0;
    staging = new ArrayBuffer(0);
    linked = [];
    capturePrograms = undefined;
    presentPrograms = undefined;
    repeatSampler = undefined;
    clampSampler = undefined;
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
    const checked = ledger.check(b, { mesh: meshes.keys(), material: materials.keys(), texture: textures.keys() }, { maxTextureSize, textureTargets });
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
      // A life starts here: what an earlier, failed init linked does not count.
      programsLinked = 0;
      drew = false;
      const unavailable = (detail: string): InitResult => ({ ok: false, reason: 'api-unavailable', detail });
      if (o.api !== 'webgl2') return unavailable(`the WebGL2 backend draws api 'webgl2' only, not '${o.api}'`);
      if (!o.canvas) return unavailable('no canvas was given, so there is no WebGL2 context to draw with');
      if (!(o.width > 0 && o.height > 0)) return { ok: false, reason: 'init-failed', detail: 'width and height must be positive' };
      let g: WebGL2RenderingContext | null;
      try {
        g = o.canvas.getContext('webgl2', {
          alpha: true, antialias: false, depth: true, stencil: false, premultipliedAlpha: false,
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
        capturePrograms = programsFor(g, CAPTURE_FRAGMENT_SHADER);
        presentPrograms = programsFor(g, PRESENT_FRAGMENT_SHADER);
        repeatSampler = sampler(g, g.REPEAT);
        clampSampler = sampler(g, g.CLAMP_TO_EDGE);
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
      const dbg = g.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null;
      const info: ExecutorInfo = {
        executor: 'poof', api: 'webgl2',
        adapter: typeof renderer === 'string' && renderer !== '' ? renderer : 'webgl2',
        // No anisotropy is applied yet (boundary-v2-drawing): the device's limit is read when lit drawing lands.
        features: [...FEATURES], textureTargets: [...textureTargets], maxTextureSize, maxAnisotropy: 1,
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
      return world.apply(b);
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
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      fixedState(g);
      g.clearColor(0, 0, 0, 1);
      g.clearDepth(1);
      g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      let threw: string | undefined;
      try {
        draw(g, f, presentPrograms!, w, h);
      } catch (e) {
        threw = `render threw: ${message(e)}`;
      }
      // The frame's one error check, after the draw (also when the draw threw, so the flag is left clean).
      const error = glError(g);
      if (threw !== undefined) return notDrawn(f.frame, threw);
      const l2 = lostNow(g);
      if (l2) return notDrawn(f.frame, l2);
      if (error !== undefined) return notDrawn(f.frame, `${error} while drawing to the canvas`);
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
      const t = captureTarget(g, w, h);
      g.bindFramebuffer(g.FRAMEBUFFER, t.fbo);
      fixedState(g);
      g.clearBufferfv(g.COLOR, 0, [0, 0, 0, 1]);
      g.clearBufferuiv(g.COLOR, 1, [0, DEPTH_ONE_BITS, 0, 0]);
      g.clearBufferfv(g.DEPTH, 0, [1]);
      let c: Capture;
      try {
        draw(g, f, capturePrograms!, w, h);
        g.bindFramebuffer(g.FRAMEBUFFER, null);
        c = readBack(g, t);
      } catch (e) {
        g.bindFramebuffer(g.FRAMEBUFFER, null);
        glError(g); // leave the flag clean for the next operation
        throw e;
      }
      // The capture's one error check, after the draw and the readback: an error means the pixels are not a measurement.
      const error = glError(g);
      const l2 = lostNow(g);
      if (l2) throw new Error(`capture failed: ${l2}`);
      if (error !== undefined) throw new Error(`capture failed: ${error} while drawing`);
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
        // One pass: a capture writes colour and entity ids together, and there is no shadow pass yet.
        passes: drew ? { colour: { drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances } } : {},
        pipelines: programsLinked,
        resourceBytes: {
          meshGpu,
          meshCpu: 0, // mesh data is uploaded and not kept
          textureGpu,
          textureCpu: 0, // texture levels are uploaded and not kept
          instanceGpu: instanceCapacity * INSTANCE_BYTES,
          instanceCpu: staging.byteLength,
          worldCpu: world.byteLength(),
          presentTargetsGpu: c.width * c.height * PRESENT_DEPTH_BYTES_PER_PIXEL, // an estimate: see PRESENT_DEPTH_BYTES_PER_PIXEL
          captureTargetsGpu: target ? target.width * target.height * CAPTURE_BYTES_PER_PIXEL : 0,
        },
        appliedRevision: world.revision(), appliedResourceSeq: ledger.seq(),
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
      drew = false;
      programsLinked = 0;
    },
  };
}
