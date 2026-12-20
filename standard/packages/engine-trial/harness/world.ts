/**
 * The world frame: the stream runtime (`@pof-std/engine-stream`) inside the sandboxed game frame (exactly
 * `allow-scripts`, so an opaque origin with no storage and no read of `/world/`). Every byte of the world comes from
 * the host page's services through `worldClient.ts`; textures and meshes are decoded in the decode worker.
 *
 * Query:
 *  - `executor=<ExecutorId>`, `api=<GraphicsApi>` (default `cpu` for the cpu executor, else `webgl2`);
 *  - `mode=views|route|late|timed|present|passes|river|conformance|lit-cases|skin-compare`; `route` is in `worldRoute.ts`, `timed`
 *    and `present` in `worldTimed.ts`, `passes` in `worldPasses.ts`, `river` in `worldRiver.ts`, each file documenting
 *    its own query. `conformance` with `digests=1` also answers one digest per
 *    capture of the sequence, in order (`captureDigest.ts`), so two runs can be shown to have drawn the same bytes.
 *    `lit-cases` runs the lit cases no conformance step pins (`litCases.ts`) on the executor, each from a fresh init;
 *    `skin-compare` draws every frame of the skinning steps on the executor and on the CPU reference and compares
 *    the whole captures (`skinCompare.ts`);
 *  - `world=mini|trial`: which world the test or tool started the server on (the server serves one); echoed;
 *  - `target=<TextureTarget>|auto` (default auto: the first of `TARGET_ORDER` the executor lists; a target it does
 *    not list is a `fail` naming it);
 *  - `radii=<detail>,<cell>,<coarse>`: the three radii of the level policy (default those of `LEVELS_V1`, in every
 *    mode and world). The mini world's 2x2 cells lie wholly inside every radius of `LEVELS_V1`, so `mode=late` there
 *    needs `radii=0,0,0` for its late-detail and there-and-back steps to hold anything; the result names the policy;
 *  - `views`: a pose (`x`, `y`, `z`, `yaw`, `pitch` in radians, the numbers of `trials/phase2/outdoor-views.json`'s
 *    `pose`) or `view=spawn` (the world's spawn at `CAMERA.eyeHeight` above the spawn cell's sim heightfield, pitch 0).
 *    The lens (`fovY`, `near`, `far`) is always `CAMERA`'s and the capture `REFERENCE_SIZE` (`../src/views.ts`), the
 *    reference camera, so a capture can be compared with a reference; no lens number is typed in the harness. After
 *    `settle()` the run fails when the runtime's `trace().cameraCell` is not the pose's cell (clamped to the grid).
 *    `colour=1` adds the capture's RGBA colour to the result;
 *  - `decode=inprocess`: decode in the frame's own thread instead of the worker (diagnosis only). A decode worker that
 *    does not start is a `fail` on every page: `unsupported` is only for an API the browser lacks;
 *  - `chunkTimeoutMs=<n>`: the services' wall-clock timeout (default 30 000; the tests shorten it).
 *
 * Test hook (the harness's own tests only): `mode=services` sets up the clients, exposes them on
 * `window.__worldFrame`, and posts a `pass` result at once, so a test can drive the hand-off from Playwright.
 *
 * Posts one `TrialWorldResult` to the parent, its large buffers transferred. What every mode opens is in `worldOpen.ts`.
 * Before that it posts progress messages (`worldClient.ts` `postProgress`: the stage, the pass and pose, what it
 * awaits), of which the host keeps the last, so a page that never answers can be diagnosed from the host page.
 */
import type { Capture, ExecutorInfo, TextureTarget } from '@pof-std/engine-render3d';
import {
  failingExecutor, lateArrivalSteps, lifecycleProblems, runLateArrival, scriptedChunks, stepsThatHeldNothing, type CameraPose, type FailingExecutor,
  type ChunkSource, type LateStepResult, type RuntimeStats, type ScriptedChunks,
} from '@pof-std/engine-stream';
import { cellAt, decodePhf1, groundHeightAt } from '@pof-std/engine-world';
import type { CoverageProblem } from '../src/coverage.ts';
import type { CellStatus } from '../src/report.ts';
import { CAMERA } from '../src/views.ts';
import { digesting } from './captureDigest.ts';
import { runConformance, type ConformanceStep } from './conformance.ts';
import { runLitCases, type LitCaseResult } from './litCases.ts';
import { EXECUTORS } from './registry.ts';
import { runSkinCompare, skinCompareProblems, type SkinCompareResult } from './skinCompare.ts';
import type { Measured } from '../src/phase2.ts';
import {
  fixture, fixtureTextures, hostChunks, hostDocs, hostRefs, inProcessDecode, postProgress, progressEvery, startDecodeWorker, type DocClient, type RefClient,
} from './worldClient.ts';
import {
  LEDGER_CEILING_BYTES, LENS, WORLD_VIEW, WorldOpenError, assertCameraCell, canvasOf, chooseTarget, coverageOf, factoryOf, initExecutor, message, openDecode,
  openWorld, policyRecord, timeoutOf, type OpenedWorld, type PolicyRecord,
} from './worldOpen.ts';
import { reconcileProblem, releaseFigures, releaseProblem, route, type RouteRelease, type RouteResult } from './worldRoute.ts';
import { present, timed, type PresentResult, type TimedResult } from './worldTimed.ts';
import { passes, type PassesResult } from './worldPasses.ts';
import { river, type RiverResult } from './worldRiver.ts';

