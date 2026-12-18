/**
 * What a frame draws, decided once for both backends so they cannot disagree: the rows to draw (exactly the live
 * handles of a locked list, or every live instance), their grouping by (mesh, material), the instances skipped
 * because a resource is absent, and the per-instance bytes to upload. No WebGL or WebGPU type appears here.
 *
 * Per-instance layout, shared by both backends (72 bytes): model matrix (16 f32), entity id (u32), colour (4 u8).
 */
import type { FrameRequest, RenderWorldView } from '@pof-std/engine-render3d';

export const INSTANCE_BYTES = 72;

export type Rgba = readonly [number, number, number, number];

/** One draw call: `rows.length` instances of `mesh` in `color`, packed from instance `first`. */
export interface DrawGroup<M> {
  mesh: M;
  material: number;
  color: Rgba;
  first: number;
  rows: number[];
}

export interface DrawPlan<M> {
  groups: DrawGroup<M>[];
  /** Instances in the groups. */
  instances: number;
  /** Live instances the frame asked for whose mesh or material is absent. */
  skipped: number;
}

/** The rows to draw: exactly the live handles of the locked list, in its order, or every live instance. */
export function rowsToDraw(view: RenderWorldView, f: FrameRequest): number[] {
  if (!f.draw) return Array.from({ length: view.count }, (_, r) => r);
  const rowOf = new Map<number, number>();
  for (let r = 0; r < view.count; r++) rowOf.set(view.handles[r], r);
  const rows: number[] = [];
  for (const h of f.draw.handles) {
    const r = rowOf.get(h);
    if (r !== undefined) rows.push(r);
  }
  return rows;
}

/**
 * Groups the frame's rows by mesh, then material, in first-seen order. `meshOf` and `colorOf` answer undefined for
 * an absent resource; such a row is skipped and counted. A handle that is not live is ignored and not counted.
 */
export function planDraw<M>(
  view: RenderWorldView, f: FrameRequest, meshOf: (id: number) => M | undefined, colorOf: (id: number) => Rgba | undefined,
): DrawPlan<M> {
  const byMesh = new Map<M, Map<number, DrawGroup<M>>>();
  let skipped = 0;
  let instances = 0;
  for (const r of rowsToDraw(view, f)) {
    const mesh = meshOf(view.meshes[r]);
    const color = mesh === undefined ? undefined : colorOf(view.materials[r]);
    if (mesh === undefined || color === undefined) {
      skipped++;
      continue;
    }
    let byMat = byMesh.get(mesh);
    if (!byMat) byMesh.set(mesh, (byMat = new Map()));
    const material = view.materials[r];
    const g = byMat.get(material);
    if (g) g.rows.push(r);
    else byMat.set(material, { mesh, material, color, first: 0, rows: [r] });
    instances++;
  }
  const groups: DrawGroup<M>[] = [];
  let first = 0;
  for (const byMat of byMesh.values()) {
    for (const g of byMat.values()) {
      g.first = first;
      first += g.rows.length;
      groups.push(g);
    }
  }
  return { groups, instances, skipped };
}

/** Writes the plan's instances into `staging` (at least `instances * INSTANCE_BYTES` long); returns the bytes written. */
export function packInstances<M>(view: RenderWorldView, plan: DrawPlan<M>, staging: ArrayBuffer): number {
  const f32 = new Float32Array(staging);
  const u32 = new Uint32Array(staging);
  const u8 = new Uint8Array(staging);
  for (const g of plan.groups) {
    let at = g.first;
    for (const r of g.rows) {
      const o = at * (INSTANCE_BYTES / 4);
      f32.set(view.transforms.subarray(r * 16, r * 16 + 16), o);
      u32[o + 16] = view.entityIds[r];
      u8.set(g.color, (o + 17) * 4);
      at++;
    }
  }
  return plan.instances * INSTANCE_BYTES;
}

/** Instances a growing instance buffer holds for `n`: at least 64, a power of two. */
export const instanceCapacityFor = (n: number): number => Math.max(64, 1 << Math.ceil(Math.log2(Math.max(n, 1))));

/** out = a * b, column-major 4x4. */
export function mul(out: Float32Array, a: ArrayLike<number>, b: ArrayLike<number>): void {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
}
