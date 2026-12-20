/**
 * What a frame draws: rules every executor applies (shared so no two can disagree). No byte layout and no graphics API
 * here: each executor packs and draws.
 *
 * The colour plan. With a locked list, draw exactly its live handles, each at the list's LOD for it; a handle that is
 * not live is ignored and counted in `ignored`. Without one, draw every live instance at LOD 0. A LOD past the mesh's
 * last draws the last. A row is skipped and counted when its mesh or material is absent, when its material is not ready
 * (a texture it names is not held), when it names a part its mesh does not have, or when its material reads a vertex
 * tangent (`needsTangent`) and its mesh's layout has none (`terrain`). The rest are grouped by mesh, then
 * LOD, then part, then material, first seen first at each level, one draw call per group. A locked list may name a
 * handle more than once: the row is drawn once per occurrence, so a frame's instances are bounded by the list's length,
 * not by the world's capacity.
 *
 * The shadow plan, only when the frame carries a shadow block: exactly the live handles of the caster list, each at the
 * list's LOD for it and through the part the list names for it (`ROW_PART`, 0xffff: the row's own part). It is
 * independent of the colour list: a caster the colour pass does not draw still casts, and a colour row that is not
 * listed casts nothing. A caster is skipped and counted when its mesh is absent, when its material is absent (its
 * coverage is then unknown), when the part does not exist, or when its material is `masked` and the base-colour texture
 * it names is not held. An `opaque` caster needs no texture and no material state: opaque casters are grouped by mesh,
 * LOD and part alone, whatever their materials are. A `masked` caster is drawn with its material, which cuts by the
 * base colour's alpha as in the colour pass: masked casters are grouped by mesh, LOD, part and material. Groups come
 * first seen first at each level, as in the colour plan.
 *
 * A list whose arrays differ in length throws a RangeError in the frame encoder's words (`draw list handles and lods
 * disagree`, `shadow caster list handles, lods and parts disagree`); an executor never reaches that, because
 * `frameViolation` refuses such a frame first.
 */
import { ROW_PART } from './frame.ts';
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

/**
 * One draw call of the shadow pass. An opaque group has no `material` and `materialId` 0; a masked group carries its
 * material, whose base-colour alpha decides coverage.
 */
export interface ShadowGroup<M, T> {
  mesh: M;
  lod: number;
  part: number;
  masked: boolean;
  material?: T;
  materialId: number;
  first: number;
  rows: number[];
}

export interface ShadowPlan<M, T> {
  groups: ShadowGroup<M, T>[];
  /** Casters in the groups. */
  instances: number;
  /** Live casters the list named that were not drawn: absent mesh or material, no such part, or a masked material without its base colour. */
  skipped: number;
  /** Handles of the caster list that are not live. */
  ignored: number;
}

export interface DrawPlan<M, T> {
  groups: DrawGroup<M, T>[];
  /** Instances in the groups. */
  instances: number;
  /** Live rows the frame asked for that were not drawn: absent mesh or material, material not ready, no such part, or a tangent-space material on a mesh without tangents. */
  skipped: number;
  /** Handles of the locked list that are not live. */
  ignored: number;
  /** Present exactly when the frame carries a shadow block. */
  shadow?: ShadowPlan<M, T>;
}

/**
 * What `planDraw` needs to know of a held material: itself, whether every texture it names is held (`materialReady`),
 * whether its coverage is `masked` (omitted: opaque) and, for a masked one, whether its base-colour texture is held
 * (omitted: as `ready`), and whether it reads a vertex tangent (`needsTangent`; omitted: no).
 */
export interface MaterialPresence<T> {
  material: T;
  ready: boolean;
  needsTangent?: boolean;
  masked?: boolean;
  baseColorReady?: boolean;
}