export type * from './worldRoute.ts';
export type * from './worldTimed.ts';
export type { BoundaryTimes } from './worldMeter.ts';
export type { RouteExitCheck } from './routeCheck.ts';
export type { HostServices, ServiceCounters, WorldProgress } from './chunkHost.ts';
export {
  LEDGER_CEILING_BYTES, LEDGER_HEADROOM_BYTES, WORLD_VIEW, WorldOpenError, chooseTarget, openWorld, policyFor, retentionFor, type OpenHooks, type OpenedWorld,
  type PipelineRecord,
} from './worldOpen.ts';

export const WORLD_RESULT_KIND = 'pof.trial-world-result';
/**
 * The capture of every late-arrival tick: the invariants read the trace and the executor's counts, not pixels, so a
 * small capture checks the same and costs a fraction of a 320 x 180 one on every tick.
 */
export const LATE_VIEW = { width: 96, height: 54 } as const;

export interface ViewsResult {
  pose: CameraPose;
  width: number;
  height: number;
  /** The capture of the settled frame (culled), transferred. */
  entityIds: Uint32Array;
  /** The capture's RGBA colour, transferred; only with `colour=1`. */
  color?: Uint8Array;
  depth: Float32Array;
  /** `verifyCoverage` of the trace and that frame with `culled: true` and the capture's own counts. */
  coverage: CoverageProblem[];
  lifecycle: string[];
  stats: RuntimeStats;
}

export interface LateResult {
  /** The steps that finished, in order; fewer than the script's when `failure` names a throw. */
  steps: LateStepResult[];
  /** Every invariant problem, each prefixed with its step and tick. */
  problems: string[];
  /**
   * Steps whose rule no request matched. Only a step the script marked `skipped` is exempt (its `note` says why); a
   * step that carries a descriptive note and ran must hold what it says.
   */
  heldNothing: string[];
  ticks: number;
  /** `runtime.stats().failures` at the end of the run, before the release. */
  failures: RuntimeStats['failures'];
  /** Resource batches refused during the `refused-batch` step (the run fails when it is 0). */
  refusedInStep: number;
  /**
   * What `releaseAll` left after the last step (the route's release figures); the run fails unless `zero`.
   * `unmeasured` when the release itself threw (`failure` says why).
   */
  release: Measured<RouteRelease>;
  /** What stopped the run early: a step that threw, or the release. `unmeasured` when it ran to its end. */
  failure: Measured<string>;
}

/** The world frame's one message to its parent: one mode's result beside the fields every mode fills. */
export interface TrialWorldResult {
  kind: typeof WORLD_RESULT_KIND;
  mode: string;
  status: CellStatus;
  /** Empty only for a pass. */
  detail: string;
  /** `self.origin` in the frame: `'null'` while the sandbox holds. */
  origin: string;
  world?: string;
  info?: ExecutorInfo;
  target?: TextureTarget;
  decode?: 'worker' | 'inprocess';
  policy?: PolicyRecord;
  views?: ViewsResult;
  late?: LateResult;
  conformance?: ConformanceStep[];
  /** With `digests=1`: `frame <n>: <digest>` for every capture of the conformance sequence, in order. */
  captureDigests?: string[];
  /** With `mode=lit-cases`: each case's answer. */
  litCases?: LitCaseResult[];
  /** With `mode=skin-compare`: each skinning frame against the CPU reference. */
  skinCompare?: SkinCompareResult;
  route?: RouteResult;
  timed?: TimedResult;
  present?: PresentResult;
  passes?: PassesResult;
  river?: RiverResult;
  ms: number;
}

