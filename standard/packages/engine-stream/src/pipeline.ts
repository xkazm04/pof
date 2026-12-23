/**
 * The request pipeline: what one resource generation costs before it is fetched (the ledger's reservation, rule 6),
 * the fetch it runs (a texture's level suffix as one range when the blob allows it, else the whole blob; a mesh or
 * heightfield blob whole), the decode that follows, and the byte counts of the result. A request's job records what its
 * reservation holds as it goes, and only that: `compressed` when the bytes have arrived (so a fetch that never delivered
 * holds nothing), `scratch` as well while it decodes (a texture's largest level inflated, 0 for a mesh), then `decoded`.
 * Holds decide nothing (the ceiling is compared with reservations), so their timing cannot change a batch. Every state
 * change that does decide (residency, release, staging) is applied by `createRequestPipeline` in the tick that harvests
 * the finished job, in key order, so it does not depend on when promises settle. The pipeline owns each generation's
 * reservation from its start until it is released.
 *
 * Adversity (Task 9b). A fetch or decode that fails releases its generation as 'failed'; the resource is not started
 * again before `2 ** min(n, 5)` steps have passed since the failed request started (n consecutive failures, reset by a
 * success), and is named once it has failed 3 times in a row. A request whose resource is no longer wanted when it
 * finishes is released as 'cancelled'. Bytes that turn out larger than their reservation are a defect of the estimate:
 * the generation is released as 'failed', reported with both numbers, and the resource is never started again. After a
 * device loss every generation's reservation is released as 'lost' and the jobs of the old device are dropped when they
 * finish; what was held at the loss reserves again with `recovery: true`.
 */
import type { HeightfieldResource, MeshResource, TextureResource } from '@pof-std/contracts';
import { levelBytes, type MeshCommand, type TextureCommand, type TextureTarget } from '@pof-std/engine-render3d';
import { PMS1_CANONICAL_STRIDE, TERRAIN_STRIDE, suffixRange, uastcLevelBytes } from '@pof-std/engine-world';
import type { ChunkSource } from './chunks.ts';
import type { DecodeService, TerrainOptions } from './decodeService.ts';
import type { Bytes, MemoryLedger, Reservation } from './memoryLedger.ts';
import type { Generation, Residency } from './residency.ts';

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
  // A skirted mesh carries a second, surface-only part; a root mesh one part per piece.
  const parts = o.partCells !== undefined ? (n / o.partCells) ** 2 : ring > 0 ? 2 : 1;
  return { arrays: vertices * TERRAIN_STRIDE + indices * (vertices <= 65535 ? 2 : 4), parts: parts * 8 };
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
    const compressed = requestBytes(spec, base);
    const scratch = uastcLevelBytes(d.width, d.height, base);
    const steady = steadyOf(levels, r.textureCpu, r);
    return { compressed, scratch, decoded: levels, steady, peak: compressed + scratch + levels + sum(steady) };
  }
  let arrays: number;
  let parts: number;
  const compressed = requestBytes(spec, base);
  if (spec.kind === 'mesh') {
    const d = spec.descriptor;
    const width = d.indexWidth === 32 || d.vertexCount > 65535 ? 4 : 2;
    arrays = d.vertexCount * PMS1_CANONICAL_STRIDE + d.lods.reduce((a, l) => a + l.indexCount * width, 0);
    parts = d.lods.length * d.slots.length * 8;
  } else {
    ({ arrays, parts } = terrainBytes(spec.heightfield, spec.options));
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
  /**
   * Latency. From `decodeRequest` (what the request pipeline runs and harvests): wall time from the decode call to its
   * answer; with a decode worker it holds the round trip and the time the request waited behind others in the worker's
   * queue, so over concurrent requests it sums to more than elapsed time. From `runRequest` (tools and tests, fetch and
   * decode in one go) the fetch's wall time is added to it: there it is fetch plus decode, not decode alone.
   */
  ms: number;
  /**
   * Work: the time the decode itself took where it ran, the whole call inside the decode service
   * (`DecodedTexture.workMs`, `DecodedMeshes.ms`), with no queue and no fetch in it, from either function.
   */
  workMs: number;
}

/** What a fetch delivered: the bytes, and whether they are the whole blob (a texture without a contiguous suffix). */
export interface Fetched { bytes: Uint8Array; whole: boolean; ms: number }

