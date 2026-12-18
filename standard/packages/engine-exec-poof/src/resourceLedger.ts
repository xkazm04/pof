/**
 * The resource-batch rules, shared by both backends so they cannot disagree: `seq` must be the applied seq + 1,
 * starting at 1 (else `seq-gap`); a `release` of an id not held at that point of the batch answers `unknown-id`;
 * a refused batch changes nothing. `check` only reads; the backend applies the commands and then `commit`s.
 */
import type { ResourceBatch, ResourceCommand } from '@pof-std/engine-render3d';

export type BatchRefusal = { ok: false; reason: 'seq-gap' | 'unknown-id'; detail: string };

export interface HeldIds {
  mesh: Iterable<number>;
  material: Iterable<number>;
}

export interface ResourceLedger {
  /** The last applied seq; 0 before the first batch. */
  seq(): number;
  /** Validates `b` against the applied seq and the held ids, changing nothing. */
  check(b: ResourceBatch, held: HeldIds): { ok: true; commands: ResourceCommand[] } | BatchRefusal;
  /** Records `b` as applied. Call only after `check` accepted it and its commands were applied. */
  commit(b: ResourceBatch): void;
}

export function createResourceLedger(): ResourceLedger {
  let applied = 0;
  return {
    seq: () => applied,
    check(b, held) {
      if (b.seq !== applied + 1) return { ok: false, reason: 'seq-gap', detail: `expected seq ${applied + 1}, got ${b.seq}` };
      // Walk the batch against a shadow of the held ids, so a release of an id created earlier in it is accepted.
      const shadow = { mesh: new Set(held.mesh), material: new Set(held.material) };
      for (const c of b.commands) {
        if (c.op === 'createMesh') shadow.mesh.add(c.id);
        else if (c.op === 'createMaterial') shadow.material.add(c.id);
        else if (!shadow[c.kind].delete(c.id)) {
          return { ok: false, reason: 'unknown-id', detail: `release of ${c.kind} ${c.id}, which is not held` };
        }
      }
      return { ok: true, commands: b.commands };
    },
    commit(b) {
      applied = b.seq;
    },
  };
}
