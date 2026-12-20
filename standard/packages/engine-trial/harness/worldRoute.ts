/**
 * `mode=route` of the world frame (Task 15a): the settled traversal of a route, compared pose by pose with the CPU
 * references, in the frame (ruling 8). One runtime and one executor life for every pass, with no release between
 * passes, so pass 2's content high-water mark against pass 1's is a leak check. No top-level side effect.
 *
 * Query (beside `executor`, `api`, `world`, `target`, `executorConfig`, `radii`, `chunkTimeoutMs`, `decode`):
 *  - `route=<id>` (default `rural-fast`); `passes=<n>` (default 2); `limit=<k>`: only the first k poses (default
 *    `ROUTE_TRANSITIONS + 1`, transitions 0 to 100, the poses `npm run trial:phase2 -- refs` writes by default);
 *  - `colour=1`: the diagnosis captures carry their RGBA colour too;
 *  - `settleTicks=<n>`: a pose that has not settled after n ticks fails (tests only; default the runtime's limit);
 *  - `route=index`: instead of a route, every entry of the reference index in its order, each at its own pose (phase 3's
 *    geometry check on the pilot: `npm run trial:phase2 -- refs --what review` writes the review views' entries);
 *  - `partial=1`: the world is a partial cook (a pilot): coverage's `uncooked-terrain` cells are counted, not failed,
 *    and the comparison sets aside terrain-hole pixels the reference shares (`compareCapture`'s `partialCook`).
 *
 * The poses are `routePoses` of the route (transition 0 is the start), each paired with the reference entry
 * `route-NNN` of `.refs/<policy id>/index.json`, read through the host's reference service. The sha256 of the index
 * bytes as read is in the result (`referenceIndexSha256`), so the runner can require that the page compared against the
 * index the runner checked. The pose's x, z, yaw and cell are computed here and must equal the entry's; its height is
 * the entry's (the ground under the pose is the reference run's). A run whose index is for another catalog, policy or
 * size, or lacks an entry, fails before it starts.
 *
 * Per pass, per pose: move the camera, tick until settled, check the runtime's camera cell (ruling 3), require the
 * ledger to reconcile with the executor (`RuntimeStats.reconcile.equal`: a pose where they disagree fails), verify
 * coverage of the culled frame, capture at the reference size, compare with the reference (`compareCapture` with the
 * committed thresholds), hash the draw list and compare it with the entry's `drawHash` (recorded, not a pass
 * condition), and record the ledger's held bytes and the executor's bytes. Per pass: peaks, the boundaries of D2
 * (`worldMeter.ts`), the counters' change. After the last pass: `releaseAll`, then live reservations and the executor's
 * bytes, which must all be zero; nothing is verified after the release (ruling 3).
 *
 * A throw during or after the passes (an executor loss, a release that rejects) ends the run but not the result: what
 * was gathered is returned with `failure` saying what stopped it, and the status is `fail`.
 */
import type { ResourceBytes } from '@pof-std/engine-render3d';
import { BYTE_CLASSES, lifecycleProblems, type ByteClass, type CameraPose, type LedgerCounters, type RuntimeStats } from '@pof-std/engine-stream';
import THRESHOLDS_JSON from '../../../trials/phase2/thresholds.json';
import { compareCapture, type Comparison, type Thresholds } from '../src/compare.ts';
import type { Measured } from '../src/phase2.ts';
import { drawListBytes, readReference } from '../src/referenceFormat.ts';
import type { ReferenceEntry, ReferenceIndex } from '../src/references.ts';
import { routePoses } from '../src/views.ts';
import { sha256Hex } from './chunkHost.ts';
import type { Run } from './world.ts';
import { createMeter, settleMeasured, type BoundaryTimes } from './worldMeter.ts';
import { routeExitCheck, type RouteExitCheck } from './routeCheck.ts';
import {
  LEDGER_CEILING_BYTES, WORLD_VIEW, assertCameraCell, coverageOf, intParam, message, openWorld, policyRecord, timeoutOf, type OpenedWorld, type PipelineRecord,
} from './worldOpen.ts';
import { hostRefs, postProgress, type RefClient } from './worldClient.ts';