/** Fetches one generation's bytes. Rejects with the chunk source's reason. */
export async function fetchRequest(spec: WantSpec, base: number, deps: { chunks: ChunkSource }, signal?: AbortSignal): Promise<Fetched> {
  const t0 = performance.now();
  if (spec.kind === 'texture') {
    const d = spec.descriptor;
    const s = suffixRange(d, base);
    const bytes = await deps.chunks.get(d.sha256, s && {
      offset: s.offset, bytes: s.bytes, levels: d.levels.slice(base).map((l) => ({ offset: l.offset, bytes: l.bytes, sha256: l.sha256 })),
    }, signal);
    return { bytes, whole: s === undefined, ms: performance.now() - t0 };
  }
  const bytes = await deps.chunks.get(spec.kind === 'mesh' ? spec.descriptor.sha256 : spec.heightfield.sha256, undefined, signal);
  return { bytes, whole: true, ms: performance.now() - t0 };
}

/** Decodes what `fetchRequest` delivered. The bytes may be detached by the call. Rejects with the decoder's reason. */
export async function decodeRequest(spec: WantSpec, base: number, f: Fetched, deps: { decode: DecodeService; target: TextureTarget }): Promise<Decoded> {
  const t0 = performance.now();
  if (spec.kind === 'texture') {
    const d = spec.descriptor;
    const t = await deps.decode.texture(f.bytes, f.whole, d, base, deps.target);
    const levels = t.levels.reduce((a, l) => a + l.byteLength, 0);
    return {
      command: { op: 'createTexture', target: deps.target, srgb: d.transfer === 'srgb', width: t.width, height: t.height, levels: t.levels },
      uploadBytes: levels, decodedBytes: levels, radius: 0, triangles: [], ms: performance.now() - t0, workMs: t.workMs,
    };
  }
  const m = spec.kind === 'mesh' ? await deps.decode.mesh(f.bytes, spec.descriptor) : await deps.decode.terrain(f.bytes, spec.heightfield, spec.options);
  const c = m.command;
  const arrays = c.vertices.byteLength + c.lods.reduce((a, l) => a + l.indices.byteLength, 0);
  return {
    command: c, uploadBytes: arrays, decodedBytes: arrays + c.lods.reduce((a, l) => a + l.parts.byteLength, 0), radius: m.radius,
    triangles: c.lods.map((l) => Array.from({ length: l.parts.length / 2 }, (_, p) => l.parts[p * 2 + 1] / 3)), ms: performance.now() - t0, workMs: m.ms,
  };
}

/** Fetches and decodes one generation in one go (tools and tests; the pipeline runs the two as separate jobs). */
export async function runRequest(spec: WantSpec, base: number, deps: { chunks: ChunkSource; decode: DecodeService; target: TextureTarget }): Promise<Decoded> {
  const f = await fetchRequest(spec, base, deps);
  const d = await decodeRequest(spec, base, f, deps);
  return { ...d, ms: d.ms + f.ms };
}

/**
 * The bytes one generation's fetch asks the chunk source for: a texture's level suffix from `base` when the blob allows
 * one range, else the whole blob; a mesh or heightfield blob whole. The one rule `fetchRequest` and `estimate` follow.
 */
export function requestBytes(spec: WantSpec, base: number): number {
  if (spec.kind === 'texture') return suffixRange(spec.descriptor, base)?.bytes ?? spec.descriptor.bytes;
  return spec.kind === 'mesh' ? spec.descriptor.bytes : spec.heightfield.bytes;
}

/** The steady bytes of a decoded generation as the executor will hold it. */
export function steadyBytes(d: Decoded, r: Retention): Bytes {
  return steadyOf(d.uploadBytes, d.command.op === 'createTexture' ? r.textureCpu : r.meshCpu, r);
}

/** A decoded generation waiting for a resource batch. */
export interface Staged { key: string; generation: number; resource: string; spec: WantSpec; baseLevel: number; out: Decoded }

interface Job {
  key: string; generation: number; resource: string; spec: WantSpec; baseLevel: number;
  /** The device generation it was started for. */
  device: number;
  /** The step that started the request (its fetch). */
  startedAt: number;
  est: Estimate;
  /** The steady bytes a replacement promised the ledger. */
  promised?: number;
  /** Aborted when the request is no longer wanted and another needs its place. */
  giveUp: AbortController;
  promise: Promise<void>;
}
type Done =
  | { job: Job; ok: true; out: Decoded }
  | { job: Job; ok: false; kind: FailureKind; error: string }
  | { job: Job; ok: false; kind: 'estimate'; what: string; bytes: number; limit: number }
  | { job: Job; ok: false; kind: 'dropped' };

