/**
 * The world frame's measurements that the runtime does not time itself: plan decision D2's three boundaries, and the
 * settle loop the route and present modes share. No top-level side effect.
 *
 * Two kinds of figure, never to be read as one another:
 *  - WORK is time measured where the work happens, with no waiting in it. The decode's own duration is measured inside
 *    the decode worker and travels back in its reply (`decodeWorkMs`). The host page's HTTP and sha256 time is measured
 *    in the host page (`ServiceCounters.fetchMs` and `verifyMs`, `chunkHost.ts`; its HTTP time still holds the
 *    browser's queueing of a request for a socket); the frame cannot read it, so the
 *    runner copies it from the host page into the cell (per page, not per pass).
 *  - LATENCY is the wall time from a request to its answer as the frame sees it, so it holds queueing: a chunk request
 *    waits for the host page's event loop and the message hand-off both ways, and a decode waits behind the others in
 *    the one worker's queue. Latencies of concurrent requests overlap, so their sum can be several times the elapsed
 *    time; with one decode worker at least the excess over the pass's wall time is queueing.
 *
 * D2's boundaries, as a browser lets them be separated (each a sum over the requests or batches of a period):
 *  (a) fetch, verify, inflate, transcode. `fetchLatencyMs` (latency): each `ChunkSource.get` the runtime makes, from
 *      the frame's request until the verified bytes are handled in the frame. `decodeLatencyMs` (latency): the
 *      runtime's `TickReport.ms.decode`, each decode from its call to its answer. `decodeWorkMs` (work): the runtime's
 *      `TickReport.ms.decodeWork`, the time each decode took inside the worker (inflate, transcode, mesh decode).
 *  (b) delivery to the executor. `deliveryMs` (work) is the runtime's `TickReport.ms.delivery`, the spine's assembly of
 *      each resource batch's commands before the executor is called. What crosses into a kernel's WebAssembly memory is
 *      counted, not timed: `batchCopyBytes` and `batchStagedBytes` sum the executor's `lastBatchCopyBytes` and
 *      `lastBatchStagedBytes`, read after each accepted resource batch (`unmeasured` for an executor that does not
 *      report them: only the wgpu kernel has that boundary).
 *  (c) GPU creation and upload. `applyResourcesMs` is the wall time of each `applyResources` call. It holds the
 *      executor's own serialisation and copies (for the kernel, the encode and the copy into WebAssembly memory), the
 *      creation of its GPU objects and the queued writes, and whatever the executor awaits before it answers (an error
 *      scope on WebGPU); a GPU upload completes asynchronously after the call returns, so the GPU's own copy time is in
 *      no figure. `applyWorldMs` is the wall time of the world batches.
 */
import type { Executor } from '@pof-std/engine-render3d';
import type { ChunkSource, TickReport } from '@pof-std/engine-stream';
import type { Measured } from '../src/phase2.ts';
import { progressEvery } from './worldClient.ts';
import type { OpenedWorld } from './worldOpen.ts';