/** The thresholds every in-frame comparison uses, from `standard/trials/phase2/thresholds.json` (echoed in the result). */
export const ROUTE_THRESHOLDS: Thresholds = THRESHOLDS_JSON;
/** Transitions of a full route after its start: poses 0 to 100 (`route-000`..`route-100`), as the references are written. */
export const ROUTE_TRANSITIONS = 100;
/** How many failing poses of a pass send their capture to the runner (ruling 8). */
export const DIAGNOSIS_CAPTURES = 3;

export interface RouteTransition {
  /** `route-NNN`: the reference entry's id; NNN is the transition number of `routePoses`. */
  id: string;
  cell: { x: number; z: number };
  /** Every condition held: settled, the camera cell, the ledger reconciled, no coverage or lifecycle problem, the comparison passed. */
  pass: boolean;
  /** Why it failed, each condition once; empty for a pass. */
  why: string[];
  settled: boolean;
  /** Ticks from the camera move until the tick that settled (or until the settle gave up). */
  ticks: number;
  /** Distinct problems the runtime reported while settling, at most ten. */
  problems: string[];
  /**
   * The runtime's `stats().reconcile` after the settle: what the ledger holds as kept copies against what the executor
   * reports for them. `equal: false` fails the pose. `unmeasured` when the pose did not settle.
   */
  reconcile: Measured<RuntimeStats['reconcile']>;
  /** `unmeasured` when the pose did not settle or the capture failed. */
  comparison: Measured<Comparison>;
  /** `verifyCoverage` of the culled frame, as `rule: detail`, at most five; `unmeasured` when it was not run. */
  coverage: Measured<string[]>;
  coverageProblems: Measured<number>;
  /** The frame's draw list hashes to the entry's `drawHash`. */
  drawHashEqual: Measured<boolean>;
  /** `lifecycleProblems` after the settle. */
  lifecycle: string[];
  /** With `partial=1` only: cells coverage found uncovered because the catalog gives them no terrain there (set aside). */
  uncookedCells?: number;
  /** The ledger after the settle: what it holds by class, and its total of reservations. */
  ledgerHeld: Record<ByteClass, number>;
  ledgerTotal: number;
  /** The executor's `resourceBytes` after the settle. */
  resourceBytes: ResourceBytes;
}

/** The capture of a failing pose, for diagnosis only; its buffers are transferred. */
export interface RouteCapture {
  pass: number;
  id: string;
  width: number;
  height: number;
  entityIds: Uint32Array;
  depth: Float32Array;
  /** Only with `colour=1`. */
  color?: Uint8Array;
}

export interface RoutePass {
  /** 1 for the first pass. */
  pass: number;
  transitions: RouteTransition[];
  passed: number;
  failed: number;
  /**
   * The largest ledger total (the sum of reservations, what the ceiling is compared with) after any tick of the pass.
   * Exact: the total rises only when a request reserves, at the end of a step, so the after-tick sample sees every peak.
   */
  ledgerPeakTotal: number;
  /**
   * Per class, the largest held bytes after any tick of the pass (each class's own maximum). A lower bound: sampled
   * after each tick; holds made and dropped between ticks (inside asynchronous requests) are missed.
   */
  ledgerPeakByClass: Record<ByteClass, number>;
  /** `ledger.peak()` at the end of the pass: the ledger's own lifetime peak, so it never falls from one pass to the next. */
  ledgerLifetimePeak: number;
  /** The ledger total when the pass began: above 0 in pass 2 shows nothing was released between passes. */
  ledgerAtStart: number;
  /**
   * The largest `meshGpu + textureGpu - textureVariantGpu` after any tick of the pass: the executor's content
   * high-water mark. `unmeasured` for an executor that reports no GPU entries (the CPU reference).
   */
  contentHighWater: Measured<number>;
  /**
   * The ledger counters' change over the pass. `refusedAtCeiling` counts ticks that met a refusal (the pipeline stops
   * starting at the first one), not resources; `wastedBytes` is memory held at a cancelled or failed release, not transfer.
   */
  counters: LedgerCounters;
  boundaries: BoundaryTimes;
  /** The executor's `appliedResourceSeq` at the start and the end of the pass: one executor life continues across passes. */
  seqAtStart: number;
  seqAtEnd: number;
  /** The runtime's `stats().reconcile` at the end of the pass (ledger against executor, wrap variants shown apart). */
  reconcile: RuntimeStats['reconcile'];
  /** At the end of the pass. */
  wasmMemory: Measured<number>;
  meshCpu: Measured<number>;
  textureCpu: Measured<number>;
  /** Wall time of the pass. */
  ms: number;
}