export type FailureKind = 'fetch' | 'decode';

export interface RequestPipeline {
  /** The promises of the requests in flight; each settles when its request has finished, never rejecting. */
  inFlight(): Promise<void>[];
  /** Requests started and not yet harvested. */
  running(): number;
  /** Finished requests not yet harvested. */
  finished(): number;
  staged(): readonly Staged[];
  /**
   * Releases stale generations that hold nothing in flight: requested ones (no reservation) and staged ones (cancelled).
   * With every place taken it also tells the chunk source to give up the stale ones in flight; each ends as 'cancelled'
   * when the source lets go of it, and its place is free from then on.
   */
  cancelStale(): void;
  /**
   * Applies what finished, in key order, at step `tick`: a decoded generation is staged; a failed fetch or decode is
   * released as 'failed' and paced; a generation no longer wanted is released as 'cancelled'; bytes beyond the
   * reservation are an estimate defect. `problems` names resources that reached 3 failures in a row (once per streak)
   * and estimates found too small. `ms` sums the successful decodes' latency (`Decoded.ms`), `workMs` their own work
   * (`Decoded.workMs`).
   */
  harvest(tick: number): { ms: number; workMs: number; count: number; problems: string[] };
  /**
   * Starts what residency offers, by priority, up to the concurrency, leaving out resources still paced after a
   * failure and resources whose estimate was too small. Each reserves its peak first (a finer level of a held texture
   * with `replaces`, rule 6; one held at the last device loss with `recovery`); at the first refusal it stops, and the
   * refused generation stays requested (R17).
   */
  start(wanted: ReadonlyMap<string, WantSpec>, heldKey: (resource: string) => string | undefined, tick: number): void;
  /** Staged generations for one batch, by priority then key, within `budget` bytes (one larger than the budget goes alone). */
  pick(budget: number): Staged[];
  /** The executor accepted the batch holding these: each settles at its steady bytes, then becomes usable. */
  uploaded(list: readonly Staged[], tick: number): void;
  /** A usable generation the executor no longer holds: retiring, released, its reservation released as 'retired'. */
  retire(key: string, generation: number): void;
  /**
   * After `residency.deviceLost()`: releases the reservations of the generations it returned as 'lost', drops what was
   * staged and the jobs in flight (their results are ignored when they finish), and remembers `held` (resource id to
   * the base level the old executor held) so the next reservation of each at that level or coarser is a recovery.
   * Entries left from an earlier loss that were not reloaded yet are kept (the coarser level where both name one).
   */
  deviceLost(lost: readonly Generation[], held: ReadonlyMap<string, number>): void;
  /** Live reservations owned by the pipeline. */
  reservations(): number;
  /** Resources never started again because their estimate was too small. */
  broken(): readonly string[];
  counts(): { fetch: number; decode: number; estimate: number; cancelled: number };
}

