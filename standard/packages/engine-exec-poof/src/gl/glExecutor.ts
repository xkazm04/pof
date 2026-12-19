/**
 * Poof's WebGL2 backend. Opaque flat-coloured triangles, instanced by (mesh, material): per-instance model matrix,
 * colour and entity id are instance attributes, so each group is one draw call.
 *
 * `render` draws colour only into the canvas's default framebuffer (the context has a depth buffer and no
 * antialiasing), at `f.viewport` size: the canvas backing store is resized first when it differs. `capture` draws
 * into an offscreen framebuffer, created on the first capture: colour 0 RGBA8 (the picture), colour 1 RG32UI
 * (entity id, and the window depth's float bits), plus a DEPTH_COMPONENT24 texture for the depth test. WebGL2
 * cannot read a depth attachment back, so depth travels through colour 1. RGBA8 and RG32UI are colour-renderable
 * in core WebGL2, and RGBA_INTEGER / UNSIGNED_INT is the read format every implementation accepts for an
 * unsigned-integer buffer, so no extension is needed (SwiftShader included).
 *
 * A null GL object or a GL error while building a resource batch fails the batch, and nothing changes. A lost
 * context is remembered: the backend stays lost until `destroy`, even if the browser restores the context.
 *
 * Boundary version 2, phase 1a drawing (`boundary-v1-drawing`, until its own task): float positions from
 * `positionsOf` are uploaded, LOD 0 only, its indices widened to 32 bits; a row draws its part's index range;
 * `createTexture` answers `failed`; colour is the material's base colour, flat.
 */
import type {
  Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld, ResourceBatch, ResourceResult,
} from '@pof-std/engine-render3d';
import { BUSY_DETAIL, createResourceLedger, notInitialised, planDraw, positionsOf, stageResources } from '@pof-std/engine-render3d';
import { INSTANCE_BYTES, NO_TEXTURES, instanceCapacityFor, materialEntry, mul, packInstances, type FlatMaterial } from '../drawGroups.ts';
import { FRAGMENT_SHADER, LOC, PRESENT_FRAGMENT_SHADER, VERTEX_SHADER } from './shaders.ts';

const FEATURES = ['opaque-triangles', 'flat-color', 'instanced', 'no-transparency', 'boundary-v1-drawing'];
/** Bytes per pixel of the three capture attachments: RGBA8 + RG32UI + DEPTH_COMPONENT24 (stored as 4). */
const CAPTURE_BYTES_PER_PIXEL = 4 + 8 + 4;
/** Bytes per pixel of the canvas's own 24-bit depth buffer (stored as 4). */
const PRESENT_DEPTH_BYTES_PER_PIXEL = 4;
/** float bits of 1.0: the cleared depth. */
const DEPTH_ONE_BITS = 0x3f800000;
const LOST = 'the WebGL2 context is lost';

