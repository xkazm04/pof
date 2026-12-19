/**
 * The request pipeline: what one resource generation costs before it is fetched (the ledger's reservation, rule 6),
 * the fetch and decode it runs (a texture's level suffix as one range when the blob allows it, else the whole blob;
 * a mesh or heightfield blob whole), and the byte counts of the result. A job never touches the residency machine or
 * the ledger: `createRequestPipeline` applies its outcome in the tick that harvests it, in key order, so the order of
 * state changes does not depend on when promises settle. The pipeline owns each generation's reservation from its
 * start until it is released.
 */
import type { HeightfieldResource, MeshResource, TextureResource } from '@pof-std/contracts';
import { levelBytes, type MeshCommand, type TextureCommand, type TextureTarget } from '@pof-std/engine-render3d';
import { suffixRange, uastcLevelBytes } from '@pof-std/engine-world';
import type { ChunkSource } from './chunks.ts';
import type { DecodeService, TerrainOptions } from './decodeService.ts';
import type { Bytes, MemoryLedger, Reservation } from './memoryLedger.ts';
import type { Residency } from './residency.ts';

/** Which copies of an uploaded resource the executor keeps (rule 6). */
export interface Retention { gpu: boolean; meshCpu: boolean; textureCpu: boolean }

/** One wanted resource: a texture by sha256 at a base level, a `pms1` mesh by sha256, or a terrain variant. */
export type WantSpec =
  | { kind: 'texture'; descriptor: TextureResource; baseLevel: number; priority: number }
  | { kind: 'mesh'; descriptor: MeshResource; baseLevel: 0; priority: number }
  | { kind: 'terrain'; heightfield: HeightfieldResource; options: TerrainOptions; baseLevel: 0; priority: number };

export interface Estimate { compressed: number; scratch: number; decoded: number; steady: Bytes; peak: number }

const sum = (b: Bytes): number => Object.values(b).reduce((a, v) => a + (v ?? 0), 0);

/** The steady bytes of `bytes` held once per copy the executor keeps. */
function steadyOf(bytes: number, cpu: boolean, r: Retention): Bytes {
  const out: Bytes = {};
  if (r.gpu) out.gpu = bytes;
  if (cpu) out.cpuRetained = bytes;
  return out;
}

/** The byte count of a terrain mesh `buildTerrainMesh` makes, without building it. */
function terrainBytes(h: HeightfieldResource, o: TerrainOptions): { arrays: number; parts: number } {
  const n = (h.samples - 1) / o.stride;
  const ring = o.skirtMetres > 0 ? 4 * n : 0;
  const vertices = (n + 1) * (n + 1) + ring;
  const indices = n * n * 6 + ring * 6;
  const parts = o.partCells === undefined ? 1 : (n / o.partCells) ** 2;
  return { arrays: vertices * 20 + indices * (vertices <= 65535 ? 2 : 4), parts: parts * 8 };
}

/**
 * The peak a generation reserves: for a texture at level k the compressed range, the largest level inflated (scratch),
 * every level transcoded (decoded) and the steady copies; for a mesh or terrain the blob, the decoded command and the
 * steady copies of its vertex and index bytes.
 */
export function estimate(spec: WantSpec, base: number, target: TextureTarget, r: Retention): Estimate {
  if (spec.kind === 'texture') {
    const d = spec.descriptor;
    let levels = 0;
    for (let k = base; k < d.levels.length; k++) levels += levelBytes(target, d.width, d.height, k);
    const compressed = suffixRange(d, base)?.bytes ?? d.bytes;
    const scratch = uastcLevelBytes(d.width, d.height, base);
    const steady = steadyOf(levels, r.textureCpu, r);
    return { compressed, scratch, decoded: levels, steady, peak: compressed + scratch + levels + sum(steady) };
  }
  let arrays: number;
  let parts: number;
  let compressed: number;
  if (spec.kind === 'mesh') {
    const d = spec.descriptor;
    const width = d.indexWidth === 32 || d.vertexCount > 65535 ? 4 : 2;
    arrays = d.vertexCount * 24 + d.lods.reduce((a, l) => a + l.indexCount * width, 0);
    parts = d.lods.length * d.slots.length * 8;
    compressed = d.bytes;
  } else {
    ({ arrays, parts } = terrainBytes(spec.heightfield, spec.options));
    compressed = spec.heightfield.bytes;
  }
  const steady = steadyOf(arrays, r.meshCpu, r);
  return { compressed, scratch: 0, decoded: arrays + parts, steady, peak: compressed + arrays + parts + sum(steady) };
}