export function createRequestPipeline(o: {
  residency: Residency; ledger: MemoryLedger; chunks: ChunkSource; decode: DecodeService; target: TextureTarget; retention: Retention; concurrency: number;
  /** The current device generation; jobs started for an older one are dropped when they finish. */
  device: () => number;
}): RequestPipeline {
  const { residency, ledger } = o;
  const jobs = new Map<string, Job>();
  const done: Done[] = [];
  const reservations = new Map<string, Reservation>();
  /** Consecutive failures per resource and the step before which it may not start again. */
  const streaks = new Map<string, { n: number; notBefore: number }>();
  const broken = new Set<string>();
  const recover = new Map<string, number>();
  let staged: Staged[] = [];
  const counts = { fetch: 0, decode: 0, estimate: 0, cancelled: 0 };

  /** Ends a generation that never became usable. */
  const end = (key: string, generation: number, why: 'failed' | 'cancelled'): void => {
    reservations.get(key)?.release(why);
    reservations.delete(key);
    residency.advance(key, generation, 'released');
    if (why === 'cancelled') counts.cancelled++;
  };

  /** Bytes larger than the reservation: the estimate is wrong, not the data. Never started again (rule 6). */
  const defect = (job: Job, what: string, bytes: number, limit: number, problems: string[]): void => {
    end(job.key, job.generation, 'failed');
    counts.estimate++;
    broken.add(job.resource);
    problems.push(`the estimate for ${job.resource} is too small: ${what} ${bytes} bytes against ${limit} reserved; it is not started again`);
  };

  const fail = (job: Job, kind: FailureKind, error: string, tick: number, problems: string[]): void => {
    end(job.key, job.generation, 'failed');
    counts[kind]++;
    const s = streaks.get(job.resource) ?? { n: 0, notBefore: 0 };
    s.n++;
    // Counted from the step that started the failed request, and never in the step that saw the failure.
    s.notBefore = Math.max(job.startedAt + 2 ** Math.min(s.n, 5), tick + 1);
    streaks.set(job.resource, s);
    if (s.n === 3) problems.push(`${job.resource} has failed 3 times in a row (the last ${kind} failure: ${error})`);
  };

  const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

  /**
   * One request: fetch, then decode, recording what the reservation holds at each point. It touches nothing else, and
   * nothing at all once its device is gone (`deviceLost` released the reservation as 'lost'). A hold the reservation
   * cannot take is answered as an estimate defect for the harvest to apply.
   */
  async function run(job: Job, res: Reservation): Promise<Done> {
    const alive = (): boolean => job.device === o.device();
    let f: Fetched;
    try {
      f = await fetchRequest(job.spec, job.baseLevel, o, job.giveUp.signal);
    } catch (e) {
      return { job, ok: false, kind: 'fetch', error: message(e) };
    }
    if (!alive()) return { job, ok: false, kind: 'dropped' };
    const arrived = f.bytes.length;
    // The bytes are here and the decode starts now: compressed, and the scratch the decode inflates into.
    const tooSmall = hold(job, res, { compressed: arrived, scratch: job.est.scratch }, 'the fetched bytes and their scratch are');
    if (tooSmall) return tooSmall;
    let out: Decoded;
    try {
      out = await decodeRequest(job.spec, job.baseLevel, f, o);
    } catch (e) {
      return { job, ok: false, kind: 'decode', error: message(e) };
    }
    if (!alive()) return { job, ok: false, kind: 'dropped' };
    return hold(job, res, { decoded: out.decodedBytes }, 'decoded') ?? { job, ok: true, out };
  }

  /** `res.hold(b)`; the ledger's RangeError (more than the reservation) comes back as an estimate defect. */
  function hold(job: Job, res: Reservation, b: Bytes, what: string): Done | undefined {
    try {
      res.hold(b);
      return undefined;
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      return { job, ok: false, kind: 'estimate', what, bytes: sum(b), limit: job.est.peak };
    }
  }

  function onDecoded(job: Job, out: Decoded, stale: ReadonlySet<string>, problems: string[]): boolean {
    if (!reservations.has(job.key)) return false;
    if (stale.has(job.key)) {
      end(job.key, job.generation, 'cancelled');
      return false;
    }
    // The two conditions of the ledger's settle, checked before the batch: a generation the executor has accepted
    // must be able to settle, or the executor would hold what the ledger does not.
    const steady = sum(steadyBytes(out, o.retention));
    if (steady > job.est.peak) {
      defect(job, 'steady', steady, job.est.peak, problems);
      return false;
    }
    if (job.promised !== undefined && steady > job.promised) {
      defect(job, 'steady', steady, job.promised, problems);
      return false;
    }
    if (!residency.advance(job.key, job.generation, 'decoding') || !residency.advance(job.key, job.generation, 'staged')) {
      end(job.key, job.generation, 'cancelled');
      return false;
    }
    streaks.delete(job.resource);
    staged.push({ key: job.key, generation: job.generation, resource: job.resource, spec: job.spec, baseLevel: job.baseLevel, out });
    return true;
  }

  return {
    inFlight: () => [...jobs.values()].map((j) => j.promise),
    running: () => jobs.size,
    finished: () => done.length,
    staged: () => staged,
    cancelStale() {
      const stale = new Map(residency.stale().map((s) => [s.key, s]));
      for (const s of stale.values()) if (s.state === 'requested') residency.advance(s.key, s.generation, 'released');
      if (jobs.size >= o.concurrency) for (const key of stale.keys()) jobs.get(key)?.giveUp.abort();
      staged = staged.filter((st) => {
        if (!stale.has(st.key)) return true;
        end(st.key, st.generation, 'cancelled');
        return false;
      });
    },
    harvest(tick) {
      const problems: string[] = [];
      let ms = 0;
      let workMs = 0;
      const list = done.splice(0).sort((a, b) => (a.job.key < b.job.key ? -1 : a.job.key > b.job.key ? 1 : 0));
      const stale = new Set(residency.stale().map((s) => s.key));
      for (const d of list) {
        const job = d.job;
        // A job of an older device: its generation and reservation went with the loss; nothing to touch.
        if (job.device !== o.device() || (!d.ok && d.kind === 'dropped')) continue;
        jobs.delete(job.key);
        if (d.ok) {
          ms += d.out.ms;
          workMs += d.out.workMs;
          onDecoded(job, d.out, stale, problems);
        } else if (d.kind === 'estimate') defect(job, d.what, d.bytes, d.limit, problems);
        // A failure of a request no longer wanted, or given up, is a cancellation: nothing to count or pace.
        else if (stale.has(job.key) || job.giveUp.signal.aborted) end(job.key, job.generation, 'cancelled');
        else fail(job, d.kind, d.error, tick, problems);
      }
      return { ms, workMs, count: list.length, problems };
    },
    start(wanted, heldKey, tick) {
      for (const id of [...recover.keys()]) if (!wanted.has(id)) recover.delete(id);
      const room = o.concurrency - jobs.size;
      if (room <= 0) return;
      const ready = (g: Generation): boolean => !broken.has(g.sha256) && (streaks.get(g.sha256)?.notBefore ?? 0) <= tick;
      for (const gen of residency.next(wanted.size + 1).filter(ready).slice(0, room)) {
        const spec = wanted.get(gen.sha256);
        if (!spec) continue;
        const est = estimate(spec, gen.baseLevel, o.target, o.retention);
        const old = heldKey(gen.sha256);
        const was = recover.get(gen.sha256);
        const recovery = was !== undefined && gen.baseLevel >= was;
        const promised = old ? sum(est.steady) : undefined;
        const res = ledger.reserve(gen.key, est.peak, {
          admission: gen.sha256, ...(old ? { replaces: old, steadyBytes: promised } : {}), ...(recovery ? { recovery: true } : {}),
        });
        // One refusal ends this step's starts, so the ledger's `refusedAtCeiling` counts steps that met a refusal, not resources refused.
        if (!res) break;
        reservations.set(gen.key, res);
        residency.advance(gen.key, gen.generation, 'reserved');
        residency.advance(gen.key, gen.generation, 'fetching');
        const job: Job = {
          key: gen.key, generation: gen.generation, resource: gen.sha256, spec, baseLevel: gen.baseLevel, device: o.device(), startedAt: tick, est,
          ...(promised === undefined ? {} : { promised }), giveUp: new AbortController(), promise: Promise.resolve(),
        };
        job.promise = run(job, res).then((d) => { done.push(d); });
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
        // Settled before it is usable, so the residency never says usable without a settled reservation. The harvest
        // checked both of settle's conditions, so a throw here is a defect of this module and propagates.
        reservations.get(u.key)?.settle(steadyBytes(u.out, o.retention));
        residency.advance(u.key, u.generation, 'uploaded');
        residency.advance(u.key, u.generation, 'usable', tick);
        // Reloaded: the recovery entry ends here, not at the reservation, so a reload a second loss cut short stays a recovery.
        recover.delete(u.resource);
      }
    },
    retire(key, generation) {
      residency.advance(key, generation, 'retiring');
      residency.advance(key, generation, 'released');
      reservations.get(key)?.release('retired');
      reservations.delete(key);
    },
    deviceLost(lost, held) {
      for (const g of lost) {
        reservations.get(g.key)?.release('lost');
        reservations.delete(g.key);
      }
      // Anything not returned (there should be nothing) belongs to the old device as well.
      for (const r of reservations.values()) r.release('lost');
      reservations.clear();
      staged = [];
      jobs.clear();
      // A second loss during recovery keeps what the first left to reload; for a resource in both, the coarser level.
      for (const [id, level] of held) recover.set(id, Math.max(level, recover.get(id) ?? level));
    },
    reservations: () => reservations.size,
    broken: () => [...broken].sort(),
    counts: () => ({ ...counts }),
  };
}
