import { INVALID_HANDLE } from './handles.ts';
import { LIGHT_BYTES, TINT_BYTES, batchWellFormed } from './changes.ts';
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
  /** 4 per row: r, g, b, a. The row's tint, an sRGB-encoded colour that multiplies the base colour. */
  readonly tints: Uint8Array;
  /** 2 per row: sun, sky. The row's light sample, 255 = open. */
  readonly lights: Uint8Array;
}

export interface RenderWorld {
  apply(b: WorldChangeBatch): { ok: true; revision: number } | { ok: false; refusal: ApplyRefusal };
  /** 0 before the first batch. */
  revision(): number;
  view(): RenderWorldView;
  /** Bytes of the world's row arrays (allocated for its capacity); the handle-to-row index is not counted. */
  byteLength(): number;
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
  const tints = new Uint8Array(capacity * TINT_BYTES);
  const lights = new Uint8Array(capacity * LIGHT_BYTES);
  const rowOf = new Map<number, number>();
  let count = 0;
  let revision = 0;

  const view: RenderWorldView = {
    get count() {
      return count;
    },
    handles, entityIds, meshes, materials, parts, boundsRadii, transforms, tints, lights,
  };

  const refuse = (reason: ApplyRefusal['reason'], index: number) => ({ ok: false as const, refusal: { reason, index } });

  return {
    /**
     * Applies one batch atomically: the whole batch is validated first, and a refused batch changes nothing. Array
     * lengths that disagree with the handle counts are 'malformed' (index 0), checked before the revision.
     * Order inside a batch: 1. destroys, 2. creates, 3. transforms, 4. setAttributes.
     * Capacity is checked on the net count (live - destroys + creates <= capacity), so a batch may destroy and
     * create in the same revision to make room. A transform or a setAttributes entry may name a handle created in the
     * same batch. setAttributes replaces a live row's tint and light sample and leaves the rest of the row alone; a
     * handle it names that is not live after the batch's destroys and creates is 'stale-handle' (setAttributes
     * index), like any other unknown handle.
     * A handle destroyed in a batch may not also be created ('duplicate-handle', create index) or transformed
     * ('stale-handle', transform index) in it. A create naming handle 0 is 'stale-handle'.
     * `index` in a refusal is the position within the entry's own section (create, transform or destroy).
     */
    apply(b) {
      // A batch a JavaScript caller shaped wrongly (a section missing) is malformed too: it answers, it never throws.
      let wellFormed = false;
      try {
        wellFormed = batchWellFormed(b);
      } catch {
        wellFormed = false;
      }
      if (!wellFormed) return refuse('malformed', 0);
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
      for (let i = 0; i < b.setAttributes.handles.length; i++) {
        if (!live.has(b.setAttributes.handles[i])) return refuse('stale-handle', i);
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
          tints.copyWithin(r * TINT_BYTES, last * TINT_BYTES, (last + 1) * TINT_BYTES);
          lights.copyWithin(r * LIGHT_BYTES, last * LIGHT_BYTES, (last + 1) * LIGHT_BYTES);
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
        tints.set(cr.tints.subarray(i * TINT_BYTES, (i + 1) * TINT_BYTES), r * TINT_BYTES);
        lights.set(cr.lights.subarray(i * LIGHT_BYTES, (i + 1) * LIGHT_BYTES), r * LIGHT_BYTES);
      }
      for (let i = 0; i < b.transform.handles.length; i++) {
        const r = rowOf.get(b.transform.handles[i]) as number;
        transforms.set(b.transform.transforms.subarray(i * 16, i * 16 + 16), r * 16);
      }
      const attributes = b.setAttributes;
      for (let i = 0; i < attributes.handles.length; i++) {
        const r = rowOf.get(attributes.handles[i]) as number;
        tints.set(attributes.tints.subarray(i * TINT_BYTES, (i + 1) * TINT_BYTES), r * TINT_BYTES);
        lights.set(attributes.lights.subarray(i * LIGHT_BYTES, (i + 1) * LIGHT_BYTES), r * LIGHT_BYTES);
      }
      revision = b.revision;
      return { ok: true as const, revision };
    },
    revision: () => revision,
    view: () => view,
    byteLength: () =>
      handles.byteLength + entityIds.byteLength + meshes.byteLength + materials.byteLength + parts.byteLength + boundsRadii.byteLength + transforms.byteLength
      + tints.byteLength + lights.byteLength,
  };
}
