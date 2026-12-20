/**
 * The neutral reference executor (boundary version 2): opaque triangles drawn on the CPU. It is the reference the GPU
 * executors are compared with on entity ids and depth, so it follows the shared rules exactly: `createResourceLedger`
 * for resource batches, `planDraw` for what a frame draws (LOD, part, presence, ignored handles) in the plan's group
 * order, the depth test as float32 with "nearer wins" and the top-left fill rule (see `raster.ts`).
 *
 * Vertex stage: per vertex, `world = model * local` in float64 rounded to float32 (`Math.fround`, as a GPU holds
 * it), then `clip = projection * view * world` in float64, so two vertices with equal float32 world positions get
 * identical clip positions. A triangle whose three vertices are outside one clip plane is dropped, the rest are
 * clipped against the near plane only (`clip.ts`, before the divide), a triangle that is clockwise on screen is
 * culled, and a pixel whose depth (z / w, interpolated linearly in screen space, float32) is not below 1 is not written.
 *
 * Colour: the reference holds no texels. A drawn pixel's colour is the material's `baseColor` factor bytes as they
 * are (RGBA); it does not model texture sampling, vertex colour or any lighting. With `frame.debugRole` set the colour
 * is 255, 0, 255 where the material has no texture in that role, and 0, 0, 0 where it has one (the texel is unknown
 * to the reference). `createTexture` is accepted when it meets `commandViolation`, for every texture target; only the
 * id, the size and the sum of the level byte lengths are kept, never the bytes.
 *
 * It has no presentation surface: `render` rasterises colour (with a depth buffer) into an internal buffer of the
 * viewport size, presents nothing (a canvas given at init only has its backing store resized to the viewport), and answers `{ drawn: true }`. `capture` draws colour, ids and depth into a
 * separate target created on the first capture. A viewport side that is not an integer in 1..`maxTextureSize` is
 * refused as the contract says. It has no GPU; `forceLoss` marks it lost so the loss rules can be exercised on the reference too.
 *
 * Speed: the per-triangle path allocates nothing (scratch typed arrays are reused across triangles and frames), and
 * each mesh's positions are decoded once when it is created.
 */
import {
  BUSY_DETAIL, DEFAULT_EXECUTOR_CAPACITY, TEXTURE_ROLES, TEXTURE_TARGETS, createRenderWorld, createResourceLedger, materialReady, notInitialised,
  planDraw, positionsOf, stageResources,
} from '@pof-std/engine-render3d';
import type {
  Capture, Executor, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld, ResourceBatch, ResourceLedger, ResourceResult,
  Rgba,
} from '@pof-std/engine-render3d';
import { clipTriangle } from './clip.ts';
import { clearTarget, createTarget, drawTriangle } from './raster.ts';
import type { Target } from './raster.ts';

const FEATURES = ['opaque-triangles', 'flat-color', 'near-clip', 'back-face-cull', 'no-textures'];
/**
 * The reference has no device limit; it takes WebGPU's guaranteed `maxTextureDimension2D`, so it never accepts a
 * texture side a conforming device may refuse. The viewport limit is the same number.
 */
const MAX_TEXTURE_SIZE = 8192;
const LOST = 'the cpu executor is lost (forceLoss)';
const NO_ROLE_COLOR: Rgba = [255, 0, 255, 255];
const TEXTURED_ROLE_COLOR: Rgba = [0, 0, 0, 255];

interface Lod { indices: Uint32Array; parts: Uint32Array }
/** Decoded positions once, every LOD, and the bytes the mesh held when it was created. */
interface Mesh { positions: Float32Array; lods: Lod[]; bytes: number }
interface Material { color: Rgba; textures: readonly number[] }
/** Only what accounting needs: the reference keeps no texels. */
interface Texture { bytes: number }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number }

/** Reused across triangles, rows and frames; grown only when a mesh has more vertices than any before. */
interface Scratch {
  cx: Float64Array; cy: Float64Array; cz: Float64Array; cw: Float64Array;
  px: Float64Array; py: Float64Array; pz: Float64Array;
  code: Uint8Array;
  tri: Float64Array;
  clipped: Float64Array;
}

