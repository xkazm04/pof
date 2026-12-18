import { INVALID_HANDLE } from './handles.ts';
import type { WorldChangeBatch } from './changes.ts';

export type ApplyRefusal = { reason: 'revision-gap' | 'duplicate-handle' | 'stale-handle' | 'capacity'; index: number };

export interface RenderWorldView {
  /** Live instances; they occupy dense rows 0..count-1. */
  readonly count: number;
  readonly handles: Uint32Array;
  readonly entityIds: Uint32Array;
  readonly meshes: Uint32Array;
  readonly materials: Uint32Array;
  readonly boundsRadii: Float32Array;
  readonly transforms: Float32Array;
}

export interface RenderWorld {
  apply(b: WorldChangeBatch): { ok: true; revision: number } | { ok: false; refusal: ApplyRefusal };
  /** 0 before the first batch. */
  revision(): number;
  view(): RenderWorldView;
}

/** `capacity` is the maximum number of live instances. The caller owns handle allocation. */
export function createRenderWorld(capacity: number): RenderWorld {
  const handles = new Uint32Array(capacity);
  const entityIds = new Uint32Array(capacity);
  const meshes = new Uint32Array(capacity);
  const materials = new Uint32Array(capacity);
  const boundsRadii = new Float32Array(capacity);
  const transforms = new Float32Array(capacity * 16);
  const rowOf = new Map<number, number>();
  let count = 0;
  let revision = 0;

  const view: RenderWorldView = {
    get count() {
      return count;
    },
    handles, entityIds, meshes, materials, boundsRadii, transforms,
  };

  const refuse = (reason: ApplyRefusal['reason'], index: number) => ({ ok: false as const, refusal: { reason, index } });

  return {
    apply(b) {
      if (b.revision !== revision + 1) return refuse('revision-gap', 0);
      // Validate the whole batch against a shadow of the live set before writing anything.
      const live = new Set(rowOf.keys());
      const cr = b.create;
      for (let i = 0; i < cr.handles.length; i++) {
        const h = cr.handles[i];
        if (h === INVALID_HANDLE) return refuse('stale-handle', i);
        if (live.has(h)) return refuse('duplicate-handle', i);
        if (live.size >= capacity) return refuse('capacity', i);
        live.add(h);
      }
      for (let i = 0; i < b.transform.handles.length; i++) {
        if (!live.has(b.transform.handles[i])) return refuse('stale-handle', i);
      }
      for (let i = 0; i < b.destroy.handles.length; i++) {
        if (!live.delete(b.destroy.handles[i])) return refuse('stale-handle', i);
      }

      for (let i = 0; i < cr.handles.length; i++) {
        const r = count++;
        rowOf.set(cr.handles[i], r);
        handles[r] = cr.handles[i];
        entityIds[r] = cr.entityIds[i];
        meshes[r] = cr.meshes[i];
        materials[r] = cr.materials[i];
        boundsRadii[r] = cr.boundsRadii[i];
        transforms.set(cr.transforms.subarray(i * 16, i * 16 + 16), r * 16);
      }
      for (let i = 0; i < b.transform.handles.length; i++) {
        const r = rowOf.get(b.transform.handles[i]) as number;
        transforms.set(b.transform.transforms.subarray(i * 16, i * 16 + 16), r * 16);
      }
      for (const h of b.destroy.handles) {
        const r = rowOf.get(h) as number;
        const last = --count;
        if (r !== last) {
          const moved = handles[last];
          handles[r] = moved;
          entityIds[r] = entityIds[last];
          meshes[r] = meshes[last];
          materials[r] = materials[last];
          boundsRadii[r] = boundsRadii[last];
          transforms.copyWithin(r * 16, last * 16, last * 16 + 16);
          rowOf.set(moved, r);
        }
        rowOf.delete(h);
      }
      revision = b.revision;
      return { ok: true as const, revision };
    },
    revision: () => revision,
    view: () => view,
  };
}
