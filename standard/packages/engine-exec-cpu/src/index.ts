import { createRenderWorld } from '@pof-std/engine-render3d';
import type {
  Capture, Executor, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld, ResourceBatch,
} from '@pof-std/engine-render3d';
import { clearTarget, createTarget, drawTriangle } from './raster.ts';
import type { Target } from './raster.ts';

const CAPACITY = 16384;
const FEATURES = ['opaque-triangles', 'flat-color', 'no-transparency', 'no-near-clip'];

interface Mesh { positions: Float32Array; indices: Uint32Array }
type Rgba = [number, number, number, number];

/** The neutral reference executor: opaque flat-coloured triangles, drawn on the CPU. */
export function createCpuExecutor(): Executor {
  const world: RenderWorld = createRenderWorld(CAPACITY);
  const meshes = new Map<number, Mesh>();
  const materials = new Map<number, Rgba>();
  let resourceSeq = 0;
  let target: Target = createTarget(1, 1);
  let width = 1;
  let height = 1;
  let ready = false;
  let last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0 };

  const resourceBytes = (): number => {
    let n = materials.size * 4;
    for (const m of meshes.values()) n += m.positions.byteLength + m.indices.byteLength;
    return n;
  };

  function draw(f: FrameRequest): void {
    const w = f.viewport.width > 0 ? f.viewport.width : width;
    const h = f.viewport.height > 0 ? f.viewport.height : height;
    if (target.width !== w || target.height !== h) target = createTarget(w, h);
    else clearTarget(target);

    const v = world.view();
    let rows: number[];
    if (f.draw) {
      const rowOf = new Map<number, number>();
      for (let r = 0; r < v.count; r++) rowOf.set(v.handles[r], r);
      rows = [];
      for (const hd of f.draw.handles) {
        const r = rowOf.get(hd);
        if (r !== undefined) rows.push(r);
      }
    } else {
      rows = Array.from({ length: v.count }, (_, r) => r);
    }

    // clip = projection * view * model, column-major.
    const pv = mul(f.projection, f.view);
    const groups = new Set<string>();
    let triangles = 0;
    let instances = 0;
    let skipped = 0;
    const sx = new Float64Array(3);
    const sy = new Float64Array(3);
    const sz = new Float64Array(3);
    const model = new Float32Array(16);
    for (const r of rows) {
      const mesh = meshes.get(v.meshes[r]);
      const mat = materials.get(v.materials[r]);
      if (!mesh || !mat) { skipped++; continue; }
      model.set(v.transforms.subarray(r * 16, r * 16 + 16));
      const m = mul(pv, model);
      const count = mesh.positions.length / 3;
      const px = new Float64Array(count);
      const py = new Float64Array(count);
      const pz = new Float64Array(count);
      const ok = new Uint8Array(count);
      for (let i = 0; i < count; i++) {
        const x = mesh.positions[i * 3], y = mesh.positions[i * 3 + 1], z = mesh.positions[i * 3 + 2];
        const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (!(cw > 1e-9)) continue; // behind the eye: the triangle is dropped, not clipped
        ok[i] = 1;
        px[i] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw * 0.5 + 0.5) * target.width;
        py[i] = (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw * 0.5 + 0.5)) * target.height;
        pz[i] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / cw;
      }
      for (let k = 0; k + 2 < mesh.indices.length; k += 3) {
        const a = mesh.indices[k], b = mesh.indices[k + 1], c = mesh.indices[k + 2];
        if (a >= count || b >= count || c >= count || !ok[a] || !ok[b] || !ok[c]) continue;
        sx[0] = px[a]; sx[1] = px[b]; sx[2] = px[c];
        sy[0] = py[a]; sy[1] = py[b]; sy[2] = py[c];
        sz[0] = pz[a]; sz[1] = pz[b]; sz[2] = pz[c];
        drawTriangle(target, sx[0], sy[0], sz[0], sx[1], sy[1], sz[1], sx[2], sy[2], sz[2], mat, v.entityIds[r]);
      }
      triangles += Math.floor(mesh.indices.length / 3);
      instances++;
      groups.add(`${v.meshes[r]}:${v.materials[r]}`);
    }
    last = { drawCalls: groups.size, triangles, instances, skipped };
  }

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      if (o.api !== 'cpu') return { ok: false, reason: 'api-unavailable', detail: `the cpu executor draws api 'cpu' only, not '${o.api}'` };
      if (!(o.width > 0 && o.height > 0)) return { ok: false, reason: 'init-failed', detail: 'width and height must be positive' };
      width = o.width;
      height = o.height;
      target = createTarget(width, height);
      ready = true;
      return { ok: true, info: { executor: 'cpu', api: 'cpu', adapter: 'cpu-reference', features: [...FEATURES] } };
    },

    async applyResources(b: ResourceBatch) {
      if (b.seq !== resourceSeq + 1) {
        return { ok: false as const, reason: 'seq-gap' as const, detail: `expected seq ${resourceSeq + 1}, got ${b.seq}` };
      }
      // Validate every release against a shadow of the held ids first, so a refused batch changes nothing.
      const shadow = { mesh: new Set(meshes.keys()), material: new Set(materials.keys()) };
      for (const c of b.commands) {
        if (c.op === 'createMesh') shadow.mesh.add(c.id);
        else if (c.op === 'createMaterial') shadow.material.add(c.id);
        else if (!shadow[c.kind].delete(c.id)) {
          return { ok: false as const, reason: 'unknown-id' as const, detail: `release of ${c.kind} ${c.id}, which is not held` };
        }
      }
      for (const c of b.commands) {
        if (c.op === 'createMesh') meshes.set(c.id, { positions: c.positions.slice(), indices: c.indices.slice() });
        else if (c.op === 'createMaterial') materials.set(c.id, [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]]);
        else if (c.kind === 'mesh') meshes.delete(c.id);
        else materials.delete(c.id);
      }
      resourceSeq = b.seq;
      return { ok: true as const, seq: resourceSeq };
    },

    applyWorld: (b) => world.apply(b),

    render(f: FrameRequest) {
      if (!ready) return { drawn: false };
      draw(f);
      return { drawn: true };
    },

    async capture(f: FrameRequest): Promise<Capture> {
      draw(f);
      return {
        width: target.width, height: target.height,
        color: target.color.slice(), entityIds: target.entityIds.slice(), depth: target.depth.slice(),
      };
    },

    stats(): ExecutorStats {
      return {
        drawCalls: last.drawCalls, triangles: last.triangles, instances: last.instances, skippedInstances: last.skipped,
        resourceBytes: { meshCpu: resourceBytes() },
        appliedRevision: world.revision(), appliedResourceSeq: resourceSeq,
      };
    },

    isLost: () => false,

    destroy() {
      meshes.clear();
      materials.clear();
      ready = false;
      last = { drawCalls: 0, triangles: 0, instances: 0, skipped: 0 };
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