interface State {
  world: RenderWorld;
  ledger: ResourceLedger;
  meshes: Map<number, Mesh>;
  materials: Map<number, Material>;
  textures: Map<number, Texture>;
  scratch: Scratch;
  width: number;
  height: number;
  present?: Target;
  capture?: Target;
  last: Pass;
  /** The canvas given at init, if any: `render` only sizes its backing store, it never draws to it. */
  canvas?: HTMLCanvasElement | OffscreenCanvas;
  lost: boolean;
  applying: boolean;
  lastRenderError?: { frame: number; message: string };
}

function makeScratch(n: number): Scratch {
  return {
    cx: new Float64Array(n), cy: new Float64Array(n), cz: new Float64Array(n), cw: new Float64Array(n),
    px: new Float64Array(n), py: new Float64Array(n), pz: new Float64Array(n), code: new Uint8Array(n),
    tri: new Float64Array(12), clipped: new Float64Array(24),
  };
}

/** Outside-plane bits of a clip vertex; bit 16 (z < 0) is the near plane, which is clipped rather than dropped. */
const NEAR = 16;
const MIN_W = 1e-9;

/**
 * The contract's viewport rule, as every executor applies it: each side an integer in 1..`MAX_TEXTURE_SIZE`. The
 * message for a viewport the executor refuses, or undefined for a valid one. A fractional side is refused too: the
 * reference used to rasterise it with a fractional width, where the GPU executors refuse.
 */
function viewportError(f: FrameRequest): string | undefined {
  const { width, height } = f.viewport;
  const ok = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= MAX_TEXTURE_SIZE;
  return ok(width) && ok(height) ? undefined : `viewport ${width}x${height} is outside 1..${MAX_TEXTURE_SIZE}`;
}

