import { INVALID_HANDLE } from './handles.ts';
import type { WorldChangeBatch } from './changes.ts';

/** 'malformed': the batch's arrays disagree with its handle counts (index 0), checked before anything else. */
export type ApplyRefusal = { reason: 'malformed' | 'revision-gap' | 'duplicate-handle' | 'stale-handle' | 'capacity'; index: number };

export interface RenderWorldView {
  /** Live instances; they occupy dense rows 0..count-1. */
  readonly count: number;
  readonly handles: Uint32Array;
  readonly entityIds: Uint32Array;
  readonly meshes: Uint32Array;
  readonly materials: Uint32Array;
  /** The part of its mesh each row draws. */
  readonly parts: Uint32Array;
  /** Radius of a sphere about the transform's translation that holds the instance. */
  readonly boundsRadii: Float32Array;
  readonly transforms: Float32Array;
}

export interface RenderWorld {
  apply(b: WorldChangeBatch): { ok: true; revision: number } | { ok: false; refusal: ApplyRefusal };
  /** 0 before the first batch. */
  revision(): number;
  view(): RenderWorldView;
  /** Bytes of the world's row arrays (allocated for its capacity); the handle-to-row index is not counted. */
  byteLength(): number;
}

/** true when every array of `b` has the length its handle counts say. */
function wellFormed(b: WorldChangeBatch): boolean {
  const c = b.create.handles.length;
  const cr = b.create;
  return cr.entityIds.length === c && cr.meshes.length === c && cr.materials.length === c && cr.parts.length === c && cr.boundsRadii.length === c
    && cr.transforms.length === c * 16 && b.transform.transforms.length === b.transform.handles.length * 16;
}

/** `capacity` is the maximum number of live instances. The caller owns handle allocation. */
export function createRenderWorld(capacity: number): RenderWorld {
  const handles = new Uint32Array(capacity);
  const entityIds = new Uint32Array(capacity);
  const meshes = new Uint32Array(capacity);
  const materials = new Uint32Array(capacity);
  const parts = new Uint32Array(capacity);
  const boundsRadii = new Float32Array(capacity);
  const transforms = new Float32Array(capacity * 16);
  const rowOf = new Map<number, number>();
  let count = 0;
  let revision = 0;

  const view: RenderWorldView = {
    get count() {
      return count;
    },
    handles, entityIds, meshes, materials, parts, boundsRadii, transforms,
  };

  const refuse = (reason: ApplyRefusal['reason'], index: number) => ({ ok: false as const, refusal: { reason, index } });

  return {
    /**
     * Applies one batch atomically: the whole batch is validated first, and a refused batch changes nothing. Array
     * lengths that disagree with the handle counts are 'malformed' (index 0), checked before the revision.
     * Order inside a batch: 1. destroys, 2. creates, 3. transforms.
     * Capacity is checked on the net count (live - destroys + creates <= capacity), so a batch may destroy and
     * create in the same revision to make room. A transform may name a handle created in the same batch.
     * A handle destroyed in a batch may not also be created ('duplicate-handle', create index) or transformed
     * ('stale-handle', transform index) in it. A create naming handle 0 is 'stale-handle'.
     * `index` in a refusal is the position within the entry's own section (create, transform or destroy).
     */
    apply(b) {
      if (!wellFormed(b)) return refuse('malformed', 0);
      if (b.revision !== revision + 1) return refuse('revision-gap', 0);
      // Validate the whole batch against a shadow of the live set before writing anything.
      const live = new Set(rowOf.keys());
      const destroyed = new Set<number>();
      for (let i = 0; i < b.destroy.handles.length; i++) {
        const h = b.destroy.handles[i];
        if (!live.delete(h)) return refuse('stale-handle', i);
        destroyed.add(h);
      }
      const cr = b.create;
      for (let i = 0; i < cr.handles.length; i++) {
        const h = cr.handles[i];
        if (h === INVALID_HANDLE) return refuse('stale-handle', i);
        if (live.has(h) || destroyed.has(h)) return refuse('duplicate-handle', i);
        if (live.size >= capacity) return refuse('capacity', i);
        live.add(h);
      }
      for (let i = 0; i < b.transform.handles.length; i++) {
        if (!live.has(b.transform.handles[i])) return refuse('stale-handle', i);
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
          parts[r] = parts[last];
          boundsRadii[r] = boundsRadii[last];
          transforms.copyWithin(r * 16, last * 16, last * 16 + 16);
          rowOf.set(moved, r);
        }
        rowOf.delete(h);
      }
      for (let i = 0; i < cr.handles.length; i++) {
        const r = count++;
        rowOf.set(cr.handles[i], r);
        handles[r] = cr.handles[i];
        entityIds[r] = cr.entityIds[i];
        meshes[r] = cr.meshes[i];
        materials[r] = cr.materials[i];
        parts[r] = cr.parts[i];
        boundsRadii[r] = cr.boundsRadii[i];
        transforms.set(cr.transforms.subarray(i * 16, i * 16 + 16), r * 16);
      }
      for (let i = 0; i < b.transform.handles.length; i++) {
        const r = rowOf.get(b.transform.handles[i]) as number;
        transforms.set(b.transform.transforms.subarray(i * 16, i * 16 + 16), r * 16);
      }
      revision = b.revision;
      return { ok: true as const, revision };
    },
    revision: () => revision,
    view: () => view,
    byteLength: () =>
      handles.byteLength + entityIds.byteLength + meshes.byteLength + materials.byteLength + parts.byteLength + boundsRadii.byteLength + transforms.byteLength,
  };
}
