/**
 * The world frame's measurements that the runtime does not time itself: plan decision D2's three boundaries, and the
 * settle loop the route and present modes share. No top-level side effect.
 *
 * D2's boundaries, as a browser lets them be separated (each a sum over the requests or batches of a period):
 *  (a) fetch, verify, inflate, transcode: `fetchMs` is the wall time of each `ChunkSource.get` the runtime makes,
 *      from the frame's request to the host until the verified bytes arrive (the host fetches from the server and
 *      checks sha256; the buffer is transferred); `decodeMs` is the runtime's `TickReport.ms.fetchDecode`, which,
 *      despite its name, is only the decode: from the decode's start in the decode worker (inflate and transcode,
 *      with the worker round trip and its queue) to its answer. Requests run concurrently, so both sum per-request
 *      wall time and can exceed the elapsed time (ruling 6).
 *  (b) delivery to the executor: `deliveryMs` is the runtime's `TickReport.ms.delivery`, the spine's assembly of each
 *      resource batch's commands before the executor is called. What crosses into a kernel's WebAssembly memory is
 *      counted, not timed: `batchCopyBytes` and `batchStagedBytes` sum the executor's `lastBatchCopyBytes` and
 *      `lastBatchStagedBytes`, read after each accepted resource batch (`unmeasured` for an executor that does not
 *      report them: only the wgpu kernel has that boundary).
 *  (c) GPU creation and upload: `applyResourcesMs` is the wall time of each `applyResources` call. It holds the
 *      executor's own serialisation and copies (for the kernel, the encode and the copy into WebAssembly memory) and the
 *      creation of its GPU objects and the queued writes; a GPU upload completes asynchronously after the call returns,
 *      so the GPU's own copy time is in no figure. `applyWorldMs` is the wall time of the world batches.
 */
import type { Executor } from '@pof-std/engine-render3d';
import type { ChunkSource, TickReport } from '@pof-std/engine-stream';
import type { Measured } from '../src/phase2.ts';
import type { OpenedWorld } from './worldOpen.ts';

export interface BoundaryTimes {
  /**
   * (a) Wall time of every chunk request, summed (host fetch, sha256 check, transfer). A sum of concurrent work (up to
   * eight requests in flight), not elapsed time.
   */
  fetchMs: number;
  /** Chunk requests that resolved, and their bytes. */
  fetches: number;
  fetchedBytes: number;
  /**
   * (a) The runtime's decode time (inflate and transcode in the decode worker, with its round trip and queue), summed
   * over successful decodes only. A sum of concurrent work, not elapsed time.
   */
  decodeMs: number;
  /** (b) The spine's assembly of resource batches, summed. */
  deliveryMs: number;
  /** (b) Sum of `lastBatchCopyBytes` over accepted resource batches; `unmeasured` when the executor reports none. */
  batchCopyBytes: Measured<number>;
  /** (b) Sum of `lastBatchStagedBytes` over accepted resource batches; `unmeasured` when the executor reports none. */
  batchStagedBytes: Measured<number>;
  /**
   * (c) Wall time of every `applyResources` call, summed. It also holds the executor-side part of (b): serialising
   * the batch and, for a kernel, copying it into WebAssembly memory. It ends when the call returns, before the GPU has
   * finished its asynchronous upload.
   */
  applyResourcesMs: number;
  /** Resource batches the executor accepted, and the upload bytes the runtime sent in them. */
  resourceBatches: number;
  uploadedBytes: number;
  /** (c) Wall time of every `applyWorld` call, summed, and the world batches accepted. */
  applyWorldMs: number;
  worldBatches: number;
}

export interface Meter {
  /** Hooks for `openWorld`: the timed chunk source and executor. */
  chunks(c: ChunkSource): ChunkSource;
  executor(e: Executor): Executor;
  /** Adds one tick's runtime timings. */
  tick(r: TickReport): void;
  /** The sums since the last `take()`, and starts again from zero. */
  take(): BoundaryTimes;
}

