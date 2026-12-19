/**
 * Resource-batch rules every executor applies (shared so no two can disagree): `seq` must be the applied seq + 1,
 * starting at 1, else `seq-gap`; every command must meet `commandViolation`'s rules, else `failed`; a `release`
 * of an id not held at that point of the batch answers `unknown-id`. The first broken rule in command order wins.
 * A refused batch changes nothing. `check` only reads; the executor stages the commands (`stageResources`),
 * commits them, then `commit`s the ledger. `busy` (a call while another has not settled) is the executor's own
 * answer: the ledger never sees an overlapping batch.
 *
 * A material may name a texture that is not held, and a held texture may be released while a material names it:
 * neither is a refusal. The presence rule (`planDraw`) makes that material's rows skip instead.
 */
import type { ResourceBatch, ResourceCommand } from './resources.ts';
import { commandViolation } from './resources.ts';

export type BatchRefusal = { ok: false; reason: 'seq-gap' | 'unknown-id' | 'failed'; detail: string };

export interface HeldIds {
  mesh: Iterable<number>;
  material: Iterable<number>;
  texture: Iterable<number>;
}

export interface ResourceLedger {
  /** The last applied seq; 0 before the first batch. */
  seq(): number;
  /**
   * Validates `b` against the applied seq, the command rules and the held ids, changing nothing. `limits` is the
   * executor's own (its `maxTextureSize`); without it the texture side limit is not checked.
   */
  check(b: ResourceBatch, held: HeldIds, limits?: { maxTextureSize: number }): { ok: true; commands: ResourceCommand[] } | BatchRefusal;
  /** Records `b` as applied. Call only after `check` accepted it and its commands were committed. */
  commit(b: ResourceBatch): void;
}

export function createResourceLedger(): ResourceLedger {
  let applied = 0;
  return {
    seq: () => applied,
    check(b, held, limits) {
      if (b.seq !== applied + 1) return { ok: false, reason: 'seq-gap', detail: `expected seq ${applied + 1}, got ${b.seq}` };
      // Walk the batch against a shadow of the held ids, so a release of an id created earlier in it is accepted.
      const shadow = { mesh: new Set(held.mesh), material: new Set(held.material), texture: new Set(held.texture) };
      for (let i = 0; i < b.commands.length; i++) {
        const c = b.commands[i];
        const broken = commandViolation(c, i, limits);
        if (broken !== undefined) return { ok: false, reason: 'failed', detail: broken };
        if (c.op === 'createMesh') shadow.mesh.add(c.id);
        else if (c.op === 'createMaterial') shadow.material.add(c.id);
        else if (c.op === 'createTexture') shadow.texture.add(c.id);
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
export type TextureCommand = Extract<ResourceCommand, { op: 'createTexture' }>;

/** How an executor makes and frees its own objects for one mesh, material or texture. `create*` may throw. */
export interface ResourceOps<M, T, X> {
  createMesh(c: MeshCommand, index: number): M;
  createMaterial(c: MaterialCommand, index: number): T;
  createTexture(c: TextureCommand, index: number): X;
  destroyMesh(m: M): void;
  destroyMaterial(t: T): void;
  destroyTexture(x: X): void;
}

/** The executor's maps of held objects, by id. */
export interface ResourceMaps<M, T, X> {
  meshes: Map<number, M>;
  materials: Map<number, T>;
  textures: Map<number, X>;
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
 * Creates every new object of an accepted batch without touching the maps, so `failed` can mean nothing changed: if
 * a `create*` throws, everything this batch created is freed and the answer names the command. Otherwise the caller
 * checks what it can (a GPU error scope, a GL error) and then commits or aborts. Creating under a held id replaces
 * the old object at commit; until then, and after an abort, the old one stays in the maps.
 */
export function stageResources<M, T, X>(
  commands: readonly ResourceCommand[], maps: ResourceMaps<M, T, X>, ops: ResourceOps<M, T, X>,
): { ok: true; staged: StagedResources } | { ok: false; detail: string } {
  const next = { mesh: new Map(maps.meshes), material: new Map(maps.materials), texture: new Map(maps.textures) };
  const created: { mesh: M[]; material: T[]; texture: X[] } = { mesh: [], material: [], texture: [] };
  const retired: { mesh: M[]; material: T[]; texture: X[] } = { mesh: [], material: [], texture: [] };
  const free = (set: { mesh: M[]; material: T[]; texture: X[] }): void => {
    for (const m of set.mesh) quietly(() => ops.destroyMesh(m));
    for (const t of set.material) quietly(() => ops.destroyMaterial(t));
    for (const x of set.texture) quietly(() => ops.destroyTexture(x));
  };
  /** Puts `obj` under `id` in one kind's next map, retiring what it replaces. */
  const put = <V>(map: Map<number, V>, made: V[], gone: V[], id: number, obj: V): void => {
    made.push(obj);
    const old = map.get(id);
    if (old !== undefined) gone.push(old);
    map.set(id, obj);
  };
  const drop = <V>(map: Map<number, V>, gone: V[], id: number): void => {
    const old = map.get(id);
    if (old !== undefined) gone.push(old);
    map.delete(id);
  };
  for (let i = 0; i < commands.length; i++) {
    const c = commands[i];
    try {
      if (c.op === 'createMesh') put(next.mesh, created.mesh, retired.mesh, c.id, ops.createMesh(c, i));
      else if (c.op === 'createMaterial') put(next.material, created.material, retired.material, c.id, ops.createMaterial(c, i));
      else if (c.op === 'createTexture') put(next.texture, created.texture, retired.texture, c.id, ops.createTexture(c, i));
      else if (c.kind === 'mesh') drop(next.mesh, retired.mesh, c.id);
      else if (c.kind === 'material') drop(next.material, retired.material, c.id);
      else drop(next.texture, retired.texture, c.id);
    } catch (e) {
      free(created);
      return { ok: false, detail: `command ${i}: ${e instanceof Error ? e.message : String(e)}` };
    }
  }
  const replace = <V>(target: Map<number, V>, source: Map<number, V>): void => {
    target.clear();
    for (const [k, v] of source) target.set(k, v);
  };
  return {
    ok: true,
    staged: {
      commit() {
        replace(maps.meshes, next.mesh);
        replace(maps.materials, next.material);
        replace(maps.textures, next.texture);
        free(retired);
      },
      abort: () => free(created),
    },
  };
}