/** LOD 0 of a mesh on the GPU; `parts` (first, count pairs) stays on the CPU to choose each draw's index range. */
interface GlMesh { vao: WebGLVertexArrayObject; vbo: WebGLBuffer; ibo: WebGLBuffer; parts: Uint32Array; bytes: number }
interface Target { fbo: WebGLFramebuffer; color: WebGLTexture; idDepth: WebGLTexture; depth: WebGLTexture; width: number; height: number }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number }
interface Program { program: WebGLProgram; viewProj: WebGLUniformLocation | null }

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function createGlExecutor(world: RenderWorld): Executor {
  let gl: WebGL2RenderingContext | undefined;
  let canvas: HTMLCanvasElement | OffscreenCanvas | undefined;
  let captureProgram: Program | undefined;
  let presentProgram: Program | undefined;
  let instanceBuffer: WebGLBuffer | undefined;
  let instanceCapacity = 0; // instances the GPU buffer and the CPU staging hold
  let staging = new ArrayBuffer(0);
  let target: Target | undefined;
  let width = 1;
  let height = 1;
  let lost: string | undefined;
  let lastRenderError: { frame: number; message: string } | undefined;
  let maxTextureSize = 0;
  let applying = false;
  const meshes = new Map<number, GlMesh>();
  const materials = new Map<number, FlatMaterial>();
  /** Never filled while textures are not supported; the presence rule reads it. */
  const textures = new Map<number, never>();
  let ledger = createResourceLedger();
  let last: Pass = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
  const viewProj = new Float32Array(16);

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

  function link(g: WebGL2RenderingContext, fragment: string): Program {
    const vs = compile(g, g.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(g, g.FRAGMENT_SHADER, fragment);
    const p = g.createProgram();
    if (!p) throw new Error('createProgram returned null');
    g.attachShader(p, vs);
    g.attachShader(p, fs);
    g.linkProgram(p);
    g.deleteShader(vs);
    g.deleteShader(fs);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) {
      const log = g.getProgramInfoLog(p) ?? '';
      g.deleteProgram(p);
      throw new Error(`program link failed: ${log}`);
    }
    return { program: p, viewProj: g.getUniformLocation(p, 'u_viewProj') };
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
    g.deleteVertexArray(m.vao);
    g.deleteBuffer(m.vbo);
    g.deleteBuffer(m.ibo);
  }

  /** Drops errors left by earlier calls, so the next getError speaks for what follows. Bounded. */
  function drainErrors(g: WebGL2RenderingContext): void {
    for (let i = 0; i < 16 && g.getError() !== g.NO_ERROR; i++);
  }

  function createMesh(g: WebGL2RenderingContext, positions: Float32Array, indices: Uint32Array, parts: Uint32Array): GlMesh {
    const vao = g.createVertexArray();
    const vbo = g.createBuffer();
    const ibo = g.createBuffer();
    if (!vao || !vbo || !ibo) {
      if (vao) g.deleteVertexArray(vao);
      if (vbo) g.deleteBuffer(vbo);
      if (ibo) g.deleteBuffer(ibo);
      throw new Error('GL object creation returned null');
    }
    const m: GlMesh = { vao, vbo, ibo, parts, bytes: positions.byteLength + indices.byteLength };
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, vbo);
    g.bufferData(g.ARRAY_BUFFER, positions, g.STATIC_DRAW);
    g.enableVertexAttribArray(LOC.position);
    g.vertexAttribPointer(LOC.position, 3, g.FLOAT, false, 12, 0);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, ibo);
    g.bufferData(g.ELEMENT_ARRAY_BUFFER, indices, g.STATIC_DRAW);
    for (let c = 0; c < 4; c++) {
      g.enableVertexAttribArray(LOC.model + c);
      g.vertexAttribDivisor(LOC.model + c, 1);
    }
    g.enableVertexAttribArray(LOC.color);
    g.vertexAttribDivisor(LOC.color, 1);
    g.enableVertexAttribArray(LOC.entity);
    g.vertexAttribDivisor(LOC.entity, 1);
    g.bindVertexArray(null);
    const error = g.getError();
    if (error !== g.NO_ERROR) {
      deleteMesh(g, m);
      throw new Error(`GL error 0x${error.toString(16)} while uploading the mesh`);
    }
    return m;
  }

  /** Points the mesh's instance attributes at instance `first` of the shared instance buffer. */
  function bindInstances(g: WebGL2RenderingContext, first: number): void {
    const base = first * INSTANCE_BYTES;
    g.bindBuffer(g.ARRAY_BUFFER, instanceBuffer!);
    for (let c = 0; c < 4; c++) g.vertexAttribPointer(LOC.model + c, 4, g.FLOAT, false, INSTANCE_BYTES, base + c * 16);
    g.vertexAttribIPointer(LOC.entity, 1, g.UNSIGNED_INT, INSTANCE_BYTES, base + 64);
    g.vertexAttribPointer(LOC.color, 4, g.UNSIGNED_BYTE, true, INSTANCE_BYTES, base + 68);
  }

  /** Draws the frame with `p` into the bound framebuffer, which the caller has cleared and sized to `w` x `h`. */
  function draw(g: WebGL2RenderingContext, f: FrameRequest, p: Program, w: number, h: number): void {
    // Group the drawable rows by (mesh, material), fill the staging copy and upload it once.
    const v = world.view();
    const plan = planDraw(v, f, (id) => {
      const m = meshes.get(id);
      return m && { mesh: m, lods: 1, parts: m.parts.length / 2 };
    }, (id) => materialEntry(materials.get(id), textures));
    ensureInstances(g, plan.instances);
    const bytes = packInstances(v, plan, staging);
    if (bytes > 0) {
      g.bindBuffer(g.ARRAY_BUFFER, instanceBuffer!);
      g.bufferSubData(g.ARRAY_BUFFER, 0, new Uint8Array(staging), 0, bytes);
    }
    mul(viewProj, f.projection, f.view);
    g.viewport(0, 0, w, h);
    g.useProgram(p.program);
    g.uniformMatrix4fv(p.viewProj, false, viewProj);
    let triangles = 0;
    for (const c of plan.groups) {
      const first = c.mesh.parts[c.part * 2];
      const count = c.mesh.parts[c.part * 2 + 1];
      g.bindVertexArray(c.mesh.vao);
      bindInstances(g, c.first);
      g.drawElementsInstanced(g.TRIANGLES, count, g.UNSIGNED_INT, first * 4, c.rows.length);
      triangles += (count / 3) * c.rows.length;
    }
    g.bindVertexArray(null);
    last = { drawCalls: plan.groups.length, triangles, instances: plan.instances, skipped: plan.skipped, ignored: plan.ignored };
  }

  function fixedState(g: WebGL2RenderingContext): void {
    g.disable(g.BLEND);
    g.disable(g.DITHER);
    g.disable(g.CULL_FACE);
    g.disable(g.SCISSOR_TEST);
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
      if (target) deleteTarget(g, target);
      if (instanceBuffer) g.deleteBuffer(instanceBuffer);
      if (captureProgram) g.deleteProgram(captureProgram.program);
      if (presentProgram) g.deleteProgram(presentProgram.program);
    }
    meshes.clear();
    materials.clear();
    target = undefined;
    instanceBuffer = undefined;
    instanceCapacity = 0;
    staging = new ArrayBuffer(0);
    captureProgram = undefined;
    presentProgram = undefined;
  }

  const sizeOf = (f: FrameRequest): [number, number] => [
    f.viewport.width > 0 ? f.viewport.width : width, f.viewport.height > 0 ? f.viewport.height : height,
  ];

  /** Answers drawn: false and remembers why, for frame `frame`. */
  const notDrawn = (frame: number, why: string): { drawn: boolean } => {
    lastRenderError = { frame, message: why };
    return { drawn: false };
  };

  function apply(g: WebGL2RenderingContext, b: ResourceBatch): ResourceResult {
    const l = lostNow(g);
    if (l) return { ok: false, reason: 'failed', detail: l };
    // Seq, the command rules and every release are checked before anything is created.
    const checked = ledger.check(b, { mesh: meshes.keys(), material: materials.keys(), texture: textures.keys() }, { maxTextureSize });
    if (!checked.ok) return checked;
    if (checked.commands.some((c) => c.op === 'createTexture')) return { ok: false, reason: 'failed', detail: NO_TEXTURES };
    drainErrors(g);
    const staged = stageResources(checked.commands, { meshes, materials, textures }, {
      createMesh: (c) => createMesh(g, positionsOf(c), Uint32Array.from(c.lods[0].indices), c.lods[0].parts.slice()),
      createMaterial: (c): FlatMaterial => ({ color: [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]], textures: [...c.textures] }),
      createTexture: (): never => {
        throw new Error(NO_TEXTURES);
      },
      destroyMesh: (m) => deleteMesh(g, m),
      destroyMaterial: () => {},
      destroyTexture: () => {},
    });
    if (!staged.ok) return { ok: false, reason: 'failed', detail: lostNow(g) ?? staged.detail };
    const l2 = lostNow(g);
    if (l2) {
      staged.staged.abort();
      return { ok: false, reason: 'failed', detail: l2 };
    }
    staged.staged.commit();
    ledger.commit(b);
    return { ok: true, seq: ledger.seq() };
  }

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      if (gl) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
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
      try {
        if ((g.getParameter(g.MAX_DRAW_BUFFERS) as number) < 2 || (g.getParameter(g.MAX_COLOR_ATTACHMENTS) as number) < 2) {
          throw new Error('WebGL2 context lacks two draw buffers (MAX_DRAW_BUFFERS / MAX_COLOR_ATTACHMENTS < 2)');
        }
        width = o.width;
        height = o.height;
        maxTextureSize = g.getParameter(g.MAX_TEXTURE_SIZE) as number;
        captureProgram = link(g, FRAGMENT_SHADER);
        presentProgram = link(g, PRESENT_FRAGMENT_SHADER);
        ensureInstances(g, 0);
      } catch (e) {
        releaseAll(g);
        return { ok: false, reason: 'init-failed', detail: message(e) };
      }
      gl = g;
      canvas = o.canvas;
      lost = undefined;
      lastRenderError = undefined;
      applying = false;
      ledger = createResourceLedger();
      const dbg = g.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null;
      const info: ExecutorInfo = {
        executor: 'poof', api: 'webgl2',
        adapter: typeof renderer === 'string' && renderer !== '' ? renderer : 'webgl2',
        features: [...FEATURES], textureTargets: ['rgba8'], maxTextureSize,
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
      const [w, h] = sizeOf(f);
      const c = canvas!;
      if (c.width !== w) c.width = w;
      if (c.height !== h) c.height = h;
      drainErrors(g);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      fixedState(g);
      g.clearColor(0, 0, 0, 1);
      g.clearDepth(1);
      g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      draw(g, f, presentProgram!, w, h);
      const error = g.getError();
      const l2 = lostNow(g);
      if (l2) return notDrawn(f.frame, l2);
      if (error !== g.NO_ERROR) return notDrawn(f.frame, `GL error 0x${error.toString(16)} while drawing to the canvas`);
      lastRenderError = undefined;
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const g = live();
      // On a lost context readPixels writes nothing: never return those zeros as a measurement.
      const l = lostNow(g);
      if (l) throw new Error(`capture failed: ${l}`);
      const [w, h] = sizeOf(f);
      const t = captureTarget(g, w, h);
      g.bindFramebuffer(g.FRAMEBUFFER, t.fbo);
      fixedState(g);
      g.clearBufferfv(g.COLOR, 0, [0, 0, 0, 1]);
      g.clearBufferuiv(g.COLOR, 1, [0, DEPTH_ONE_BITS, 0, 0]);
      g.clearBufferfv(g.DEPTH, 0, [1]);
      draw(g, f, captureProgram!, w, h);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      const c = readBack(g, t);
      const l2 = lostNow(g);
      if (l2) throw new Error(`capture failed: ${l2}`);
      return c;
    },

    stats(): ExecutorStats {
      live();
      let meshGpu = 0;
      for (const m of meshes.values()) meshGpu += m.bytes;
      const c = canvas!;
      return {
        drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances, skippedInstances: last.skipped,
        ignoredHandles: last.ignored,
        resourceBytes: {
          meshGpu,
          meshCpu: 0, // mesh data is uploaded and not kept
          instanceGpu: instanceCapacity * INSTANCE_BYTES,
          instanceCpu: staging.byteLength,
          worldCpu: world.byteLength(),
          presentTargetsGpu: c.width * c.height * PRESENT_DEPTH_BYTES_PER_PIXEL,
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
      releaseAll(gl);
      gl = undefined;
      canvas = undefined;
      last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 };
    },
  };
}