/** Test hooks of `mode=services` (the harness's own tests). */
export interface WorldFrameHooks {
  chunks: ChunkSource;
  docs: DocClient;
  refs: RefClient;
  startDecodeWorker: typeof startDecodeWorker;
  inProcessDecode: typeof inProcessDecode;
  fixture: typeof fixture;
}

declare global {
  interface Window {
    __worldFrame?: WorldFrameHooks;
  }
}

/** The world's spawn at `CAMERA.eyeHeight` above the spawn cell's sim heightfield, pitch 0, with the reference lens. */
async function spawnPose(w: OpenedWorld): Promise<CameraPose> {
  const g = w.world.grid;
  const at = cellAt(g, w.world.spawn.x, w.world.spawn.z);
  if (at === undefined) throw new Error('view=spawn: the spawn lies outside the grid');
  const shard = await w.shard(Math.floor(at.x / g.shardCells), Math.floor(at.z / g.shardCells));
  const cell = shard.cells.find((c) => c.x === at.x && c.z === at.z);
  if (cell === undefined) throw new Error(`view=spawn: shard (${shard.x}, ${shard.z}) has no cell (${at.x}, ${at.z})`);
  const h = decodePhf1(await w.chunks.get(shard.resources[cell.sim.heightfield].sha256));
  if (!h.ok) throw new Error(`view=spawn: the sim heightfield: ${h.reason}: ${h.detail}`);
  const y = groundHeightAt(h.value, w.world.spawn.x - (g.originX + at.x * g.cellSize), w.world.spawn.z - (g.originZ + at.z * g.cellSize)) + CAMERA.eyeHeight;
  return { x: w.world.spawn.x, y, z: w.world.spawn.z, yaw: w.world.spawn.yaw, pitch: 0, ...LENS };
}

function queryPose(q: URLSearchParams): CameraPose {
  const n = (k: string): number => {
    const v = Number(q.get(k));
    if (q.get(k) === null || !Number.isFinite(v)) throw new Error(`views: the pose needs a finite ${k} (or view=spawn)`);
    return v;
  };
  return { x: n('x'), y: n('y'), z: n('z'), yaw: n('yaw'), pitch: n('pitch'), ...LENS };
}

/** What a mode answers: its part of the result and the buffers to transfer. */
export type Run = { result: Omit<TrialWorldResult, 'kind' | 'mode' | 'origin' | 'ms'>; transfer?: Transferable[] };

async function views(q: URLSearchParams): Promise<Run> {
  const w = await openWorld(q);
  const base = { info: w.info, target: w.target, decode: w.decode, policy: policyRecord(w.policy) };
  let capture: Capture | undefined;
  try {
    const pose = q.get('view') === 'spawn' ? await spawnPose(w) : queryPose(q);
    postProgress('views: settle');
    w.runtime.setCamera(pose);
    await w.runtime.settle();
    // The coverage helper and the verifier centre on the cell the runtime reports, so that report is checked first.
    assertCameraCell(w, pose, 'views');
    const frame = w.runtime.frame(WORLD_VIEW, { cull: true });
    postProgress('views: capture');
    capture = await w.executor.capture(frame);
    postProgress('views: coverage');
    const coverage = await coverageOf(w, frame, true);
    const lifecycle = lifecycleProblems(w.runtime, w.ledger, LEDGER_CEILING_BYTES);
    const stats = w.runtime.stats();
    postProgress('views: release');
    const closing = await w.close();
    // The settled pose's ledger must be the executor's own account, as in the route (`reconcile.equal`).
    const problems = [
      ...coverage.map((p) => `coverage ${p.rule}: ${p.detail}`), ...lifecycle.map((p) => `lifecycle: ${p}`), ...(stats.reconcile.equal ? [] : [reconcileProblem(stats.reconcile)]),
      ...closing,
    ];
    const colour = q.get('colour') === '1';
    const v: ViewsResult = {
      pose, width: capture.width, height: capture.height, entityIds: capture.entityIds, depth: capture.depth, coverage, lifecycle, stats,
      ...(colour ? { color: capture.color } : {}),
    };
    return {
      result: { ...base, status: problems.length === 0 ? 'pass' : 'fail', detail: problems.join('; '), views: v },
      transfer: [capture.entityIds.buffer, capture.depth.buffer, ...(colour ? [capture.color.buffer] : [])],
    };
  } catch (e) {
    await w.close();
    throw e;
  }
}

