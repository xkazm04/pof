/**
 * What a frame draws: rules every executor applies (shared so no two can disagree). With a locked list, draw exactly
 * its live handles, each at the list's LOD for it; a handle that is not live is ignored and counted in `ignored`.
 * Without one, draw every live instance at LOD 0. A LOD past the mesh's last draws the last. A row is skipped and
 * counted when its mesh or material is absent, when its material is not ready (a texture it names is not held), or
 * when it names a part its mesh does not have. The rest are grouped by mesh, then LOD, then part, then material,
 * first seen first at each level, one draw call per group. A locked list whose handles and LODs differ in length
 * throws a RangeError (`draw list handles and lods disagree`), as the frame encoder does. No byte layout and no graphics
 * API here: each executor packs and draws.
 */
import type { FrameRequest } from './frame.ts';
import type { RenderWorldView } from './world.ts';

export type Rgba = readonly [number, number, number, number];

/** One draw call: `rows.length` instances of part `part` of `mesh` at LOD `lod` with `material`; `first` is the group's first instance index. */
export interface DrawGroup<M, T> {
  mesh: M;
  lod: number;
  part: number;
  material: T;
  materialId: number;
  first: number;
  rows: number[];
}

export interface DrawPlan<M, T> {
  groups: DrawGroup<M, T>[];
  /** Instances in the groups. */
  instances: number;
  /** Live rows the frame asked for that were not drawn: absent mesh or material, material not ready, or no such part. */
  skipped: number;
  /** Handles of the locked list that are not live. */
  ignored: number;
}

/** The rows to draw with each one's requested LOD, and how many listed handles were not live. */
function listed(view: RenderWorldView, f: FrameRequest): { rows: number[]; lods: number[]; ignored: number } {
  if (!f.draw) {
    const rows = Array.from({ length: view.count }, (_, r) => r);
    return { rows, lods: rows.map(() => 0), ignored: 0 };
  }
  // A list whose two arrays disagree has no LOD for some handle: the same refusal, in the same words, as `encodeFrame`
  // gives a kernel, so no executor draws such a list at a made-up LOD.
  if (f.draw.handles.length !== f.draw.lods.length) throw new RangeError('draw list handles and lods disagree');
  const rowOf = new Map<number, number>();
  for (let r = 0; r < view.count; r++) rowOf.set(view.handles[r], r);
  const rows: number[] = [];
  const lods: number[] = [];
  let ignored = 0;
  f.draw.handles.forEach((h, i) => {
    const r = rowOf.get(h);
    if (r === undefined) {
      ignored++;
      return;
    }
    rows.push(r);
    lods.push(f.draw!.lods[i]);
  });
  return { rows, lods, ignored };
}

/** The rows to draw: exactly the live handles of the locked list, in its order, or every live instance. */
export function rowsToDraw(view: RenderWorldView, f: FrameRequest): number[] {
  return listed(view, f).rows;
}

/** Map lookup that creates the entry on first use, keeping first-seen order. */
function child<K, V>(m: Map<K, V>, k: K, make: () => V): V {
  let v = m.get(k);
  if (v === undefined) m.set(k, (v = make()));
  return v;
}

/**
 * Groups the frame's rows by mesh, LOD, part and material in first-seen order. `meshOf` answers the executor's mesh
 * with its LOD and part counts, `materialOf` its material and whether every texture it names is held; either answers
 * undefined for an absent resource.
 */
export function planDraw<M, T>(
  view: RenderWorldView,
  f: FrameRequest,
  meshOf: (id: number) => { mesh: M; lods: number; parts: number } | undefined,
  materialOf: (id: number) => { material: T; ready: boolean } | undefined,
): DrawPlan<M, T> {
  const tree = new Map<M, Map<number, Map<number, Map<number, DrawGroup<M, T>>>>>();
  const { rows, lods, ignored } = listed(view, f);
  let skipped = 0;
  let instances = 0;
  rows.forEach((r, i) => {
    const mesh = meshOf(view.meshes[r]);
    const materialId = view.materials[r];
    const material = mesh === undefined ? undefined : materialOf(materialId);
    const part = view.parts[r];
    if (mesh === undefined || material === undefined || !material.ready || part >= mesh.parts) {
      skipped++;
      return;
    }
    const lod = Math.min(lods[i], mesh.lods - 1);
    const byMaterial = child(child(child(tree, mesh.mesh, () => new Map()), lod, () => new Map()), part, () => new Map());
    child(byMaterial, materialId, () => ({ mesh: mesh.mesh, lod, part, material: material.material, materialId, first: 0, rows: [] })).rows.push(r);
    instances++;
  });
  const groups: DrawGroup<M, T>[] = [];
  let first = 0;
  for (const byLod of tree.values()) {
    for (const byPart of byLod.values()) {
      for (const byMaterial of byPart.values()) {
        for (const g of byMaterial.values()) {
          g.first = first;
          first += g.rows.length;
          groups.push(g);
        }
      }
    }
  }
  return { groups, instances, skipped, ignored };
}