export interface RouteRelease {
  /** Live reservations and the ledger total after `releaseAll`; both must be 0. */
  liveReservations: number;
  ledgerTotal: number;
  /** The executor's entries after `releaseAll`; each must be 0 (`unmeasured` when the executor omits it). */
  meshGpu: Measured<number>;
  textureGpu: Measured<number>;
  meshCpu: Measured<number>;
  textureCpu: Measured<number>;
  /**
   * The executor's WebAssembly memory after `releaseAll` (`unmeasured` for an executor without one). Recorded, not a
   * condition: a WebAssembly memory never shrinks, so this is the kernel's high-water mark for the page, not what it holds.
   */
  wasmMemory: Measured<number>;
  /** `lifecycleProblems` after `releaseAll`. */
  lifecycle: string[];
  /** Everything above but `wasmMemory` is 0 (an omitted entry counts as 0 held) and there is no lifecycle problem. */
  zero: boolean;
}

/**
 * The route mode's result. The `status` of its `TrialWorldResult` keeps its own meaning: every pose that was walked
 * passed its checks, and the release left nothing; it says nothing about whether the run was the full exit check.
 * That is `exitCheck.pass` (ruling R32): a limited or single-pass run is never an exit-check pass.
 */
export interface RouteResult {
  route: string;
  /** Poses per pass (`limit`, or transitions 0 to `ROUTE_TRANSITIONS`), and the poses of the whole route. */
  poses: number;
  fullPoses: number;
  /** The passes that ran; the last one is cut short when `failure` names a throw inside it. */
  passes: RoutePass[];
  /** `contentHighWater` of the last pass over the first pass's; `unmeasured` with one pass or no GPU entries. */
  highWaterRatio: Measured<number>;
  /** What `releaseAll` left after the last pass; `unmeasured` when the release itself threw (`failure` says why). */
  release: Measured<RouteRelease>;
  /** What stopped the run early: a throw during or after the passes. `unmeasured` when it ran to its end. */
  failure: Measured<string>;
  /** sha256 of `.refs/<policy id>/index.json` as this page read it: the references every pose was compared with. */
  referenceIndexSha256: string;
  /** The request concurrency and decode workers the passes ran with. */
  pipeline: PipelineRecord;
  /** The thresholds the comparisons used, and whether they were frozen. */
  thresholds: Thresholds;
  /** The first `DIAGNOSIS_CAPTURES` failing poses of each pass. */
  captures: RouteCapture[];
  /** The settled-route part of the phase's exit check (plan decision D16 b), decided in the page so no reader has to rebuild it. */
  exitCheck: RouteExitCheck;
  /** Known limits of the figures (ruling 6, as corrected): printed, not fixed. */
  notes: string[];
}

/** The known limits of ruling 6, carried with every route and timed result. */
export const FIGURE_NOTES: readonly string[] = [
  'the ledger peak depends on in-flight timing and is reported per pass as observed (294.8 to 309 MiB over three Node runs of the trial world)',
  'compressed bytes are held when the fetch\'s bytes arrive, not before, so a fetch that fails adds nothing to wastedBytes; a request cancelled or failed after its bytes arrived adds what it held',
  'wastedBytes is memory a cancelled or failed request held at its release (compressed, scratch and decoded bytes), not bytes transferred in vain',
  'scratch is held as the estimate of the decode (a texture\'s largest level inflated, 0 for a mesh) from a fetch\'s arrival until its decode answers, never as bytes measured in the decoder; between requests held().scratch reads 0',
  'fetchLatencyMs and decodeLatencyMs are latencies (request to answer, with the wait on the pages\' event loops and in the one decode worker\'s queue), summed over concurrent requests, so they exceed the elapsed time; they are not work',
  'decodeWorkMs (measured inside the decode worker) and the host page\'s fetchMs and verifyMs (measured in the host page, per page) are work; the host\'s fetchMs still sums overlapping HTTP requests and holds the browser\'s queueing for a socket',
  'applyResourcesMs ends when the executor returns; GPU uploads complete asynchronously after that and are in no figure',
  'refusedAtCeiling counts ticks that met a refusal at the ledger\'s ceiling, not the resources that could not start',
  'the reconcile compares the ledger\'s kept bytes with the executor\'s own counters; it does not see the catalog and shard documents, the decode worker\'s heaps, an executor\'s transient copies, render targets or instance buffers',
];