export function createCpuExecutor(): Executor {
  let s: State | undefined;

  const live = (): State => {
    if (!s) throw notInitialised();
    return s;
  };

  /** Draws the frame into `target` (resized to the viewport first); returns the target drawn. The viewport is valid. */
  function draw(st: State, f: FrameRequest, target: Target | undefined, withIds: boolean): Target {
    const w = f.viewport.width;
    const h = f.viewport.height;
    const t = target && target.width === w && target.height === h ? target : createTarget(w, h, withIds);
    if (t === target) clearTarget(t);

    const v = st.world.view();
    const plan = planDraw(v, f, (id) => {
      const m = st.meshes.get(id);
      return m && { mesh: m, lods: m.lods.length, parts: m.lods[0].parts.length / 2 };
    }, (id) => {
      const m = st.materials.get(id);
      return m && { material: m, ready: materialReady(m.textures, st.textures) };
    });
    const role = f.debugRole === undefined ? -1 : TEXTURE_ROLES.indexOf(f.debugRole);
    // clip = projection * view * world, column-major, float64.
    const pv = mul(f.projection, f.view);
    const m = v.transforms;
    let triangles = 0;
    for (const g of plan.groups) {
      const mesh = g.mesh;
      const lod = mesh.lods[g.lod];
      const count = mesh.positions.length / 3;
      if (st.scratch.cx.length < count) st.scratch = makeScratch(count);
      const sc = st.scratch;
      const color: Rgba = role < 0 ? g.material.color : g.material.textures[role] !== 0 ? TEXTURED_ROLE_COLOR : NO_ROLE_COLOR;
      const partFirst = lod.parts[g.part * 2];
      const partCount = lod.parts[g.part * 2 + 1];
      for (const r of g.rows) {
        const o = r * 16;
        const m0 = m[o], m1 = m[o + 1], m2 = m[o + 2], m4 = m[o + 4], m5 = m[o + 5], m6 = m[o + 6];
        const m8 = m[o + 8], m9 = m[o + 9], m10 = m[o + 10], m12 = m[o + 12], m13 = m[o + 13], m14 = m[o + 14];
        const p0 = pv[0], p1 = pv[1], p2 = pv[2], p3 = pv[3], p4 = pv[4], p5 = pv[5], p6 = pv[6], p7 = pv[7];
        const p8 = pv[8], p9 = pv[9], p10 = pv[10], p11 = pv[11], p12 = pv[12], p13 = pv[13], p14 = pv[14], p15 = pv[15];
        const pos = mesh.positions;
        for (let i = 0; i < count; i++) {
          const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
          const wx = Math.fround(m0 * x + m4 * y + m8 * z + m12);
          const wy = Math.fround(m1 * x + m5 * y + m9 * z + m13);
          const wz = Math.fround(m2 * x + m6 * y + m10 * z + m14);
          const cx = p0 * wx + p4 * wy + p8 * wz + p12;
          const cy = p1 * wx + p5 * wy + p9 * wz + p13;
          const cz = p2 * wx + p6 * wy + p10 * wz + p14;
          const cw = p3 * wx + p7 * wy + p11 * wz + p15;
          sc.cx[i] = cx; sc.cy[i] = cy; sc.cz[i] = cz; sc.cw[i] = cw;
          let code = (cx < -cw ? 1 : 0) | (cx > cw ? 2 : 0) | (cy < -cw ? 4 : 0) | (cy > cw ? 8 : 0) | (cz < 0 ? NEAR : 0) | (cz > cw ? 32 : 0);
          if (cw > MIN_W) {
            sc.px[i] = (cx / cw * 0.5 + 0.5) * t.width;
            sc.py[i] = (1 - (cy / cw * 0.5 + 0.5)) * t.height;
            sc.pz[i] = cz / cw;
          } else {
            code |= NEAR; // no usable divide: the clip path decides
          }
          sc.code[i] = code;
        }
        const indices = lod.indices;
        const end = partFirst + partCount;
        for (let k = partFirst; k + 2 < end; k += 3) {
          const a = indices[k], b = indices[k + 1], c = indices[k + 2];
          const ca = sc.code[a], cb = sc.code[b], cc = sc.code[c];
          if ((ca & cb & cc & ~NEAR) !== 0) continue; // all outside one of x, y or the far plane
          if (((ca | cb | cc) & NEAR) === 0) {
            drawTriangle(t, sc.px[a], sc.py[a], sc.pz[a], sc.px[b], sc.py[b], sc.pz[b], sc.px[c], sc.py[c], sc.pz[c], color, v.entityIds[r], true);
            continue;
          }
          if ((ca & cb & cc & NEAR) !== 0) continue; // all behind the near plane
          const tri = sc.tri;
          tri[0] = sc.cx[a]; tri[1] = sc.cy[a]; tri[2] = sc.cz[a]; tri[3] = sc.cw[a];
          tri[4] = sc.cx[b]; tri[5] = sc.cy[b]; tri[6] = sc.cz[b]; tri[7] = sc.cw[b];
          tri[8] = sc.cx[c]; tri[9] = sc.cy[c]; tri[10] = sc.cz[c]; tri[11] = sc.cw[c];
          const n = clipTriangle(tri, sc.clipped);
          const q = sc.clipped;
          for (let j = 0; j < n; j++) {
            const e = j * 12;
            if (!(q[e + 3] > MIN_W && q[e + 7] > MIN_W && q[e + 11] > MIN_W)) continue;
            drawTriangle(
              t,
              (q[e] / q[e + 3] * 0.5 + 0.5) * t.width, (1 - (q[e + 1] / q[e + 3] * 0.5 + 0.5)) * t.height, q[e + 2] / q[e + 3],
              (q[e + 4] / q[e + 7] * 0.5 + 0.5) * t.width, (1 - (q[e + 5] / q[e + 7] * 0.5 + 0.5)) * t.height, q[e + 6] / q[e + 7],
              (q[e + 8] / q[e + 11] * 0.5 + 0.5) * t.width, (1 - (q[e + 9] / q[e + 11] * 0.5 + 0.5)) * t.height, q[e + 10] / q[e + 11],
              color, v.entityIds[r], true,
            );
          }
        }
        triangles += partCount / 3;
      }
    }
    st.last = { drawCalls: plan.groups.length, triangles, instances: plan.instances, skipped: plan.skipped, ignored: plan.ignored };
    return t;
  }

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      if (s) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      if (o.api !== 'cpu') return { ok: false, reason: 'api-unavailable', detail: `the cpu executor draws api 'cpu' only, not '${o.api}'` };
      if (!(o.width > 0 && o.height > 0)) return { ok: false, reason: 'init-failed', detail: 'width and height must be positive' };
      let world: RenderWorld;
      try {
        world = createRenderWorld(o.capacity ?? DEFAULT_EXECUTOR_CAPACITY);
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `capacity: ${e instanceof Error ? e.message : String(e)}` };
      }
      s = {
        world, ledger: createResourceLedger(), meshes: new Map(), materials: new Map(), textures: new Map(), scratch: makeScratch(0), width: o.width, height: o.height,
        last: { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 }, lost: false, applying: false,
        ...(o.canvas ? { canvas: o.canvas } : {}),
      };
      return {
        ok: true,
        info: { executor: 'cpu', api: 'cpu', adapter: 'cpu-reference', features: [...FEATURES], textureTargets: [...TEXTURE_TARGETS], maxTextureSize: MAX_TEXTURE_SIZE },
      };
    },

    async applyResources(b: ResourceBatch): Promise<ResourceResult> {
      const st = live();
      if (st.applying) return { ok: false, reason: 'busy', detail: BUSY_DETAIL };
      st.applying = true;
      try {
        // Settle one microtask later, so a call made before this one returns sees it pending, as on a GPU executor.
        await Promise.resolve();
        if (st.lost) return { ok: false, reason: 'failed', detail: LOST };
        const checked = st.ledger.check(b, { mesh: st.meshes.keys(), material: st.materials.keys(), texture: st.textures.keys() }, { maxTextureSize: MAX_TEXTURE_SIZE, textureTargets: TEXTURE_TARGETS });
        if (!checked.ok) return checked;
        const staged = stageResources(checked.commands, st, {
          createMesh: (c): Mesh => ({
            positions: positionsOf(c),
            lods: c.lods.map((l) => ({ indices: l.indices instanceof Uint32Array ? l.indices.slice() : Uint32Array.from(l.indices), parts: l.parts.slice() })),
            bytes: c.vertices.byteLength + c.lods.reduce((n, l) => n + l.indices.byteLength, 0),
          }),
          createMaterial: (c): Material => ({ color: [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]], textures: [...c.textures] }),
          createTexture: (c): Texture => ({ bytes: c.levels.reduce((n, l) => n + l.byteLength, 0) }),
          destroyMesh: () => {},
          destroyMaterial: () => {},
          destroyTexture: () => {},
        });
        if (!staged.ok) return { ok: false, reason: 'failed', detail: staged.detail };
        staged.staged.commit();
        st.ledger.commit(b);
        return { ok: true, seq: st.ledger.seq() };
      } finally {
        st.applying = false;
      }
    },

    applyWorld: (b) => live().world.apply(b),

    render(f: FrameRequest) {
      const st = live();
      if (st.lost) {
        st.lastRenderError = { frame: f.frame, message: LOST };
        return { drawn: false };
      }
      const bad = viewportError(f);
      if (bad !== undefined) {
        st.lastRenderError = { frame: f.frame, message: bad };
        return { drawn: false };
      }
      st.present = draw(st, f, st.present, false);
      if (st.canvas && (st.canvas.width !== f.viewport.width || st.canvas.height !== f.viewport.height)) {
        st.canvas.width = f.viewport.width;
        st.canvas.height = f.viewport.height;
      }
      delete st.lastRenderError;
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const st = live();
      if (st.lost) throw new Error(`capture failed: ${LOST}`);
      const bad = viewportError(f);
      if (bad !== undefined) throw new Error(`capture failed: ${bad}`);
      const t = (st.capture = draw(st, f, st.capture, true));
      return {
        width: t.width, height: t.height,
        color: t.color.slice(), entityIds: (t.entityIds as Uint32Array).slice(), depth: t.depth.slice(),
      };
    },

    stats(): ExecutorStats {
      const st = live();
      let meshCpu = 0;
      for (const m of st.meshes.values()) meshCpu += m.bytes;
      // An accounting figure: the reference keeps no texels, only the sizes the bytes would have taken.
      let textureCpu = 0;
      for (const x of st.textures.values()) textureCpu += x.bytes;
      return {
        drawCalls: st.last.drawCalls, triangles: st.last.triangles, instances: st.last.instances, skippedInstances: st.last.skipped,
        ignoredHandles: st.last.ignored,
        // No GPU: the GPU entries are omitted. The render and capture buffers have no named entry.
        resourceBytes: { meshCpu, textureCpu, worldCpu: st.world.byteLength() },
        appliedRevision: st.world.revision(), appliedResourceSeq: st.ledger.seq(),
        ...(st.lastRenderError === undefined ? {} : { lastRenderError: { ...st.lastRenderError } }),
      };
    },

    isLost() {
      return live().lost;
    },

    forceLoss() {
      live().lost = true;
    },

    destroy() {
      s = undefined;
    },
  };
}

/** a * b, column-major 4x4, in float64. */
function mul(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}
