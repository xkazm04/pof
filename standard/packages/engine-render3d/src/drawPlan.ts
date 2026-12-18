/**
 * What a frame draws: rules every executor applies (shared so no two can disagree). With a locked list, draw exactly
 * its live handles; a handle that is not live is ignored and not counted. Without one, draw every live instance. A
 * row whose mesh or material is absent is skipped and counted. The rest are grouped by (mesh, material), first
 * seen first, one draw call per group. No byte layout and no graphics API here: each executor packs and draws.
 */
import type { FrameRequest } from './frame.ts';
import type { RenderWorldView } from './world.ts';

export type Rgba = readonly [number, number, number, number];

/** One draw call: `rows.length` instances of `mesh` in `color`; `first` is the group's first instance index. */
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
