/**
 * The neutral reference executor: opaque flat-coloured triangles, drawn on the CPU. It is the reference the GPU
 * executors are checked against, so it follows the shared rules exactly: `createResourceLedger` for resource
 * batches, `planDraw` for what a frame draws, in the plan's group order, the depth test as float32 with "nearer
 * wins" and the top-left fill rule (see `raster.ts`).
 *
 * It has no presentation surface: `render` rasterises colour (with a depth buffer) into an internal buffer of the
 * viewport size, presents nothing, and answers `{ drawn: true }`. `capture` draws colour, ids and depth into a
 * separate target created on the first capture. It has no GPU, so it never loses one.
 */
import { DEFAULT_EXECUTOR_CAPACITY, createRenderWorld, createResourceLedger, notInitialised, planDraw, stageResources } from '@pof-std/engine-render3d';
import type {
  Capture, Executor, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld, ResourceBatch, ResourceLedger, ResourceResult,
  Rgba,
} from '@pof-std/engine-render3d';
import { clearTarget, createTarget, drawTriangle } from './raster.ts';
import type { Target } from './raster.ts';

const FEATURES = ['opaque-triangles', 'flat-color', 'no-transparency', 'no-near-clip'];

interface Mesh { positions: Float32Array; indices: Uint32Array }
interface Pass { drawCalls: number; triangles: number; instances: number; skipped: number }

interface State {
  world: RenderWorld;
  ledger: ResourceLedger;
  meshes: Map<number, Mesh>;
  materials: Map<number, Rgba>;
  width: number;
  height: number;
  present?: Target;
  capture?: Target;
  last: Pass;
}

export function createCpuExecutor(): Executor {
  let s: State | undefined;

  const live = (): State => {
    if (!s) throw notInitialised();
    return s;
  };

  /** Draws the frame into `target` (resized to the viewport first); returns the target drawn. */
  function draw(st: State, f: FrameRequest, target: Target | undefined, withIds: boolean): Target {
    const w = f.viewport.width > 0 ? f.viewport.width : st.width;
    const h = f.viewport.height > 0 ? f.viewport.height : st.height;
    const t = target && target.width === w && target.height === h ? target : createTarget(w, h, withIds);
    if (t === target) clearTarget(t);

    const v = st.world.view();
    const plan = planDraw(v, f, (id) => st.meshes.get(id), (id) => st.materials.get(id));
    // clip = projection * view * model, column-major.
    const pv = mul(f.projection, f.view);
    const model = new Float32Array(16);
    let triangles = 0;
    for (const g of plan.groups) {
      const mesh = g.mesh;
      const count = mesh.positions.length / 3;
      const px = new Float64Array(count);
      const py = new Float64Array(count);
      const pz = new Float64Array(count);
      const ok = new Uint8Array(count);
      for (const r of g.rows) {
        model.set(v.transforms.subarray(r * 16, r * 16 + 16));
        const m = mul(pv, model);
        for (let i = 0; i < count; i++) {
          const x = mesh.positions[i * 3], y = mesh.positions[i * 3 + 1], z = mesh.positions[i * 3 + 2];
          const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
          ok[i] = cw > 1e-9 ? 1 : 0; // behind the eye: the triangle is dropped, not clipped
          if (!ok[i]) continue;
          px[i] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw * 0.5 + 0.5) * t.width;
          py[i] = (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw * 0.5 + 0.5)) * t.height;
          pz[i] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / cw;
        }
        for (let k = 0; k + 2 < mesh.indices.length; k += 3) {
          const a = mesh.indices[k], b = mesh.indices[k + 1], c = mesh.indices[k + 2];
          if (!ok[a] || !ok[b] || !ok[c]) continue;
          drawTriangle(t, px[a], py[a], pz[a], px[b], py[b], pz[b], px[c], py[c], pz[c], g.color, v.entityIds[r]);
        }
        triangles += mesh.indices.length / 3;
      }
    }
    st.last = { drawCalls: plan.groups.length, triangles, instances: plan.instances, skipped: plan.skipped };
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
        world, ledger: createResourceLedger(), meshes: new Map(), materials: new Map(), width: o.width, height: o.height,
        last: { drawCalls: 0, triangles: 0, instances: 0, skipped: 0 },
      };
      return { ok: true, info: { executor: 'cpu', api: 'cpu', adapter: 'cpu-reference', features: [...FEATURES] } };
    },

    async applyResources(b: ResourceBatch): Promise<ResourceResult> {
      const st = live();
      const checked = st.ledger.check(b, { mesh: st.meshes.keys(), material: st.materials.keys() });
      if (!checked.ok) return checked;
      const staged = stageResources(checked.commands, st, {
        createMesh: (c) => ({ positions: c.positions.slice(), indices: c.indices.slice() }),
        createMaterial: (c): Rgba => [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]],
        destroyMesh: () => {},
        destroyMaterial: () => {},
      });
      if (!staged.ok) return { ok: false, reason: 'failed', detail: staged.detail };
      staged.staged.commit();
      st.ledger.commit(b);
      return { ok: true, seq: st.ledger.seq() };
    },

    applyWorld: (b) => live().world.apply(b),

    render(f: FrameRequest) {
      const st = live();
      st.present = draw(st, f, st.present, false);
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      const st = live();
      const t = (st.capture = draw(st, f, st.capture, true));
      return {
        width: t.width, height: t.height,
        color: t.color.slice(), entityIds: (t.entityIds as Uint32Array).slice(), depth: t.depth.slice(),
      };
    },

    stats(): ExecutorStats {
      const st = live();
      let meshCpu = 0;
      for (const m of st.meshes.values()) meshCpu += m.positions.byteLength + m.indices.byteLength;
      return {
        drawCalls: st.last.drawCalls, triangles: st.last.triangles, instances: st.last.instances, skippedInstances: st.last.skipped,
        // No GPU: only the CPU-side entries exist. The render and capture buffers have no named entry.
        resourceBytes: { meshCpu, worldCpu: st.world.byteLength() },
        appliedRevision: st.world.revision(), appliedResourceSeq: st.ledger.seq(),
      };
    },

    isLost() {
      live();
      return false;
    },

    destroy() {
      s = undefined;
    },
  };
}

/** a * b, column-major 4x4. */
function mul(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}
