/**
 * The neutral reference executor (boundary version 3): opaque and masked triangles drawn on the CPU. It is the reference
 * the GPU executors are compared with on entity ids and depth, so it follows the shared rules exactly: `frameViolation`
 * before it draws, `createResourceLedger` for resource batches, `planDraw` for what a frame draws (LOD, part, presence,
 * ignored handles) in the plan's group order, the depth test as float32 with "nearer wins" and the top-left fill rule
 * (see `raster.ts`).
 *
 * Vertex stage: per vertex, `world = model * local` in float64 rounded to float32 (`Math.fround`, as a GPU holds
 * it), then `clip = projection * view * world` in float64, so two vertices with equal float32 world positions get
 * identical clip positions. A triangle whose three vertices are outside one clip plane is dropped, the rest are
 * clipped against the near plane only (`clip.ts`, before the divide), a triangle that is clockwise on screen is
 * culled, and a pixel whose depth (z / w, interpolated linearly in screen space, float32) is not below 1 is not written.
 *
 * Coverage. A `masked` material cuts a pixel whose alpha is below its cutoff, in colour, id and depth alike, so the
 * reference keeps judging ids and depth when masked content arrives. The alpha is the base-colour texture's, at level 0,
 * nearest texel (`pixel.ts`), times the factor's and the row tint's. The reference decodes `rgba8` only: a frame that
 * draws a masked material whose base-colour texture is in a block target is not drawn at all (`render` answers
 * `drawn: false`, `capture` rejects, both naming the texture and its target). The same answer is given when a masked
 * row, a lit row or a lit frame's sky needs what a pixel sees and projection x view has no inverse. It never guesses a
 * coverage.
 *
 * Colour. It stays a geometry reference: it has no production shading, no shadow map, and it filters no texture.
 *  - An unlit frame: a drawn pixel's colour is the material's `baseColor` factor bytes as they are (RGBA) under a white
 *    row tint, and `unlitFragment` of the factor and the tint otherwise. It does not model the base-colour texel or the
 *    vertex colour (`no-textures`).
 *  - A stored-role debug output: 255, 0, 255 where the material has no texture in that role, and 0, 0, 0 where it has
 *    one (the texel is unknown to the reference).
 *  - A lit frame, for the conformance fixtures only: where every shading input of a row is a constant the reference
 *    holds (`litInputsOf`: flat `rgba8` textures, one vertex normal, no shadow block), a pixel's colour is
 *    `litFragment` of `@pof-std/engine-render3d`, so `@pof-std/engine-materials`' arithmetic, at the point the pixel
 *    sees; the lit debug outputs come from the same call. Every other lit pixel is `CPU_UNSHADED` (255, 0, 255): the
 *    reference marks what it cannot shade and never invents a lit colour. Its features say so: `no-shadow-map`,
 *    `no-texture-levels`.
 *  - The background: a pixel nothing covers shows `background` of the boundary package, the sky in a lit frame with no
 *    debug output and black otherwise.
 * `createTexture` is accepted when it meets `commandViolation`, for every texture target; see `held.ts` for the little
 * that is kept of it.
 *
 * It has no presentation surface: `render` rasterises colour (with a depth buffer) into an internal buffer of the
 * viewport size, presents nothing (a canvas given at init only has its backing store resized to the viewport), and answers `{ drawn: true }`. `capture` draws colour, ids and depth into a
 * separate target created on the first capture. It has no GPU; `forceLoss` marks it lost so the loss rules can be exercised on the reference too.
 *
 * Skinning (`skin.ts`). It has the capability: it takes `skin1` meshes and `applyPoses`, under the shared pose rules
 * (`createPoseTable`). A posed row's vertices are skinned in the row's object space by the boundary's own arithmetic,
 * rounded to float32, and then go through the vertex stage above unchanged, so the one pass it draws (colour, ids and
 * depth together) is skinned; it has no shadow pass to skin. In a lit frame a posed row is shaded when its posed normal
 * (and tangent, where the material reads one) is still one value over the row, as for any fixture. A destroyed row's
 * pose is dropped with it.
 *
 * Speed: the per-triangle path of a row without a pixel rule allocates nothing (scratch typed arrays are reused across
 * triangles and frames), and each mesh's positions are decoded once when it is created.
 */
