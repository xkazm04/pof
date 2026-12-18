/**
 * Resource-batch rules every executor applies (shared so no two can disagree): `seq` must be the applied seq + 1,
 * starting at 1, else `seq-gap`; every command must meet `commandViolation`'s rules, else `failed`; a `release`
 * of an id not held at that point of the batch answers `unknown-id`. The first broken rule in command order wins.
 * A refused batch changes nothing. `check` only reads; the executor stages the commands (`stageResources`),
 * commits them, then `commit`s the ledger.
 */
import type { ResourceBatch, ResourceCommand } from './resources.ts';
import { commandViolation } from './resources.ts';

export type BatchRefusal = { ok: false; reason: 'seq-gap' | 'unknown-id' | 'failed'; detail: string };

export interface HeldIds {
  mesh: Iterable<number>;
  material: Iterable<number>;
}

export interface ResourceLedger {
  /** The last applied seq; 0 before the first batch. */
  seq(): number;
  /** Validates `b` against the applied seq, the command rules and the held ids, changing nothing. */
  check(b: ResourceBatch, held: HeldIds): { ok: true; commands: ResourceCommand[] } | BatchRefusal;
  /** Records `b` as applied. Call only after `check` accepted it and its commands were committed. */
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
      for (let i = 0; i < b.commands.length; i++) {
        const c = b.commands[i];
        const broken = commandViolation(c, i);
        if (broken !== undefined) return { ok: false, reason: 'failed', detail: broken };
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

export type MeshCommand = Extract<ResourceCommand, { op: 'createMesh' }>;
export type MaterialCommand = Extract<ResourceCommand, { op: 'createMaterial' }>;

/** How an executor makes and frees its own objects for one mesh or material. `create*` may throw. */
export interface ResourceOps<M, T> {
  createMesh(c: MeshCommand, index: number): M;
  createMaterial(c: MaterialCommand, index: number): T;
  destroyMesh(m: M): void;
  destroyMaterial(t: T): void;
}

/** A batch whose objects exist but are not yet in the executor's maps. Exactly one of the two is called. */
export interface StagedResources {
  /** Puts the batch into the maps and frees the objects it replaced or released. Never throws. */
  commit(): void;
  /** Frees every object the batch created; the maps were never touched. Never throws. */
  abort(): void;
}

const quietly = (f: () => void): void => {
  try {
    f();
  } catch {
    // Freeing an object that a lost device already took is not an error worth reporting.
  }
};

/**
 * Creates every new object of an accepted batch without touching `meshes` or `materials`, so `failed` can mean
 * nothing changed: if a `create*` throws, everything this batch created is freed and the answer names the command.
 * Otherwise the caller checks what it can (a GPU error scope, a GL error) and then commits or aborts.
 */
export function stageResources<M, T>(
  commands: readonly ResourceCommand[], maps: { meshes: Map<number, M>; materials: Map<number, T> }, ops: ResourceOps<M, T>,
): { ok: true; staged: StagedResources } | { ok: false; detail: string } {
  const meshes = new Map(maps.meshes);
  const materials = new Map(maps.materials);
  const created: { mesh: M[]; material: T[] } = { mesh: [], material: [] };
  const retired: { mesh: M[]; material: T[] } = { mesh: [], material: [] };
  const abort = (): void => {
    for (const m of created.mesh) quietly(() => ops.destroyMesh(m));
    for (const t of created.material) quietly(() => ops.destroyMaterial(t));
  };
  for (let i = 0; i < commands.length; i++) {
    const c = commands[i];
    try {
      if (c.op === 'createMesh') {
        const m = ops.createMesh(c, i);
        created.mesh.push(m);
        const old = meshes.get(c.id);
        if (old !== undefined) retired.mesh.push(old);
        meshes.set(c.id, m);
      } else if (c.op === 'createMaterial') {
        const t = ops.createMaterial(c, i);
        created.material.push(t);
        const old = materials.get(c.id);
        if (old !== undefined) retired.material.push(old);
        materials.set(c.id, t);
      } else if (c.kind === 'mesh') {
        const old = meshes.get(c.id);
        if (old !== undefined) retired.mesh.push(old);
        meshes.delete(c.id);
      } else {
        const old = materials.get(c.id);
        if (old !== undefined) retired.material.push(old);
        materials.delete(c.id);
      }
    } catch (e) {
      abort();
      return { ok: false, detail: `command ${i}: ${e instanceof Error ? e.message : String(e)}` };
    }
  }
  return {
    ok: true,
    staged: {
      commit() {
        maps.meshes.clear();
        for (const [k, v] of meshes) maps.meshes.set(k, v);
        maps.materials.clear();
        for (const [k, v] of materials) maps.materials.set(k, v);
        for (const m of retired.mesh) quietly(() => ops.destroyMesh(m));
        for (const t of retired.material) quietly(() => ops.destroyMaterial(t));
      },
      abort,
    },
  };
}