async function late(q: URLSearchParams): Promise<Run> {
  let scripted: ScriptedChunks | undefined;
  let failing: FailingExecutor | undefined;
  const timer = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const w = await openWorld(q, {
    chunks: (c) => (scripted = scriptedChunks(c, [])).source,
    executor: (e) => (failing = failingExecutor(e, {})),
    // A decode runs in the worker: an idle tick advances the script and gives real work 50 ms of the wall clock.
    wait: async (inFlight) => {
      await scripted!.step();
      await Promise.race([...inFlight, timer(50)]);
    },
  });
  const base = { info: w.info, target: w.target, decode: w.decode, policy: policyRecord(w.policy) };
  try {
    const shards = await w.allShards();
    const start = cellAt(w.world.grid, w.world.spawn.x, w.world.spawn.z);
    if (start === undefined) throw new Error('late: the spawn lies outside the grid');
    const steps = lateArrivalSteps({ world: w.world, catalog: w.catalog, shards, policy: w.policy, start });
    const problems: string[] = [];
    let ticks = 0;
    /** `failures.batch` at the end of each step, to see that the refused-batch step really refused one. */
    const batchAtEnd = new Map<string, number>();
    /** The steps that finished, kept as they finish, so a later step that throws does not take them with it. */
    const results: LateStepResult[] = [];
    const stopped: string[] = [];
    const say = progressEvery();
    try {
      await runLateArrival(steps, {
        world: w.world, runtime: w.runtime, scripted: scripted!, executor: failing!,
        async onTick(step, r, o) {
          ticks++;
          say(`late: step ${step}`, () => `tick ${r.tick}, ${r.pending} pending`);
          // The invariants of engine-trial/test/lateArrival.test.ts: coverage of the unculled frame with the capture's
          // own counts (exempt only in step 1's cold start), and the ledger and residency invariants, never exempt.
          const frame = w.runtime.frame(LATE_VIEW, { cull: false });
          await w.executor.capture(frame);
          const s = w.executor.stats();
          const cover = (await coverageOf(w, frame, false)).map((p) => `${p.rule}: ${p.detail}`);
          if (s.skippedInstances !== 0) cover.push(`the capture skipped ${s.skippedInstances} instances`);
          if (s.ignoredHandles !== 0) cover.push(`the capture ignored ${s.ignoredHandles} handles`);
          const now = [...(o.cold ? [] : cover), ...lifecycleProblems(w.runtime, w.ledger, LEDGER_CEILING_BYTES)];
          problems.push(...now.map((p) => `${step}, tick ${r.tick}: ${p}`));
        },
        onSettled(step, _report, result) {
          results.push(result);
          batchAtEnd.set(step, w.runtime.stats().failures.batch);
        },
      });
    } catch (e) {
      // A step that threw (it did not settle, a tick rejected): the steps before it are answered with why it stopped.
      stopped.push(`after ${results.length} of ${steps.length} steps: ${message(e)}`);
    }
    const failures = w.runtime.stats().failures;
    const at = steps.findIndex((x) => x.name === 'refused-batch');
    const refusedRan = results.some((x) => x.name === 'refused-batch');
    const refusedInStep = at < 0 || !refusedRan ? 0 : (batchAtEnd.get('refused-batch') ?? 0) - (at === 0 ? 0 : batchAtEnd.get(steps[at - 1].name) ?? 0);
    const heldNothing = stepsThatHeldNothing(results);
    // After the last step: release everything and read what is left; nothing is verified from here on (ruling 3).
    let release: Measured<RouteRelease> = 'unmeasured';
    try {
      release = await releaseFigures(w);
    } catch (e) {
      stopped.push(`release: ${message(e)}`);
    }
    const closing = await w.close();
    const why = [...problems.slice(0, 20), ...stopped, ...(release === 'unmeasured' ? [] : closing)];
    if (problems.length > 20) why.push(`and ${problems.length - 20} more problems`);
    const first = results[0];
    if (first !== undefined && !(first.coldTicks < first.ticks)) why.push(`step 1 was cold for all of its ${first.ticks} ticks`);
    if (heldNothing.length > 0) why.push(`steps that held nothing: ${heldNothing.join(', ')}`);
    if (refusedRan && refusedInStep === 0) why.push('the refused-batch step ended with failures.batch unchanged: nothing was refused');
    if (release !== 'unmeasured' && !release.zero) why.push(releaseProblem(release));
    const lateResult: LateResult = {
      steps: results, problems, heldNothing, ticks, failures, refusedInStep, release, failure: stopped.length === 0 ? 'unmeasured' : stopped.join('; '),
    };
    return { result: { ...base, status: why.length === 0 ? 'pass' : 'fail', detail: why.join('; '), late: lateResult } };
  } catch (e) {
    await w.close();
    throw e;
  }
}