/** A decoded generation, ready for a resource batch. */
export interface Decoded {
  command: Omit<TextureCommand, 'id'> | Omit<MeshCommand, 'id'>;
  /** Bytes the upload budget counts: texture levels, or mesh vertices and indices. */
  uploadBytes: number;
  /** Bytes of the decoded command, parts included. */
  decodedBytes: number;
  /** Mesh radius about its local origin; 0 for a texture. */
  radius: number;
  /** Triangles per LOD and part; empty for a texture. */
  triangles: number[][];
  ms: number;
}

/** Fetches and decodes one generation. Rejects with the chunk source's or decoder's reason. */
export async function runRequest(spec: WantSpec, base: number, deps: { chunks: ChunkSource; decode: DecodeService; target: TextureTarget }): Promise<Decoded> {
  const t0 = performance.now();
  if (spec.kind === 'texture') {
    const d = spec.descriptor;
    const s = suffixRange(d, base);
    const bytes = await deps.chunks.get(d.sha256, s && {
      offset: s.offset, bytes: s.bytes, levels: d.levels.slice(base).map((l) => ({ offset: l.offset, bytes: l.bytes, sha256: l.sha256 })),
    });
    const t = await deps.decode.texture(bytes, s === undefined, d, base, deps.target);
    const levels = t.levels.reduce((a, l) => a + l.byteLength, 0);
    return {
      command: { op: 'createTexture', target: deps.target, srgb: d.transfer === 'srgb', width: t.width, height: t.height, levels: t.levels },
      uploadBytes: levels, decodedBytes: levels, radius: 0, triangles: [], ms: performance.now() - t0,
    };
  }
  const sha = spec.kind === 'mesh' ? spec.descriptor.sha256 : spec.heightfield.sha256;
  const blob = await deps.chunks.get(sha);
  const m = spec.kind === 'mesh' ? await deps.decode.mesh(blob, spec.descriptor) : await deps.decode.terrain(blob, spec.heightfield, spec.options);
  const c = m.command;
  const arrays = c.vertices.byteLength + c.lods.reduce((a, l) => a + l.indices.byteLength, 0);
  return {
    command: c, uploadBytes: arrays, decodedBytes: arrays + c.lods.reduce((a, l) => a + l.parts.byteLength, 0), radius: m.radius,
    triangles: c.lods.map((l) => Array.from({ length: l.parts.length / 2 }, (_, p) => l.parts[p * 2 + 1] / 3)), ms: performance.now() - t0,
  };
}

/** The steady bytes of a decoded generation as the executor will hold it. */
export function steadyBytes(d: Decoded, r: Retention): Bytes {
  return steadyOf(d.uploadBytes, d.command.op === 'createTexture' ? r.textureCpu : r.meshCpu, r);
}

/** A decoded generation waiting for a resource batch. */
export interface Staged { key: string; generation: number; resource: string; spec: WantSpec; baseLevel: number; out: Decoded }

interface Job { key: string; generation: number; resource: string; spec: WantSpec; baseLevel: number; promise: Promise<void> }
type Done = { job: Job; ok: true; out: Decoded } | { job: Job; ok: false; error: string };

export interface RequestPipeline {
  /** The promises of the requests in flight; each settles when its request has finished, never rejecting. */
  inFlight(): Promise<void>[];
  /** Requests started and not yet harvested. */
  running(): number;
  /** Finished requests not yet harvested. */
  finished(): number;
  staged(): readonly Staged[];
  /** Releases stale generations that hold nothing in flight: requested ones (no reservation) and staged ones (cancelled). */
  cancelStale(): void;
  /**
   * Applies what finished, in key order: a failure is released as 'failed' and its resource named in `failed` (it is
   * requested again at once by residency, and must not start before a later tick); a generation no longer wanted is
   * released as 'cancelled'; the rest hold their decoded bytes and are staged.
   */
  harvest(): { ms: number; failed: Set<string>; count: number };
  /**
   * Starts what residency offers, by priority, up to the concurrency, skipping `skip`. Each reserves its peak first
   * (a finer level of a held texture with `replaces`, rule 6); at the first refusal it stops, and the refused
   * generation stays requested (R17).
   */
  start(wanted: ReadonlyMap<string, WantSpec>, heldKey: (resource: string) => string | undefined, skip: ReadonlySet<string>): void;
  /** Staged generations for one batch, by priority then key, within `budget` bytes (one larger than the budget goes alone). */
  pick(budget: number): Staged[];
  /** The executor accepted the batch holding these: they are usable and settle at their steady bytes. */
  uploaded(list: readonly Staged[], tick: number): void;
  /** A usable generation the executor no longer holds: retiring, released, its reservation released as 'retired'. */
  retire(key: string, generation: number): void;
  /** Live reservations owned by the pipeline. */
  reservations(): number;
  counts(): { failed: number; cancelled: number };
}