const pad = (n: number): string => String(n).padStart(3, '0');
const close6 = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6;
const zeroClasses = (): Record<ByteClass, number> => Object.fromEntries(BYTE_CLASSES.map((c) => [c, 0])) as Record<ByteClass, number>;
const counterDelta = (a: LedgerCounters, b: LedgerCounters): LedgerCounters => ({
  firstAdmissionBytes: b.firstAdmissionBytes - a.firstAdmissionBytes, repeatedAdmissionBytes: b.repeatedAdmissionBytes - a.repeatedAdmissionBytes,
  wastedBytes: b.wastedBytes - a.wastedBytes, recoveryBytes: b.recoveryBytes - a.recoveryBytes, refusedAtCeiling: b.refusedAtCeiling - a.refusedAtCeiling,
});
const measured = (v: number | undefined): Measured<number> => (v === undefined ? 'unmeasured' : v);

/** `meshGpu + textureGpu - textureVariantGpu`, or undefined when the executor reports no GPU entries. */
export function contentBytes(b: ResourceBytes): number | undefined {
  if (b.meshGpu === undefined && b.textureGpu === undefined) return undefined;
  return (b.meshGpu ?? 0) + (b.textureGpu ?? 0) - (b.textureVariantGpu ?? 0);
}

/** A reconcile that is not equal, in one line. */
export function reconcileProblem(r: RuntimeStats['reconcile']): string {
  return `reconcile: the ledger keeps ${r.ledger} bytes, the executor reports ${r.executor}${r.variantGpu === undefined ? '' : ` (wrap variants ${r.variantGpu}, left out)`}`;
}

interface PlannedPose { id: string; cell: { x: number; z: number }; pose: CameraPose; entry: ReferenceEntry }

/** Reads and checks the reference index, and pairs each route pose with its entry. Throws naming the first mismatch. */
async function plan(w: OpenedWorld, refs: RefClient, routeId: string, limit: number | undefined): Promise<{ planned: PlannedPose[]; fullPoses: number; indexSha256: string }> {
  const fromIndex = routeId === 'index';
  const path = `${w.policy.id}/index.json`;
  const bytes = await refs.get(path);
  const indexSha256 = await sha256Hex(bytes as Uint8Array<ArrayBuffer>);
  const index = JSON.parse(new TextDecoder().decode(bytes)) as ReferenceIndex;
  if (index.catalogSha256 !== w.world.catalog.sha256) throw new Error(`references: ${path} is for catalog ${index.catalogSha256}, the world's is ${w.world.catalog.sha256}`);
  if (index.policy !== w.policy.id) throw new Error(`references: ${path} is for policy ${index.policy}, the run's is ${w.policy.id}`);
  if (index.size?.width !== WORLD_VIEW.width || index.size?.height !== WORLD_VIEW.height) throw new Error(`references: ${path} is ${index.size?.width}x${index.size?.height}, the capture is ${WORLD_VIEW.width}x${WORLD_VIEW.height}`);
  if (fromIndex) {
    // Every entry of the index, at its own pose: the poses are the reference run's, so nothing is computed to compare.
    const planned = index.entries.slice(0, limit ?? index.entries.length).map((entry): PlannedPose => ({ id: entry.id, cell: entry.cameraCell, pose: entry.pose, entry }));
    if (planned.length === 0) throw new Error(`references: ${path} has no entry`);
    return { planned, fullPoses: index.entries.length, indexSha256 };
  }
  const all = routePoses(w.world, routeId, () => 0);
  const fullPoses = Math.min(all.length, ROUTE_TRANSITIONS + 1);
  const poses = all.slice(0, Math.min(limit ?? fullPoses, fullPoses));
  const byId = new Map(index.entries.map((e) => [e.id, e]));
  const planned = poses.map((p) => {
    const id = `route-${pad(p.transition)}`;
    const entry = byId.get(id);
    if (entry === undefined) throw new Error(`references: ${path} has no entry ${id}`);
    const e = entry.pose;
    if (!close6(e.x, p.pose.x) || !close6(e.z, p.pose.z) || !close6(e.yaw, p.pose.yaw) || entry.cameraCell.x !== p.cell.x || entry.cameraCell.z !== p.cell.z) {
      throw new Error(`references: ${id}'s pose (${e.x}, ${e.z}, yaw ${e.yaw}, cell ${entry.cameraCell.x},${entry.cameraCell.z}) is not the route's (${p.pose.x}, ${p.pose.z}, yaw ${p.pose.yaw}, cell ${p.cell.x},${p.cell.z})`);
    }
    return { id, cell: p.cell, pose: { ...p.pose, y: e.y, pitch: e.pitch, fovY: e.fovY, near: e.near, far: e.far }, entry };
  });
  return { planned, fullPoses, indexSha256 };
}