import {
  BUSY_DETAIL, DEFAULT_EXECUTOR_CAPACITY, LIGHT_BYTES, NO_SHADOW_MAP, NO_TEXTURE_LEVELS, TEXTURE_ROLES, TEXTURE_TARGETS, TINT_BYTES, createPoseTable, createRenderWorld, createResourceLedger,
  background, frameViolation, materialReady, multiply64, needsTangent, notInitialised, planDraw, presentSamplesViolation, stageResources, unlitFragment,
} from '@pof-std/engine-render3d';
import type {
  Capture, Executor, ExecutorInit, ExecutorStats, FrameRequest, InitResult, PoseBatch, PoseResult, PoseTable, PoseTarget, RenderWorld, ResourceBatch, ResourceLedger, RowPose,
  ResourceResult, Rgba, WorldChangeBatch,
} from '@pof-std/engine-render3d';
import { clipTriangle } from './clip.ts';
import { holdMaterial, holdMesh, holdTexture } from './held.ts';
import type { HeldMaterial, HeldMesh, HeldTexture } from './held.ts';
import { litInputsOf, makeTriangle, raysOf, rowRule } from './pixel.ts';
import type { Rays, WorldTriangle } from './pixel.ts';
import { clearTarget, createTarget, drawTriangle } from './raster.ts';
import type { PixelRule, Target } from './raster.ts';
import { fittingPose, posedPositions, sharedPosedDirection } from './skin.ts';
import type { HeldSkin } from './skin.ts';

const FEATURES = ['opaque-triangles', 'masked-coverage', 'flat-color', 'lit-fixtures', 'near-clip', 'back-face-cull', 'no-textures', NO_SHADOW_MAP, NO_TEXTURE_LEVELS];
/**
 * The reference has no device limit; it takes WebGPU's guaranteed `maxTextureDimension2D`, so it never accepts a
 * texture side a conforming device may refuse. The viewport limit is the same number.
 */
const MAX_TEXTURE_SIZE = 8192;
const LOST = 'the cpu executor is lost (forceLoss)';
const NO_ROLE_COLOR: Rgba = [255, 0, 255, 255];
const TEXTURED_ROLE_COLOR: Rgba = [0, 0, 0, 255];
/** The colour of a lit pixel the reference cannot shade: a marker, never a guess. */
export const CPU_UNSHADED: Rgba = [255, 0, 255, 255];
const WHITE_TINT = [255, 255, 255, 255];

interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number }

/** Reused across triangles, rows and frames; grown only when a mesh has more vertices than any before. */
interface Scratch {
  cx: Float64Array; cy: Float64Array; cz: Float64Array; cw: Float64Array;
  px: Float64Array; py: Float64Array; pz: Float64Array;
  code: Uint8Array;
  tri: Float64Array;
  clipped: Float64Array;
  /** World positions, filled only for a group that has a pixel rule. */
  wx: Float64Array; wy: Float64Array; wz: Float64Array;
  /** A posed row's object-space positions (xyz per vertex, float32 values). */
  skinned: Float32Array;
}

interface State {
  world: RenderWorld;
  ledger: ResourceLedger;
  poses: PoseTable;
  meshes: Map<number, HeldMesh>;
  materials: Map<number, HeldMaterial>;
  textures: Map<number, HeldTexture>;
  scratch: Scratch;
  width: number;
  height: number;
  present?: Target;
  capture?: Target;
  last: Pass;
  /** false until the first frame was drawn: `stats().passes` is empty until then. */
  drew: boolean;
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
    wx: new Float64Array(n), wy: new Float64Array(n), wz: new Float64Array(n), skinned: new Float32Array(n * 3),
  };
}

/** Outside-plane bits of a clip vertex; bit 16 (z < 0) is the near plane, which is clipped rather than dropped. */
const NEAR = 16;
const MIN_W = 1e-9;

/** Why the reference cannot draw a frame truthfully: `render` answers `drawn: false` with it, `capture` rejects with it. */
class Unjudged extends Error {}

