/**
 * Poof's WebGL2 backend. Opaque flat-coloured triangles, instanced by (mesh, material): per-instance model matrix,
 * colour and entity id are instance attributes, so each group is one draw call.
 *
 * Offscreen framebuffer of the viewport size: colour 0 is RGBA8 (the picture), colour 1 is RG32UI (entity id, and
 * the window depth's float bits), plus a DEPTH_COMPONENT24 texture for the depth test. WebGL2 cannot read a depth
 * attachment back, so depth travels through colour 1. RGBA8 and RG32UI are colour-renderable in core WebGL2, and
 * RGBA_INTEGER / UNSIGNED_INT is the read format every implementation accepts for an unsigned-integer buffer, so
 * no extension is needed (SwiftShader included). `render` blits colour 0 to the canvas.
 */
import type {
  Capture, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld, ResourceBatch,
} from '@pof-std/engine-render3d';
import { FRAGMENT_SHADER, LOC, VERTEX_SHADER } from './shaders.ts';

const FEATURES = ['opaque-triangles', 'flat-color', 'instanced', 'no-transparency'];
/** Per instance: model matrix (16 f32), entity id (u32), colour (4 u8). */
const INSTANCE_BYTES = 72;
/** Bytes per pixel of the three attachments: RGBA8 + RG32UI + DEPTH_COMPONENT24 (stored as 4). */
const TARGET_BYTES_PER_PIXEL = 4 + 8 + 4;
/** float bits of 1.0: the cleared depth. */
const DEPTH_ONE_BITS = 0x3f800000;