/**
 * Releases everything, then reads what is left: live reservations, the ledger total, the executor's entries and the
 * lifecycle problems. Shared by `route` and `late`; nothing may be verified after it (ruling 3). Rejects when
 * `releaseAll` does (an executor that reports a loss cannot release).
 */
export async function releaseFigures(w: OpenedWorld): Promise<RouteRelease> {
  postProgress('release: releaseAll');
  await w.runtime.releaseAll();
  const b = w.executor.stats().resourceBytes;
  const lifecycle = lifecycleProblems(w.runtime, w.ledger, LEDGER_CEILING_BYTES);
  const live = w.ledger.live().length;
  const total = w.ledger.total();
  return {
    liveReservations: live, ledgerTotal: total,
    meshGpu: measured(b.meshGpu), textureGpu: measured(b.textureGpu), meshCpu: measured(b.meshCpu), textureCpu: measured(b.textureCpu),
    wasmMemory: measured(b.wasmMemory), lifecycle,
    zero: live === 0 && total === 0 && [b.meshGpu, b.textureGpu, b.meshCpu, b.textureCpu].every((v) => (v ?? 0) === 0) && lifecycle.length === 0,
  };
}

/** A release that left something, in one line. */
export function releaseProblem(r: RouteRelease): string {
  const bytes = { meshGpu: r.meshGpu, textureGpu: r.textureGpu, meshCpu: r.meshCpu, textureCpu: r.textureCpu };
  return `release left ${r.liveReservations} live reservations, ${r.ledgerTotal} ledger bytes, executor ${JSON.stringify(bytes)}${r.lifecycle.length > 0 ? `, ${r.lifecycle.join('; ')}` : ''}`;
}

export async function route(q: URLSearchParams): Promise<Run> {
  const routeId = q.get('route') ?? 'rural-fast';
  const passCount = intParam(q, 'passes', 2);
  const limit = q.has('limit') ? intParam(q, 'limit', 1) : undefined;
  const cap = q.has('settleTicks') ? intParam(q, 'settleTicks', 1) : undefined;
  const colour = q.get('colour') === '1';
  const partial = q.get('partial') === '1';
  const meter = createMeter();
  const w = await openWorld(q, { chunks: (c) => meter.chunks(c), executor: (e) => meter.executor(e) });
  const base = { info: w.info, target: w.target, decode: w.decode, policy: policyRecord(w.policy) };
  const captures: RouteCapture[] = [];
  let planned: PlannedPose[];
  let fullPoses: number;
  let indexSha256: string;
  let refs: RefClient;
  try {
    postProgress('route: the reference index');
    refs = hostRefs(timeoutOf(q));
    ({ planned, fullPoses, indexSha256 } = await plan(w, refs, routeId, limit));
  } catch (e) {
    // Nothing was walked: there is no route result to return, only why.
    await w.close();
    throw e;
  }
  // From here on a throw ends the run, never the result: what was gathered is answered with what stopped it.
  const passes: RoutePass[] = [];
  const failures: string[] = [];
  for (let n = 1; n <= passCount && failures.length === 0; n++) {
    const r = await onePass(w, refs, planned, n, passCount, meter, cap, colour, captures, partial);
    passes.push(r.pass);
    if (r.failure !== undefined) failures.push(r.failure);
  }
  // After the last pass: release everything, then read what is left. Nothing is verified from here on (ruling 3).
  let release: Measured<RouteRelease> = 'unmeasured';
  try {
    release = await releaseFigures(w);
  } catch (e) {
    failures.push(`release: ${message(e)}`);
  }
  const closing = await w.close();
  const first = passes[0]?.contentHighWater;
  const last = passes[passes.length - 1]?.contentHighWater;
  const highWaterRatio: Measured<number> = passes.length < 2 || typeof first !== 'number' || typeof last !== 'number' || first === 0 ? 'unmeasured' : last / first;
  const why: string[] = [];
  for (const p of passes) for (const t of p.transitions) if (!t.pass) why.push(`pass ${p.pass} ${t.id}: ${t.why.join(', ')}`);
  const failing = why.length;
  if (failing > 10) why.splice(10, failing - 10, `and ${failing - 10} more failing poses`);
  why.push(...failures);
  if (release !== 'unmeasured' && !release.zero) why.push(releaseProblem(release));
  // A release that threw is already in `failures`; the close's own second attempt would only repeat it.
  if (release !== 'unmeasured') why.push(...closing);
  const status = why.length === 0 ? 'pass' : 'fail';
  const exitCheck = routeExitCheck({
    status, poses: planned.length, fullPoses, highWater: passes.map((p) => p.contentHighWater), refused: passes.map((p) => p.counters.refusedAtCeiling),
    reconciled: passes.flatMap((p) => p.transitions.flatMap((t) => (t.reconcile === 'unmeasured' ? [] : [t.reconcile.equal]))),
  });
  const result: RouteResult = {
    route: routeId, poses: planned.length, fullPoses, passes, highWaterRatio, release, failure: failures.length === 0 ? 'unmeasured' : failures.join('; '),
    referenceIndexSha256: indexSha256, pipeline: w.pipeline, thresholds: ROUTE_THRESHOLDS, captures, exitCheck, notes: [...FIGURE_NOTES],
  };
  return {
    result: { ...base, status, detail: why.join('; '), route: result },
    transfer: captures.flatMap((c) => [c.entityIds.buffer, c.depth.buffer, ...(c.color ? [c.color.buffer] : [])]),
  };
}