export function createCpuExecutor(): Executor {
  let s: State | undefined;

  const live = (): State => {
    if (!s) throw notInitialised();
    return s;
  };

  /**
   * Draws the frame into `target` (resized to the viewport first); returns the target drawn. `frameViolation` has
   * accepted the frame. Throws `Unjudged` before anything is drawn when the frame needs a coverage the reference cannot
   * read, or what a pixel sees while projection x view has no inverse.
   */
  function draw(st: State, f: FrameRequest, target: Target | undefined, withIds: boolean): Target {
    const w = f.viewport.width;
    const h = f.viewport.height;
    const v = st.world.view();
    const plan = planDraw(v, f, (id) => {
      const m = st.meshes.get(id);
      return m && { mesh: m, lods: m.lods.length, parts: m.lods[0].parts.length / 2, tangents: m.hasNormals };
    }, (id) => {
      const m = st.materials.get(id);
      return m && { material: m, ready: materialReady(m.command.textures, st.textures), needsTangent: needsTangent(m.command) };
    });
    // Masked coverage needs the alpha of the base-colour texture, which only an rgba8 texture gives the reference.
    for (const g of plan.groups) {
      const c = g.material.command;
      const texture = st.textures.get(c.textures[0]);
      if (c.coverage === 'masked' && texture && texture.target !== 'rgba8') {
        throw new Unjudged(`masked material ${g.materialId} cuts by the alpha of texture ${c.textures[0]}, which is in target ${texture.target}: the cpu reference decodes rgba8 only and cannot judge its coverage`);
      }
    }
    const role = f.debugOutput?.kind === 'role' ? TEXTURE_ROLES.indexOf(f.debugOutput.role) : -1;
    const lit = f.lighting !== undefined && role < 0;
    // A lit frame with no debug output shows the sky where nothing is drawn (`background`).
    const sky = f.lighting !== undefined && f.debugOutput === undefined;
    // clip = projection * view * world, column-major, float64.
    const pv = multiply64(f.projection, f.view);
    // A masked row, a lit row and the sky all need what a pixel sees: the rays of the frame, from the inverse of `pv`.
    let rays: Rays | undefined;
    if (sky || (plan.groups.length > 0 && (lit || plan.groups.some((g) => g.material.command.coverage === 'masked')))) {
      rays = raysOf(pv, w, h);
      if (!rays) {
        throw new Unjudged(`projection x view of frame ${f.frame} cannot be inverted: the cpu reference cannot find what a pixel sees, so it cannot judge masked coverage or shade a lit frame`);
      }
    }
    const t = target && target.width === w && target.height === h ? target : createTarget(w, h, withIds);
    if (t === target) clearTarget(t);
    if (sky) fillSky(t, f);
    const m = v.transforms;
    let triangles = 0;
    for (const g of plan.groups) {
      const mesh = g.mesh;
      const material = g.material;
      const lod = mesh.lods[g.lod];
      const count = mesh.positions.length / 3;
      if (st.scratch.cx.length < count) st.scratch = makeScratch(count);
      const sc = st.scratch;
      const masked = material.command.coverage === 'masked';
      const ruled = masked || lit;
      const partFirst = lod.parts[g.part * 2];
      const partCount = lod.parts[g.part * 2 + 1];
      for (const r of g.rows) {
        const o = r * 16;
        // A posed row is skinned in its object space first; every other row draws its mesh's positions as stored.
        const pose = fittingPose(mesh.skin, st.poses.get(v.handles[r]));
        if (pose && mesh.skin) posedPositions(mesh.positions, mesh.skin, pose, sc.skinned);
        const tint = v.tints.subarray(r * TINT_BYTES, (r + 1) * TINT_BYTES);
        let color: Rgba;
        let rule: PixelRule | undefined;
        let triangle: WorldTriangle | undefined;
        if (role >= 0) color = material.command.textures[role] !== 0 ? TEXTURED_ROLE_COLOR : NO_ROLE_COLOR;
        else if (lit) color = CPU_UNSHADED;
        else if (tint[0] === 255 && tint[1] === 255 && tint[2] === 255) color = material.color;
        else color = [...unlitFragment({ material: material.command, texels: {}, tint: [tint[0], tint[1], tint[2], 255] }).color, material.color[3]];
        if (ruled && rays) {
          const shaded = pose && mesh.skin ? posedMesh(mesh, mesh.skin, pose) : mesh;
          const inputs = lit ? litInputsOf(f, material, shaded, st.textures, m.subarray(o, o + 16), tint, v.lights.subarray(r * LIGHT_BYTES, (r + 1) * LIGHT_BYTES)) : undefined;
          if (masked || inputs) {
            triangle = makeTriangle();
            rule = rowRule(f, material, rays, triangle, masked ? tint : WHITE_TINT, masked ? st.textures.get(material.command.textures[0]) : undefined, inputs);
          }
        }
        const m0 = m[o], m1 = m[o + 1], m2 = m[o + 2], m4 = m[o + 4], m5 = m[o + 5], m6 = m[o + 6];
        const m8 = m[o + 8], m9 = m[o + 9], m10 = m[o + 10], m12 = m[o + 12], m13 = m[o + 13], m14 = m[o + 14];
        const p0 = pv[0], p1 = pv[1], p2 = pv[2], p3 = pv[3], p4 = pv[4], p5 = pv[5], p6 = pv[6], p7 = pv[7];
        const p8 = pv[8], p9 = pv[9], p10 = pv[10], p11 = pv[11], p12 = pv[12], p13 = pv[13], p14 = pv[14], p15 = pv[15];
        const pos = pose ? sc.skinned : mesh.positions;
        for (let i = 0; i < count; i++) {
          const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
          const wx = Math.fround(m0 * x + m4 * y + m8 * z + m12);
          const wy = Math.fround(m1 * x + m5 * y + m9 * z + m13);
          const wz = Math.fround(m2 * x + m6 * y + m10 * z + m14);
          if (rule) {
            sc.wx[i] = wx; sc.wy[i] = wy; sc.wz[i] = wz;
          }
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
          if (triangle) {
            // The rule reads the whole triangle, clipped or not: its plane and its uv are the unclipped triangle's.
            const tp = triangle.position;
            const tu = triangle.uv;
            tp[0] = sc.wx[a]; tp[1] = sc.wy[a]; tp[2] = sc.wz[a]; tp[3] = sc.wx[b]; tp[4] = sc.wy[b]; tp[5] = sc.wz[b]; tp[6] = sc.wx[c]; tp[7] = sc.wy[c]; tp[8] = sc.wz[c];
            tu[0] = mesh.uvs[a * 2]; tu[1] = mesh.uvs[a * 2 + 1]; tu[2] = mesh.uvs[b * 2]; tu[3] = mesh.uvs[b * 2 + 1]; tu[4] = mesh.uvs[c * 2]; tu[5] = mesh.uvs[c * 2 + 1];
          }
          if (((ca | cb | cc) & NEAR) === 0) {
            drawTriangle(t, sc.px[a], sc.py[a], sc.pz[a], sc.px[b], sc.py[b], sc.pz[b], sc.px[c], sc.py[c], sc.pz[c], color, v.entityIds[r], true, rule);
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
              color, v.entityIds[r], true, rule,
            );
          }
        }
        triangles += partCount / 3;
      }
    }
    st.last = { drawCalls: plan.groups.length, triangles, instances: plan.instances, skipped: plan.skipped, ignored: plan.ignored };
    st.drew = true;
    return t;
  }

  /** Why `f` is not drawn, or undefined: the loss, then the frame rules every executor shares. */
  const refusal = (st: State, f: FrameRequest): string | undefined => (st.lost ? LOST : frameViolation(f, { maxTextureSize: MAX_TEXTURE_SIZE }));

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      if (s) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      if (o.api !== 'cpu') return { ok: false, reason: 'api-unavailable', detail: `the cpu executor draws api 'cpu' only, not '${o.api}'` };
      if (!(o.width > 0 && o.height > 0)) return { ok: false, reason: 'init-failed', detail: 'width and height must be positive' };
      const badSamples = presentSamplesViolation(o.presentSamples);
      if (badSamples !== undefined) return { ok: false, reason: 'init-failed', detail: badSamples };
      let world: RenderWorld;
      try {
        world = createRenderWorld(o.capacity ?? DEFAULT_EXECUTOR_CAPACITY);
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `capacity: ${e instanceof Error ? e.message : String(e)}` };
      }
      s = {
        world, ledger: createResourceLedger(), poses: createPoseTable(), meshes: new Map(), materials: new Map(), textures: new Map(), scratch: makeScratch(0), width: o.width, height: o.height,
        last: { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 }, drew: false, lost: false, applying: false,
        ...(o.canvas ? { canvas: o.canvas } : {}),
      };
      return {
        ok: true,
        info: { executor: 'cpu', api: 'cpu', adapter: 'cpu-reference', features: [...FEATURES], textureTargets: [...TEXTURE_TARGETS], maxTextureSize: MAX_TEXTURE_SIZE, maxAnisotropy: 1,
          capabilities: { skinning: true },
        },
      };
    },

    async applyResources(b: ResourceBatch): Promise<ResourceResult> {
      const st = live();
      if (st.applying) return { ok: false, reason: 'busy', detail: BUSY_DETAIL };
      st.applying = true;
      try {
        // Settle one microtask later, so a call made before this one returns sees it pending, as on a GPU executor.
        await Promise.resolve();
        if (s !== st) return { ok: false, reason: 'failed', detail: 'Executor destroyed during resource upload' };
        if (st.lost) return { ok: false, reason: 'failed', detail: LOST };
        const checked = st.ledger.check(b, { mesh: st.meshes.keys(), material: st.materials.keys(), texture: st.textures.keys() }, { maxTextureSize: MAX_TEXTURE_SIZE, textureTargets: TEXTURE_TARGETS, skinning: true });
        if (!checked.ok) return checked;
        const staged = stageResources(checked.commands, st, {
          createMesh: holdMesh,
          createMaterial: holdMaterial,
          createTexture: holdTexture,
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

    applyWorld(b: WorldChangeBatch) {
      const st = live();
      const r = st.world.apply(b);
      // A destroyed row's pose goes with it, so a handle created again starts in its bind pose.
      if (r.ok) st.poses.forget(b.destroy.handles);
      return r;
    },

    applyPoses(b: PoseBatch): PoseResult {
      const st = live();
      const v = st.world.view();
      const rowOf = new Map<number, number>();
      for (let r = 0; r < v.count; r++) rowOf.set(v.handles[r], r);
      return st.poses.apply(b, (h): PoseTarget => {
        const r = rowOf.get(h);
        if (r === undefined) return 'not-live';
        const skin = st.meshes.get(v.meshes[r])?.skin;
        return skin ? skin.jointCount : 'not-skinned';
      });
    },

    render(f: FrameRequest) {
      const st = live();
      let bad = refusal(st, f);
      if (bad === undefined) {
        try {
          st.present = draw(st, f, st.present, false);
        } catch (e) {
          if (!(e instanceof Unjudged)) throw e;
          bad = e.message;
        }
      }
      if (bad !== undefined) {
        st.lastRenderError = { frame: f.frame, message: bad };
        return { drawn: false };
      }
      if (st.canvas && (st.canvas.width !== f.viewport.width || st.canvas.height !== f.viewport.height)) {
        st.canvas.width = f.viewport.width;
        st.canvas.height = f.viewport.height;
      }
      delete st.lastRenderError;
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const st = live();
      const bad = refusal(st, f);
      if (bad !== undefined) throw new Error(`capture failed: ${bad}`);
      let t: Target;
      try {
        t = st.capture = draw(st, f, st.capture, true);
      } catch (e) {
        throw e instanceof Unjudged ? new Error(`capture failed: ${e.message}`) : e;
      }
      return {
        width: t.width, height: t.height,
        color: t.color.slice(), entityIds: (t.entityIds as Uint32Array).slice(), depth: t.depth.slice(),
      };
    },

    stats(): ExecutorStats {
      const st = live();
      let meshCpu = 0;
      for (const m of st.meshes.values()) meshCpu += m.bytes;
      // An accounting figure: the reference keeps almost no texels, only the sizes the bytes would have taken.
      let textureCpu = 0;
      for (const x of st.textures.values()) textureCpu += x.bytes;
      const colour = { drawCalls: st.last.drawCalls, triangles: st.last.triangles, instances: st.last.instances };
      return {
        ...colour, skippedInstances: st.last.skipped, ignoredHandles: st.last.ignored,
        // One pass writes colour, ids and depth together, and there is no shadow map: only the colour pass is reported.
        passes: st.drew ? { colour } : {},
        // Nothing is compiled.
        pipelines: 0,
        // No GPU: the GPU entries are omitted. The render and capture buffers have no named entry.
        resourceBytes: { meshCpu, textureCpu, worldCpu: st.world.byteLength() },
        appliedRevision: st.world.revision(), appliedResourceSeq: st.ledger.seq(), appliedPoseSeq: st.poses.seq(),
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

/**
 * A posed row's mesh as the lit fixtures read it: its stored normal and tangent replaced by their posed values when
 * every vertex's comes out the same, and dropped otherwise (the row is then not shaded).
 */
function posedMesh(mesh: HeldMesh, skin: HeldSkin, pose: RowPose): HeldMesh {
  const { normal: _normal, tangent: _tangent, ...rest } = mesh;
  const normal = mesh.normal && sharedPosedDirection(mesh.normal, skin, pose);
  const tangent = mesh.tangent && sharedPosedDirection(mesh.tangent.direction, skin, pose);
  return { ...rest, ...(normal ? { normal } : {}), ...(tangent && mesh.tangent ? { tangent: { direction: tangent, sign: mesh.tangent.sign } } : {}) };
}

/**
 * Writes the sky of a lit frame over a cleared target: `background` at every pixel. Under an orthographic projection
 * (its bottom row is 0, 0, 0, 1) every view ray is the camera's axis, so the sky is one colour and is computed once.
 */
function fillSky(t: Target, f: FrameRequest): void {
  const p = f.projection;
  const one = p[3] === 0 && p[7] === 0 && p[11] === 0 ? background(f, 0, 0) : undefined;
  for (let y = 0; y < t.height; y++) {
    for (let x = 0; x < t.width; x++) {
      const c = one ?? background(f, x, y);
      const at = (y * t.width + x) * 4;
      t.color[at] = c[0];
      t.color[at + 1] = c[1];
      t.color[at + 2] = c[2];
    }
  }
}