export interface BoundaryTimes {
  /**
   * (a) LATENCY, not work: the wall time of every chunk request, from the frame's request to the verified bytes handled
   * in the frame, summed. It holds the host's fetch and sha256 and also the waiting on both pages' event loops. A sum
   * over concurrent requests, so it can exceed the elapsed time. The work is the host's `ServiceCounters.fetchMs` and
   * `verifyMs`, which the runner records per page.
   */
  fetchLatencyMs: number;
  /** Chunk requests that resolved, and their bytes. */
  fetches: number;
  fetchedBytes: number;
  /**
   * (a) LATENCY, not work: every successful decode from its call to its answer, summed: the decode, the worker round
   * trip, and the time it waited behind other decodes in the worker's queue. A sum over concurrent requests.
   */
  decodeLatencyMs: number;
  /**
   * (a) WORK: the time every successful decode took where it ran (inside the decode worker), summed, as the decode's
   * reply reports it. With one worker it cannot exceed the elapsed time.
   */
  decodeWorkMs: number;
  /** (b) WORK: the spine's assembly of resource batches, summed. */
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

interface Sums {
  fetchLatencyMs: number; fetches: number; fetchedBytes: number; decodeLatencyMs: number; decodeWorkMs: number; deliveryMs: number; copy: number | undefined;
  staged: number | undefined; applyResourcesMs: number; resourceBatches: number; uploadedBytes: number; applyWorldMs: number; worldBatches: number;
}
const zero = (): Sums => ({
  fetchLatencyMs: 0, fetches: 0, fetchedBytes: 0, decodeLatencyMs: 0, decodeWorkMs: 0, deliveryMs: 0, copy: undefined, staged: undefined, applyResourcesMs: 0,
  resourceBatches: 0, uploadedBytes: 0, applyWorldMs: 0, worldBatches: 0,
});

export function createMeter(): Meter {
  let m = zero();
  return {
    chunks(c) {
      return {
        async get(sha256, range, signal) {
          const t0 = performance.now();
          try {
            const bytes = await c.get(sha256, range, signal);
            m.fetches++;
            m.fetchedBytes += bytes.byteLength;
            return bytes;
          } finally {
            m.fetchLatencyMs += performance.now() - t0;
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
      m.decodeLatencyMs += r.ms.decode;
      m.decodeWorkMs += r.ms.decodeWork;
      m.deliveryMs += r.ms.delivery;
      m.uploadedBytes += r.uploadedBytes;
    },
    take() {
      const t = m;
      m = zero();
      return {
        fetchLatencyMs: t.fetchLatencyMs, fetches: t.fetches, fetchedBytes: t.fetchedBytes, decodeLatencyMs: t.decodeLatencyMs, decodeWorkMs: t.decodeWorkMs,
        deliveryMs: t.deliveryMs, batchCopyBytes: t.copy ?? 'unmeasured', batchStagedBytes: t.staged ?? 'unmeasured',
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

/** How often the settle loop takes its tick limit again: reading it builds the runtime's trace, which is not free inside a measured pass. */
const LIMIT_EVERY_TICKS = 64;

/**
 * Ticks the runtime one step at a time until a tick reports settled, calling `onTick` after each, within the
 * runtime's own limit (R20: 2000 + 8 x (wanted + held resources)), or within `cap` ticks when given (the tests' way to
 * make a pose that cannot settle). The limit is taken on the first tick, every `LIMIT_EVERY_TICKS` ticks and whenever
 * the count reaches it, and is never lowered, so the loop never gives up below the runtime's own figure and does not
 * build the runtime's trace on every tick. An executor that reports a loss ends it at once. `what` names the settle in
 * the progress messages (at most one a second). The runtime's `settle()` cannot be used here: it hides each tick's report.
 */
export async function settleMeasured(w: OpenedWorld, onTick: (r: TickReport) => void, cap?: number, what = 'settle'): Promise<SettleOutcome> {
  const seen = new Set<string>();
  const say = progressEvery();
  let limit = cap ?? 0;
  const runtimeLimit = (): number => 2000 + 8 * (w.runtime.wanted().size + w.runtime.trace().resources.filter((x) => x.kind !== 'material').length);
  for (let ticks = 1; ; ticks++) {
    say(what, () => `tick ${ticks}`);
    const r = await w.runtime.tick();
    for (const p of r.problems) if (seen.size < 10) seen.add(p);
    onTick(r);
    if (r.settled) return { settled: true, ticks, detail: '', problems: [...seen] };
    if (w.executor.isLost()) return { settled: false, ticks, detail: `the executor reports a loss after ${ticks} ticks`, problems: [...seen] };
    if (cap === undefined && (ticks === 1 || ticks % LIMIT_EVERY_TICKS === 0 || ticks >= limit)) limit = Math.max(limit, runtimeLimit());
    if (ticks >= limit) return { settled: false, ticks, detail: `not settled after ${ticks} ticks (${r.pending} pending)`, problems: [...seen] };
  }
}