const zero = (): { fetchMs: number; fetches: number; fetchedBytes: number; decodeMs: number; deliveryMs: number; copy: number | undefined; staged: number | undefined; applyResourcesMs: number; resourceBatches: number; uploadedBytes: number; applyWorldMs: number; worldBatches: number } =>
  ({ fetchMs: 0, fetches: 0, fetchedBytes: 0, decodeMs: 0, deliveryMs: 0, copy: undefined, staged: undefined, applyResourcesMs: 0, resourceBatches: 0, uploadedBytes: 0, applyWorldMs: 0, worldBatches: 0 });

export function createMeter(): Meter {
  let m = zero();
  return {
    chunks(c) {
      return {
        async get(sha256, range) {
          const t0 = performance.now();
          try {
            const bytes = await c.get(sha256, range);
            m.fetches++;
            m.fetchedBytes += bytes.byteLength;
            return bytes;
          } finally {
            m.fetchMs += performance.now() - t0;
          }
        },
      };
    },
    executor(e) {
      return {
        init: (o) => e.init(o),
        async applyResources(b) {
          const t0 = performance.now();
          const r = await e.applyResources(b);
          m.applyResourcesMs += performance.now() - t0;
          if (r.ok) {
            m.resourceBatches++;
            const s = e.stats();
            if (s.lastBatchCopyBytes !== undefined) m.copy = (m.copy ?? 0) + s.lastBatchCopyBytes;
            if (s.lastBatchStagedBytes !== undefined) m.staged = (m.staged ?? 0) + s.lastBatchStagedBytes;
          }
          return r;
        },
        applyWorld(b) {
          const t0 = performance.now();
          const r = e.applyWorld(b);
          m.applyWorldMs += performance.now() - t0;
          if (r.ok) m.worldBatches++;
          return r;
        },
        render: (f) => e.render(f),
        capture: (f) => e.capture(f),
        stats: () => e.stats(),
        isLost: () => e.isLost(),
        forceLoss: () => e.forceLoss(),
        destroy: () => e.destroy(),
      };
    },
    tick(r) {
      m.decodeMs += r.ms.fetchDecode;
      m.deliveryMs += r.ms.delivery;
      m.uploadedBytes += r.uploadedBytes;
    },
    take() {
      const t = m;
      m = zero();
      return {
        fetchMs: t.fetchMs, fetches: t.fetches, fetchedBytes: t.fetchedBytes, decodeMs: t.decodeMs, deliveryMs: t.deliveryMs,
        batchCopyBytes: t.copy ?? 'unmeasured', batchStagedBytes: t.staged ?? 'unmeasured',
        applyResourcesMs: t.applyResourcesMs, resourceBatches: t.resourceBatches, uploadedBytes: t.uploadedBytes, applyWorldMs: t.applyWorldMs, worldBatches: t.worldBatches,
      };
    },
  };
}

export interface SettleOutcome {
  settled: boolean;
  ticks: number;
  /** Empty when settled: why it did not. */
  detail: string;
  /** Every distinct problem a tick reported, at most ten. */
  problems: string[];
}

/**
 * Ticks the runtime one step at a time until a tick reports settled, calling `onTick` after each, within the
 * runtime's own limit (R20: 2000 + 8 x (wanted + held resources), taken again after every tick and never lowered),
 * or within `cap` ticks when given (the tests' way to make a pose that cannot settle). An executor that reports a
 * loss ends it at once. The runtime's `settle()` cannot be used here: it hides each tick's report.
 */
export async function settleMeasured(w: OpenedWorld, onTick: (r: TickReport) => void, cap?: number): Promise<SettleOutcome> {
  const seen = new Set<string>();
  let limit = 0;
  for (let ticks = 1; ; ticks++) {
    const r = await w.runtime.tick();
    for (const p of r.problems) if (seen.size < 10) seen.add(p);
    onTick(r);
    if (r.settled) return { settled: true, ticks, detail: '', problems: [...seen] };
    if (w.executor.isLost()) return { settled: false, ticks, detail: `the executor reports a loss after ${ticks} ticks`, problems: [...seen] };
    const held = w.runtime.trace().resources.filter((x) => x.kind !== 'material').length;
    limit = cap ?? Math.max(limit, 2000 + 8 * (w.runtime.wanted().size + held));
    if (ticks >= limit) return { settled: false, ticks, detail: `not settled after ${ticks} ticks (${r.pending} pending)`, problems: [...seen] };
  }
}