/** handle -> row of the live instances. */
function rowIndex(view: RenderWorldView): Map<number, number> {
  const rowOf = new Map<number, number>();
  for (let r = 0; r < view.count; r++) rowOf.set(view.handles[r], r);
  return rowOf;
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
  const rowOf = rowIndex(view);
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

/** The groups of a mesh, LOD, part, key tree in first-seen order, each given its first instance index. */
function flatten<G extends { first: number; rows: number[] }>(tree: Map<unknown, Map<number, Map<number, Map<number, G>>>>): G[] {
  const groups: G[] = [];
  let first = 0;
  for (const byLod of tree.values()) {
    for (const byPart of byLod.values()) {
      for (const byKey of byPart.values()) {
        for (const g of byKey.values()) {
          g.first = first;
          first += g.rows.length;
          groups.push(g);
        }
      }
    }
  }
  return groups;
}

/** A held mesh as `planDraw` reads it: its LOD and part counts, and whether its layout has tangents (omitted: it has). */
export interface MeshPresence<M> { mesh: M; lods: number; parts: number; tangents?: boolean }
type MeshOf<M> = (id: number) => MeshPresence<M> | undefined;
type MaterialOf<T> = (id: number) => MaterialPresence<T> | undefined;

/** The shadow plan of a frame that carries a shadow block; see the file comment. */
function planShadow<M, T>(view: RenderWorldView, f: FrameRequest, meshOf: MeshOf<M>, materialOf: MaterialOf<T>): ShadowPlan<M, T> {
  const list = (f.shadow as NonNullable<FrameRequest['shadow']>).draw;
  if (list.handles.length !== list.lods.length || list.handles.length !== list.parts.length) throw new RangeError('shadow caster list handles, lods and parts disagree');
  const rowOf = rowIndex(view);
  const tree = new Map<M, Map<number, Map<number, Map<number, ShadowGroup<M, T>>>>>();
  let instances = 0;
  let skipped = 0;
  let ignored = 0;
  list.handles.forEach((h, i) => {
    const r = rowOf.get(h);
    if (r === undefined) {
      ignored++;
      return;
    }
    const mesh = meshOf(view.meshes[r]);
    const materialId = view.materials[r];
    const material = mesh === undefined ? undefined : materialOf(materialId);
    const part = list.parts[i] === ROW_PART ? view.parts[r] : list.parts[i];
    const masked = material?.masked === true;
    if (mesh === undefined || material === undefined || part >= mesh.parts || (masked && !(material.baseColorReady ?? material.ready))) {
      skipped++;
      return;
    }
    const lod = Math.min(list.lods[i], mesh.lods - 1);
    const byKey = child(child(child(tree, mesh.mesh, () => new Map()), lod, () => new Map()), part, () => new Map());
    // Key 0 is the opaque group of this mesh, LOD and part: a material id is never 0.
    const group = child(byKey, masked ? materialId : 0, (): ShadowGroup<M, T> => (masked
      ? { mesh: mesh.mesh, lod, part, masked: true, material: material.material, materialId, first: 0, rows: [] }
      : { mesh: mesh.mesh, lod, part, masked: false, materialId: 0, first: 0, rows: [] }));
    group.rows.push(r);
    instances++;
  });
  return { groups: flatten(tree), instances, skipped, ignored };
}

/**
 * Plans the frame: the colour groups by mesh, LOD, part and material in first-seen order and, when the frame carries a
 * shadow block, the shadow plan as `shadow`. `meshOf` answers the executor's mesh with its LOD and part counts,
 * `materialOf` its material and what the plan needs to know of it (`MaterialPresence`); either answers undefined for an
 * absent resource.
 */
export function planDraw<M, T>(view: RenderWorldView, f: FrameRequest, meshOf: MeshOf<M>, materialOf: MaterialOf<T>): DrawPlan<M, T> {
  const tree = new Map<M, Map<number, Map<number, Map<number, DrawGroup<M, T>>>>>();
  const { rows, lods, ignored } = listed(view, f);
  let skipped = 0;
  let instances = 0;
  rows.forEach((r, i) => {
    const mesh = meshOf(view.meshes[r]);
    const materialId = view.materials[r];
    const material = mesh === undefined ? undefined : materialOf(materialId);
    const part = view.parts[r];
    const noTangent = material?.needsTangent === true && mesh?.tangents === false;
    if (mesh === undefined || material === undefined || !material.ready || part >= mesh.parts || noTangent) {
      skipped++;
      return;
    }
    const lod = Math.min(lods[i], mesh.lods - 1);
    const byMaterial = child(child(child(tree, mesh.mesh, () => new Map()), lod, () => new Map()), part, () => new Map());
    child(byMaterial, materialId, () => ({ mesh: mesh.mesh, lod, part, material: material.material, materialId, first: 0, rows: [] })).rows.push(r);
    instances++;
  });
  const plan: DrawPlan<M, T> = { groups: flatten(tree), instances, skipped, ignored };
  if (f.shadow !== undefined) plan.shadow = planShadow(view, f, meshOf, materialOf);
  return plan;
}