/** One pass. Never rejects: a throw inside it (or an executor loss) ends the pass, and `failure` says what stopped it. */
async function onePass(
  w: OpenedWorld, refs: RefClient, planned: readonly PlannedPose[], n: number, of: number, meter: ReturnType<typeof createMeter>, cap: number | undefined, colour: boolean,
  captures: RouteCapture[], partial = false,
): Promise<{ pass: RoutePass; failure?: string }> {
  const t0 = performance.now();
  meter.take();
  const counters0 = w.ledger.counters();
  const ledgerAtStart = w.ledger.total();
  const seqAtStart = w.executor.stats().appliedResourceSeq;
  let ledgerPeakTotal = ledgerAtStart;
  const ledgerPeakByClass = zeroClasses();
  let highWater: number | undefined;
  const sample = (): void => {
    ledgerPeakTotal = Math.max(ledgerPeakTotal, w.ledger.total());
    const held = w.ledger.held();
    for (const c of BYTE_CLASSES) ledgerPeakByClass[c] = Math.max(ledgerPeakByClass[c], held[c]);
    const content = contentBytes(w.executor.stats().resourceBytes);
    if (content !== undefined) highWater = Math.max(highWater ?? 0, content);
  };
  sample();
  const transitions: RouteTransition[] = [];
  let diagnosed = 0;
  let failure: string | undefined;
  for (const p of planned) {
    const at = `route: pass ${n} of ${of}, ${p.id}`;
    try {
      postProgress(`${at}: settle`);
      w.runtime.setCamera(p.pose);
      const s = await settleMeasured(w, (r) => {
        meter.tick(r);
        sample();
      }, cap, `${at}: settle`);
      const why: string[] = [];
      let reconcile: Measured<RuntimeStats['reconcile']> = 'unmeasured';
      let comparison: Measured<Comparison> = 'unmeasured';
      let coverage: Measured<string[]> = 'unmeasured';
      let coverageProblems: Measured<number> = 'unmeasured';
      let drawHashEqual: Measured<boolean> = 'unmeasured';
      let uncookedCells: number | undefined;
      let shot: { entityIds: Uint32Array; depth: Float32Array; color: Uint8Array } | undefined;
      const lost = w.executor.isLost();
      if (lost) {
        // Nothing can be captured or released through a lost executor: the pose fails and the pass ends here.
        failure = `pass ${n} ${p.id}: the executor reports a loss`;
        why.push('the executor reports a loss');
      } else if (!s.settled) why.push(`did not settle: ${s.detail}${s.problems.length > 0 ? ` (${s.problems.slice(0, 3).join('; ')})` : ''}`);
      else {
        // The ledger's figures are the executor's only while the two agree: read before the capture changes nothing held.
        const rec = w.runtime.stats().reconcile;
        reconcile = rec;
        if (!rec.equal) why.push(reconcileProblem(rec));
        try {
          assertCameraCell(w, p.pose, p.id);
          const trace = w.runtime.trace();
          const frame = w.runtime.frame(WORLD_VIEW, { cull: true });
          drawHashEqual = (await sha256Hex(drawListBytes(frame, trace) as Uint8Array<ArrayBuffer>)) === p.entry.drawHash;
          postProgress(`${at}: capture`);
          const capture = await w.executor.capture(frame);
          shot = capture;
          postProgress(`${at}: coverage and the reference`);
          const found = await coverageOf(w, frame, true);
          const problems = partial ? found.filter((x) => x.rule !== 'uncooked-terrain') : found;
          if (partial) uncookedCells = found.length - problems.length;
          coverageProblems = problems.length;
          coverage = problems.slice(0, 5).map((x) => `${x.rule}: ${x.detail}`);
          if (problems.length > 0) why.push(`${problems.length} coverage problems (${coverage[0]})`);
          const bytes = await refs.get(`${w.policy.id}/${p.entry.file}`);
          const got = await sha256Hex(bytes as Uint8Array<ArrayBuffer>);
          if (got !== p.entry.sha256) throw new Error(`the reference ${p.entry.file} hashes to ${got}, its entry says ${p.entry.sha256}`);
          const c = compareCapture(readReference(bytes, WORLD_VIEW), capture, { near: p.pose.near, far: p.pose.far }, ROUTE_THRESHOLDS, new Set(p.entry.terrainEntities), { partialCook: partial });
          comparison = c;
          if (!c.pass) why.push(`comparison: ${c.why.join('; ')}`);
        } catch (e) {
          why.push(message(e));
        }
      }
      const lifecycle = lifecycleProblems(w.runtime, w.ledger, LEDGER_CEILING_BYTES);
      if (lifecycle.length > 0) why.push(`lifecycle: ${lifecycle.join('; ')}`);
      const pass = why.length === 0;
      if (!pass && diagnosed < DIAGNOSIS_CAPTURES && shot !== undefined) {
        diagnosed++;
        captures.push({
          // Copies: an executor may answer views of one buffer, which a transfer list cannot name twice.
          pass: n, id: p.id, width: WORLD_VIEW.width, height: WORLD_VIEW.height, entityIds: shot.entityIds.slice(), depth: shot.depth.slice(), ...(colour ? { color: shot.color.slice() } : {}),
        });
      }
      transitions.push({
        id: p.id, cell: p.cell, pass, why, settled: s.settled, ticks: s.ticks, problems: s.problems, reconcile, comparison, coverage, coverageProblems, drawHashEqual, lifecycle,
        ...(uncookedCells === undefined ? {} : { uncookedCells }),
        ledgerHeld: w.ledger.held(), ledgerTotal: w.ledger.total(), resourceBytes: w.executor.stats().resourceBytes,
      });
      if (lost) break;
    } catch (e) {
      // A tick that rejected, or anything else unforeseen: the poses walked so far are kept.
      failure = `pass ${n} ${p.id}: ${message(e)}`;
      break;
    }
  }
  const end = w.executor.stats();
  const passed = transitions.filter((t) => t.pass).length;
  const pass: RoutePass = {
    pass: n, transitions, passed, failed: transitions.length - passed, ledgerPeakTotal, ledgerPeakByClass, ledgerLifetimePeak: w.ledger.peak(), ledgerAtStart,
    contentHighWater: measured(highWater), counters: counterDelta(counters0, w.ledger.counters()), boundaries: meter.take(),
    seqAtStart, seqAtEnd: end.appliedResourceSeq, reconcile: w.runtime.stats().reconcile, wasmMemory: measured(end.resourceBytes.wasmMemory), meshCpu: measured(end.resourceBytes.meshCpu),
    textureCpu: measured(end.resourceBytes.textureCpu), ms: performance.now() - t0,
  };
  return failure === undefined ? { pass } : { pass, failure };
}