export function createRequestPipeline(o: {
  residency: Residency; ledger: MemoryLedger; chunks: ChunkSource; decode: DecodeService; target: TextureTarget; retention: Retention; concurrency: number;
}): RequestPipeline {
  const { residency, ledger } = o;
  const jobs = new Map<string, Job>();
  const done: Done[] = [];
  const reservations = new Map<string, Reservation>();
  let staged: Staged[] = [];
  let failedCount = 0;
  let cancelledCount = 0;

  /** Ends a generation that never became usable. */
  const end = (key: string, generation: number, why: 'failed' | 'cancelled'): void => {
    reservations.get(key)?.release(why);
    reservations.delete(key);
    residency.advance(key, generation, 'released');
    if (why === 'failed') failedCount++;
    else cancelledCount++;
  };

  return {
    inFlight: () => [...jobs.values()].map((j) => j.promise),
    running: () => jobs.size,
    finished: () => done.length,
    staged: () => staged,
    cancelStale() {
      const stale = new Map(residency.stale().map((s) => [s.key, s]));
      for (const s of stale.values()) if (s.state === 'requested') residency.advance(s.key, s.generation, 'released');
      staged = staged.filter((st) => {
        if (!stale.has(st.key)) return true;
        end(st.key, st.generation, 'cancelled');
        return false;
      });
    },
    harvest() {
      const failed = new Set<string>();
      let ms = 0;
      const list = done.splice(0).sort((a, b) => (a.job.key < b.job.key ? -1 : a.job.key > b.job.key ? 1 : 0));
      const stale = new Set(residency.stale().map((s) => s.key));
      for (const d of list) {
        const { key, generation, resource } = d.job;
        jobs.delete(key);
        if (!d.ok) {
          end(key, generation, 'failed');
          failed.add(resource);
          continue;
        }
        ms += d.out.ms;
        const res = reservations.get(key);
        if (stale.has(key) || !res) {
          end(key, generation, 'cancelled');
          continue;
        }
        try {
          res.hold({ decoded: d.out.decodedBytes });
        } catch {
          end(key, generation, 'failed'); // decoded larger than its reservation: the estimate was wrong, not the data
          failed.add(resource);
          continue;
        }
        if (!residency.advance(key, generation, 'decoding') || !residency.advance(key, generation, 'staged')) {
          end(key, generation, 'cancelled');
          continue;
        }
        staged.push({ key, generation, resource, spec: d.job.spec, baseLevel: d.job.baseLevel, out: d.out });
      }
      return { ms, failed, count: list.length };
    },
    start(wanted, heldKey, skip) {
      const room = o.concurrency - jobs.size;
      if (room <= 0) return;
      for (const gen of residency.next(wanted.size + 1).filter((x) => !skip.has(x.sha256)).slice(0, room)) {
        const spec = wanted.get(gen.sha256);
        if (!spec) continue;
        const est = estimate(spec, gen.baseLevel, o.target, o.retention);
        const old = heldKey(gen.sha256);
        const res = ledger.reserve(gen.key, est.peak, { admission: gen.sha256, ...(old ? { replaces: old, steadyBytes: sum(est.steady) } : {}) });
        if (!res) break;
        reservations.set(gen.key, res);
        residency.advance(gen.key, gen.generation, 'reserved');
        residency.advance(gen.key, gen.generation, 'fetching');
        res.hold({ compressed: est.compressed });
        const job: Job = { key: gen.key, generation: gen.generation, resource: gen.sha256, spec, baseLevel: gen.baseLevel, promise: Promise.resolve() };
        job.promise = runRequest(spec, gen.baseLevel, o).then(
          (out) => { done.push({ job, ok: true, out }); },
          (e: unknown) => { done.push({ job, ok: false, error: e instanceof Error ? e.message : String(e) }); },
        );
        jobs.set(gen.key, job);
      }
    },
    pick(budget) {
      const out: Staged[] = [];
      let bytes = 0;
      for (const st of [...staged].sort((a, b) => a.spec.priority - b.spec.priority || (a.key < b.key ? -1 : 1))) {
        if (out.length > 0 && bytes + st.out.uploadBytes > budget) break;
        out.push(st);
        bytes += st.out.uploadBytes;
      }
      return out;
    },
    uploaded(list, tick) {
      const keys = new Set(list.map((u) => u.key));
      staged = staged.filter((s) => !keys.has(s.key));
      for (const u of list) {
        residency.advance(u.key, u.generation, 'uploaded');
        residency.advance(u.key, u.generation, 'usable', tick);
        reservations.get(u.key)?.settle(steadyBytes(u.out, o.retention));
      }
    },
    retire(key, generation) {
      residency.advance(key, generation, 'retiring');
      residency.advance(key, generation, 'released');
      reservations.get(key)?.release('retired');
      reservations.delete(key);
    },
    reservations: () => reservations.size,
    counts: () => ({ failed: failedCount, cancelled: cancelledCount }),
  };
}