/** The conformance sequence on the executor with the fixtures' real texels from the decode worker. */
async function conformance(q: URLSearchParams): Promise<Run> {
  const { api, make } = factoryOf(q);
  const probe = await initExecutor(make, api, 64, 64);
  probe.executor.destroy();
  const target = chooseTarget(q, probe.info);
  const decode = await openDecode(q);
  try {
    const textures = await fixtureTextures(decode.service, target);
    const digests: string[] | undefined = q.get('digests') === '1' ? [] : undefined;
    const made = digests === undefined ? make : async () => digesting(await make(), digests);
    const steps = await runConformance(made, () => ({ canvas: canvasOf(64, 64), api, width: 64, height: 64 }), () => textures);
    const broken = steps.filter((s) => !s.ok);
    return {
      result: {
        info: probe.info, target, decode: decode.kind, conformance: steps, ...(digests === undefined ? {} : { captureDigests: digests }),
        status: broken.length === 0 ? 'pass' : 'fail', detail: broken.map((s) => `${s.name}: ${s.detail}`).join('; '),
      },
    };
  } finally {
    decode.close();
  }
}

/** The lit cases of `litCases.ts` on the executor, each from a fresh init on a new 64 x 64 canvas. */
async function litCases(q: URLSearchParams): Promise<Run> {
  const { api, make } = factoryOf(q);
  const { results, info } = await runLitCases(make, () => ({ canvas: canvasOf(64, 64), api, width: 64, height: 64 }));
  const broken = results.filter((r) => !r.ok);
  return {
    result: {
      ...(info === undefined ? {} : { info }), litCases: results,
      status: broken.length === 0 ? 'pass' : 'fail', detail: broken.map((r) => `${r.name}: ${r.detail}`).join('; '),
    },
  };
}

/** The skinning steps' frames on the executor against the CPU reference (`skinCompare.ts`), each step from a fresh init of both. */
async function skinCompare(q: URLSearchParams): Promise<Run> {
  const { api, make } = factoryOf(q);
  const reference = EXECUTORS.cpu;
  if (!reference) throw new Error('the cpu reference is not registered');
  const { result, info } = await runSkinCompare(make, () => ({ canvas: canvasOf(64, 64), api, width: 64, height: 64 }), reference, () => ({ api: 'cpu', width: 64, height: 64 }));
  const problems = skinCompareProblems(result);
  return { result: { ...(info === undefined ? {} : { info }), skinCompare: result, status: problems.length === 0 ? 'pass' : 'fail', detail: problems.join('; ') } };
}

function services(q: URLSearchParams): Run {
  const timeout = timeoutOf(q);
  window.__worldFrame = { chunks: hostChunks(timeout), docs: hostDocs(timeout), refs: hostRefs(timeout), startDecodeWorker, inProcessDecode, fixture };
  return { result: { status: 'pass', detail: '' } };
}

async function run(q: URLSearchParams): Promise<Run> {
  const mode = q.get('mode') ?? '';
  postProgress('start');
  try {
    if (mode === 'views') return await views(q);
    if (mode === 'late') return await late(q);
    if (mode === 'conformance') return await conformance(q);
    if (mode === 'lit-cases') return await litCases(q);
    if (mode === 'skin-compare') return await skinCompare(q);
    if (mode === 'services') return services(q);
    if (mode === 'route') return await route(q);
    if (mode === 'timed') return await timed(q);
    if (mode === 'present') return await present(q);
    if (mode === 'passes') return await passes(q);
    if (mode === 'river') return await river(q);
    return { result: { status: 'fail', detail: `query: unknown mode '${mode}'` } };
  } catch (e) {
    if (e instanceof WorldOpenError) return { result: { status: e.status, detail: e.message } };
    return { result: { status: 'fail', detail: `${mode}: ${message(e)}` } };
  }
}

const t0 = performance.now();
const query = new URLSearchParams(location.search);
void run(query).then(({ result, transfer }) => {
  const world = query.get('world');
  const head = { kind: WORLD_RESULT_KIND, mode: query.get('mode') ?? '', origin: self.origin, ...(world === null ? {} : { world }) } as const;
  const out: TrialWorldResult = { ...head, ...result, ms: performance.now() - t0 };
  try {
    parent.postMessage(out, '*', transfer ?? []);
  } catch (e) {
    // A result that cannot be posted (it would not clone, a buffer already detached) still reaches the host, as a fail.
    const failed: TrialWorldResult = { ...head, status: 'fail', detail: `post: the result could not be posted: ${message(e)}`, ms: performance.now() - t0 };
    parent.postMessage(failed, '*');
  }
});