interface GlMesh { vao: WebGLVertexArrayObject; vbo: WebGLBuffer; ibo: WebGLBuffer; indexCount: number; bytes: number }
interface Target { fbo: WebGLFramebuffer; color: WebGLTexture; idDepth: WebGLTexture; depth: WebGLTexture; width: number; height: number }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number }

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function createGlExecutor(world: RenderWorld): Executor {
  let gl: WebGL2RenderingContext | undefined;
  let program: WebGLProgram | undefined;
  let viewProjLoc: WebGLUniformLocation | null = null;
  let instanceBuffer: WebGLBuffer | undefined;
  let instanceCapacity = 0; // instances the GPU buffer and the CPU staging hold
  let staging = new ArrayBuffer(0);
  let target: Target | undefined;
  let width = 1;
  let height = 1;
  const meshes = new Map<number, GlMesh>();
  const materials = new Map<number, [number, number, number, number]>();
  let resourceSeq = 0;
  let last: Pass = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0 };
  const viewProj = new Float32Array(16);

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

  function link(g: WebGL2RenderingContext): WebGLProgram {
    const vs = compile(g, g.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(g, g.FRAGMENT_SHADER, FRAGMENT_SHADER);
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
    return p;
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

  /** Builds the offscreen target; returns the framebuffer status (FRAMEBUFFER_COMPLETE on success). */
  function makeTarget(g: WebGL2RenderingContext, w: number, h: number): number {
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
    if (target) deleteTarget(g, target);
    target = t;
    return status;
  }

  function ensureInstances(g: WebGL2RenderingContext, n: number): void {
    if (n <= instanceCapacity && instanceBuffer) return;
    const cap = Math.max(64, 1 << Math.ceil(Math.log2(Math.max(n, 1))));
    staging = new ArrayBuffer(cap * INSTANCE_BYTES);
    if (!instanceBuffer) {
      const b = g.createBuffer();
      if (!b) throw new Error('createBuffer returned null');
      instanceBuffer = b;
    }
    g.bindBuffer(g.ARRAY_BUFFER, instanceBuffer);
    g.bufferData(g.ARRAY_BUFFER, cap * INSTANCE_BYTES, g.DYNAMIC_DRAW);
    instanceCapacity = cap;
  }

  function deleteMesh(g: WebGL2RenderingContext, m: GlMesh): void {
    g.deleteVertexArray(m.vao);
    g.deleteBuffer(m.vbo);
    g.deleteBuffer(m.ibo);
  }

  function createMesh(g: WebGL2RenderingContext, positions: Float32Array, indices: Uint32Array): GlMesh {
    const vao = g.createVertexArray();
    const vbo = g.createBuffer();
    const ibo = g.createBuffer();
    if (!vao || !vbo || !ibo) throw new Error('GL object creation returned null');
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
    const indexCount = indices.length - (indices.length % 3);
    return { vao, vbo, ibo, indexCount, bytes: positions.byteLength + indices.byteLength };
  }

  /** Points the mesh's instance attributes at instance `first` of the shared instance buffer. */
  function bindInstances(g: WebGL2RenderingContext, first: number): void {
    const base = first * INSTANCE_BYTES;
    g.bindBuffer(g.ARRAY_BUFFER, instanceBuffer!);
    for (let c = 0; c < 4; c++) g.vertexAttribPointer(LOC.model + c, 4, g.FLOAT, false, INSTANCE_BYTES, base + c * 16);
    g.vertexAttribIPointer(LOC.entity, 1, g.UNSIGNED_INT, INSTANCE_BYTES, base + 64);
    g.vertexAttribPointer(LOC.color, 4, g.UNSIGNED_BYTE, true, INSTANCE_BYTES, base + 68);
  }

  /** The rows to draw: exactly the live handles of the locked list, or every live instance. */
  function rowsOf(f: FrameRequest): number[] {
    const v = world.view();
    if (!f.draw) return Array.from({ length: v.count }, (_, r) => r);
    const rowOf = new Map<number, number>();
    for (let r = 0; r < v.count; r++) rowOf.set(v.handles[r], r);
    const rows: number[] = [];
    for (const h of f.draw.handles) {
      const r = rowOf.get(h);
      if (r !== undefined) rows.push(r);
    }
    return rows;
  }

  /** Draws the frame into the offscreen target. */
  function draw(g: WebGL2RenderingContext, f: FrameRequest): void {
    const w = f.viewport.width > 0 ? f.viewport.width : width;
    const h = f.viewport.height > 0 ? f.viewport.height : height;
    if (!target || target.width !== w || target.height !== h) {
      const status = makeTarget(g, w, h);
      if (status !== g.FRAMEBUFFER_COMPLETE) throw new Error(`offscreen framebuffer incomplete at ${w}x${h}: 0x${status.toString(16)}`);
    }

    // Group the drawable rows by (mesh, material); count the ones whose resources are absent.
    const v = world.view();
    const groups = new Map<GlMesh, Map<number, number[]>>();
    let skipped = 0;
    let total = 0;
    for (const r of rowsOf(f)) {
      const mesh = meshes.get(v.meshes[r]);
      if (!mesh || !materials.has(v.materials[r])) {
        skipped++;
        continue;
      }
      let byMat = groups.get(mesh);
      if (!byMat) groups.set(mesh, (byMat = new Map()));
      const list = byMat.get(v.materials[r]);
      if (list) list.push(r);
      else byMat.set(v.materials[r], [r]);
      total++;
    }

    // Fill the staging copy group by group and upload it once.
    ensureInstances(g, total);
    const f32 = new Float32Array(staging);
    const u32 = new Uint32Array(staging);
    const u8 = new Uint8Array(staging);
    const calls: { mesh: GlMesh; first: number; count: number }[] = [];
    let at = 0;
    for (const [mesh, byMat] of groups) {
      for (const [mat, rows] of byMat) {
        const rgba = materials.get(mat)!;
        calls.push({ mesh, first: at, count: rows.length });
        for (const r of rows) {
          const o = at * (INSTANCE_BYTES / 4);
          f32.set(v.transforms.subarray(r * 16, r * 16 + 16), o);
          u32[o + 16] = v.entityIds[r];
          u8.set(rgba, (o + 17) * 4);
          at++;
        }
      }
    }
    if (total > 0) {
      g.bindBuffer(g.ARRAY_BUFFER, instanceBuffer!);
      g.bufferSubData(g.ARRAY_BUFFER, 0, u8, 0, total * INSTANCE_BYTES);
    }

    mul(viewProj, f.projection, f.view);
    g.bindFramebuffer(g.FRAMEBUFFER, target!.fbo);
    g.viewport(0, 0, w, h);
    g.disable(g.BLEND);
    g.disable(g.DITHER);
    g.disable(g.CULL_FACE);
    g.disable(g.SCISSOR_TEST);
    g.enable(g.DEPTH_TEST);
    g.depthFunc(g.LESS);
    g.depthMask(true);
    g.colorMask(true, true, true, true);
    g.clearBufferfv(g.COLOR, 0, [0, 0, 0, 1]);
    g.clearBufferuiv(g.COLOR, 1, [0, DEPTH_ONE_BITS, 0, 0]);
    g.clearBufferfv(g.DEPTH, 0, [1]);
    g.useProgram(program!);
    g.uniformMatrix4fv(viewProjLoc, false, viewProj);

    let triangles = 0;
    for (const c of calls) {
      g.bindVertexArray(c.mesh.vao);
      bindInstances(g, c.first);
      g.drawElementsInstanced(g.TRIANGLES, c.mesh.indexCount, g.UNSIGNED_INT, 0, c.count);
      triangles += (c.mesh.indexCount / 3) * c.count;
    }
    g.bindVertexArray(null);
    last = { drawCalls: calls.length, triangles, instances: total, skipped };
  }

  function readBack(g: WebGL2RenderingContext): Capture {
    const t = target!;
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

  /** Deletes every GL object this backend created and forgets its resources. */
  function releaseAll(g: WebGL2RenderingContext | undefined): void {
    if (g) {
      for (const m of meshes.values()) deleteMesh(g, m);
      if (target) deleteTarget(g, target);
      if (instanceBuffer) g.deleteBuffer(instanceBuffer);
      if (program) g.deleteProgram(program);
    }
    meshes.clear();
    materials.clear();
    target = undefined;
    instanceBuffer = undefined;
    instanceCapacity = 0;
    staging = new ArrayBuffer(0);
    program = undefined;
    viewProjLoc = null;
  }

  function gpuBytes(): number {
    let n = instanceCapacity * INSTANCE_BYTES;
    for (const m of meshes.values()) n += m.bytes;
    if (target) n += target.width * target.height * TARGET_BYTES_PER_PIXEL;
    return n;
  }

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      const unavailable = (detail: string): InitResult => ({ ok: false, reason: 'api-unavailable', detail });
      if (o.api !== 'webgl2') return unavailable(`the WebGL2 backend draws api 'webgl2' only, not '${o.api}'`);
      if (!o.canvas) return unavailable('no canvas was given, so there is no WebGL2 context to draw with');
      if (!(o.width > 0 && o.height > 0)) return { ok: false, reason: 'init-failed', detail: 'width and height must be positive' };
      let g: WebGL2RenderingContext | null;
      try {
        g = o.canvas.getContext('webgl2', {
          alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: false,
          preserveDrawingBuffer: false, powerPreference: 'high-performance',
        }) as WebGL2RenderingContext | null;
      } catch (e) {
        return unavailable(`asking the canvas for a WebGL2 context threw: ${message(e)}`);
      }
      if (!g) return unavailable('the canvas gave no WebGL2 context');
      try {
        if ((g.getParameter(g.MAX_DRAW_BUFFERS) as number) < 2 || (g.getParameter(g.MAX_COLOR_ATTACHMENTS) as number) < 2) {
          return unavailable('WebGL2 context lacks two draw buffers (MAX_DRAW_BUFFERS / MAX_COLOR_ATTACHMENTS < 2)');
        }
        width = o.width;
        height = o.height;
        const status = makeTarget(g, width, height);
        if (status !== g.FRAMEBUFFER_COMPLETE) {
          releaseAll(g);
          return unavailable(`offscreen framebuffer RGBA8 + RG32UI + DEPTH_COMPONENT24 is incomplete: 0x${status.toString(16)}`);
        }
        program = link(g);
        viewProjLoc = g.getUniformLocation(program, 'u_viewProj');
        ensureInstances(g, 0);
      } catch (e) {
        releaseAll(g);
        return { ok: false, reason: 'init-failed', detail: message(e) };
      }
      gl = g;
      const dbg = g.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null;
      const info: ExecutorInfo = {
        executor: 'poof', api: 'webgl2',
        adapter: typeof renderer === 'string' && renderer !== '' ? renderer : 'webgl2',
        features: [...FEATURES],
      };
      return { ok: true, info };
    },

    async applyResources(b: ResourceBatch) {
      if (b.seq !== resourceSeq + 1) {
        return { ok: false as const, reason: 'seq-gap' as const, detail: `expected seq ${resourceSeq + 1}, got ${b.seq}` };
      }
      const g = gl;
      if (!g) return { ok: false as const, reason: 'failed' as const, detail: 'init has not succeeded' };
      // Validate every release against a shadow of the held ids first, so a refused batch changes nothing.
      const shadow = { mesh: new Set(meshes.keys()), material: new Set(materials.keys()) };
      for (const c of b.commands) {
        if (c.op === 'createMesh') shadow.mesh.add(c.id);
        else if (c.op === 'createMaterial') shadow.material.add(c.id);
        else if (!shadow[c.kind].delete(c.id)) {
          return { ok: false as const, reason: 'unknown-id' as const, detail: `release of ${c.kind} ${c.id}, which is not held` };
        }
      }
      if (g.isContextLost()) return { ok: false as const, reason: 'failed' as const, detail: 'the WebGL2 context is lost' };
      for (const c of b.commands) {
        if (c.op === 'createMesh') {
          const old = meshes.get(c.id);
          if (old) deleteMesh(g, old);
          meshes.set(c.id, createMesh(g, c.positions, c.indices));
        } else if (c.op === 'createMaterial') {
          materials.set(c.id, [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]]);
        } else if (c.kind === 'mesh') {
          deleteMesh(g, meshes.get(c.id)!);
          meshes.delete(c.id);
        } else {
          materials.delete(c.id);
        }
      }
      resourceSeq = b.seq;
      return { ok: true as const, seq: resourceSeq };
    },

    applyWorld: (b) => world.apply(b),

    render(f: FrameRequest) {
      const g = gl;
      if (!g || g.isContextLost()) return { drawn: false };
      draw(g, f);
      const t = target!;
      const cw = g.canvas.width;
      const ch = g.canvas.height;
      g.bindFramebuffer(g.READ_FRAMEBUFFER, t.fbo);
      g.readBuffer(g.COLOR_ATTACHMENT0);
      g.bindFramebuffer(g.DRAW_FRAMEBUFFER, null);
      g.blitFramebuffer(0, 0, t.width, t.height, 0, 0, cw, ch, g.COLOR_BUFFER_BIT, g.NEAREST);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const g = gl;
      if (!g) throw new Error('capture before a successful init');
      // On a lost context readPixels writes nothing: never return those zeros as a measurement.
      if (g.isContextLost()) throw new Error('capture failed: the WebGL2 context is lost');
      draw(g, f);
      return readBack(g);
    },

    stats(): ExecutorStats {
      // The CPU keeps the material colours (4 bytes each) and the instance staging copy; no mesh data.
      return {
        drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances, skippedInstances: last.skipped,
        resourceBytes: { gpu: gpuBytes(), cpu: materials.size * 4 + staging.byteLength },
        appliedRevision: world.revision(), appliedResourceSeq: resourceSeq,
      };
    },

    destroy() {
      releaseAll(gl);
      gl = undefined;
      last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0 };
    },
  };
}

/** out = a * b, column-major 4x4. */
function mul(out: Float32Array, a: ArrayLike<number>, b: ArrayLike<number>): void {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
}
