/**
 * The world frame: the stream runtime (`@pof-std/engine-stream`) inside the sandboxed game frame (exactly
 * `allow-scripts`, so an opaque origin with no storage and no read of `/world/`). Every byte of the world comes from
 * the host page's services through `worldClient.ts`; textures and meshes are decoded in the decode worker.
 *
 * Query:
 *  - `executor=<ExecutorId>`, `api=<GraphicsApi>` (default `cpu` for the cpu executor, else `webgl2`);
 *  - `mode=views|route|late|timed|conformance`; `route` and `timed` answer `fail` until Task 15 writes them;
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
 *  - `decode=inprocess`: decode in the frame's own thread instead of the worker (diagnosis only);
 *  - `chunkTimeoutMs=<n>`: the services' wall-clock timeout (default 30 000; the tests shorten it).
 *
 * Test hook (the harness's own tests only): `mode=services` sets up the clients, exposes them on
 * `window.__worldFrame`, and posts a `pass` result at once, so a test can drive the hand-off from Playwright.
 *
 * Posts one `TrialWorldResult` to the parent, its large buffers transferred.
 */
import { parseCatalog, parseCatalogShard, parseWorld, type Catalog, type CatalogShard, type World } from '@pof-std/contracts';
import type { Capture, Executor, ExecutorId, ExecutorInfo, GraphicsApi, TextureTarget } from '@pof-std/engine-render3d';
import {
  TARGET_ORDER, createMemoryLedger, createWorldRuntime, failingExecutor, lateArrivalSteps, lifecycleProblems, runLateArrival, scriptedChunks,
  stepsThatHeldNothing, type CameraPose, type ChunkSource, type DecodeService, type FailingExecutor, type LateStepResult, type MemoryLedger,
  type Retention, type RuntimeOptions, type RuntimeStats, type ScriptedChunks, type WorldRuntime,
} from '@pof-std/engine-stream';
import { LEVELS_V1, cellAt, decodePhf1, groundHeightAt, shardCounts, type LevelPolicy } from '@pof-std/engine-world';
import { verifyCoverage, type CoverageProblem } from '../src/coverage.ts';
import { CAMERA, REFERENCE_SIZE } from '../src/views.ts';
import type { CellStatus } from '../src/report.ts';
import { runConformance, type ConformanceStep } from './conformance.ts';
import { EXECUTORS, NotBuiltError } from './registry.ts';
import {
  DEFAULT_TIMEOUT_MS, fixture, fixtureTextures, hostChunks, hostDocs, hostRefs, inProcessDecode, startDecodeWorker,
  type DocClient, type RefClient,
} from './worldClient.ts';

export const WORLD_RESULT_KIND = 'pof.trial-world-result';
/** The capture size of every world mode: the reference size, so a capture compares with a reference. */
export const WORLD_VIEW = REFERENCE_SIZE;
/**
 * The capture of every late-arrival tick: the invariants read the trace and the executor's counts, not pixels, so a
 * small capture checks the same and costs a fraction of a 320 x 180 one on every tick.
 */
export const LATE_VIEW = { width: 96, height: 54 } as const;
export const LEDGER_CEILING_BYTES = 838_860_800;
export const LEDGER_HEADROOM_BYTES = 67_108_864;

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
  steps: LateStepResult[];
  /** Every invariant problem, each prefixed with its step and tick. */
  problems: string[];
  heldNothing: string[];
  ticks: number;
  /** `runtime.stats().failures` at the end of the run, before the release. */
  failures: RuntimeStats['failures'];
  /** Resource batches refused during the `refused-batch` step (the run fails when it is 0). */
  refusedInStep: number;
}

/** The world frame's one message to its parent. Task 15 adds its own mode results beside these. */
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
  policy?: { id: string; detailRadiusCells: number; cellRadiusShards: number; coarseRadiusShards: number };
  views?: ViewsResult;
  late?: LateResult;
  conformance?: ConformanceStep[];
  ms: number;
}

/** What `openWorld` gives a mode. `close()` answers the problems it met (a `releaseAll` that rejected). */
export interface OpenedWorld {
  runtime: WorldRuntime;
  executor: Executor;
  info: ExecutorInfo;
  target: TextureTarget;
  chunks: ChunkSource;
  ledger: MemoryLedger;
  world: World;
  catalog: Catalog;
  policy: LevelPolicy;
  decode: 'worker' | 'inprocess';
  /** The host's document service. */
  docs: DocClient;
  /** Loads a shard through the host (cached): the runtime's own loader. */
  shard(sx: number, sz: number): Promise<CatalogShard>;
  /**
   * The shards the coverage verifier needs around `cell`: every catalog shard whose Chebyshev shard distance from the
   * cell's shard is at most the policy's `coarseRadiusShards` (clipped to the grid), loaded through the document
   * service by a loader of its own, never the runtime's, so what the runtime chose to load cannot shrink what is
   * required. A shard that cannot be loaded rejects, naming it: a failure of the run, not a smaller requirement.
   */
  coverageShards(cell: { x: number; z: number }): Promise<CatalogShard[]>;
  /** Every catalog shard, through the same independent loader. */
  allShards(): Promise<CatalogShard[]>;
  close(): Promise<string[]>;
}

/** Lets a mode wrap what the runtime is built from (the late script wraps the chunks and the executor). */
export interface OpenHooks {
  chunks?: (c: ChunkSource) => ChunkSource;
  executor?: (e: Executor) => Executor;
  wait?: RuntimeOptions['wait'];
  policy?: LevelPolicy;
}

/** A failure of `openWorld` that is not `fail`: the executor or the decode worker is not there. */
export class WorldOpenError extends Error {
  override name = 'WorldOpenError';
  status: CellStatus;
  constructor(status: CellStatus, detail: string) {
    super(detail);
    this.status = status;
  }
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

const EXECUTOR_IDS: readonly string[] = ['playcanvas', 'poof', 'wgpu', 'cpu'];
const APIS: readonly string[] = ['webgl2', 'webgpu', 'cpu'];
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function parsed<T>(what: string, r: { ok: true; value: T } | { ok: false; issues: unknown }): T {
  if (!r.ok) throw new Error(`${what} does not parse: ${JSON.stringify(r.issues).slice(0, 300)}`);
  return r.value;
}

/** The copies an executor keeps (ruling 5). */
export function retentionFor(info: ExecutorInfo): Retention {
  if (info.executor === 'cpu') return { gpu: false, meshCpu: true, textureCpu: true };
  if (info.executor === 'playcanvas') return { gpu: true, meshCpu: true, textureCpu: !info.features.includes('release-sources') };
  return { gpu: true, meshCpu: false, textureCpu: false };
}

/** `target=auto` (or absent): the first of TARGET_ORDER the executor lists; an explicit target must be listed. */
export function chooseTarget(q: URLSearchParams, info: ExecutorInfo): TextureTarget {
  const asked = q.get('target') ?? 'auto';
  if (asked === 'auto') return TARGET_ORDER.find((t) => info.textureTargets.includes(t)) ?? 'rgba8';
  const t = TARGET_ORDER.find((x) => x === asked);
  if (t === undefined || !info.textureTargets.includes(t)) throw new Error(`target: ${asked} is not one of the executor's texture targets (${info.textureTargets.join(', ')})`);
  return t;
}

/** LEVELS_V1 with the query's `radii=d,c,k`, or `fallback` radii when the query names none. */
export function policyFor(q: URLSearchParams, fallback?: [number, number, number]): LevelPolicy {
  const raw = q.get('radii');
  const r = raw === null ? fallback : raw.split(',').map(Number);
  if (r === undefined) return LEVELS_V1;
  if (r.length !== 3 || !r.every((n) => Number.isInteger(n) && n >= 0)) throw new Error(`radii: '${raw ?? ''}' is not three non-negative integers`);
  return { ...LEVELS_V1, id: `levels-v1-radii-${r.join('-')}`, detailRadiusCells: r[0], cellRadiusShards: r[1], coarseRadiusShards: r[2] };
}

function timeoutOf(q: URLSearchParams): number {
  const n = Number(q.get('chunkTimeoutMs'));
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  document.body.appendChild(canvas);
  return canvas;
}

function factoryOf(q: URLSearchParams): { id: ExecutorId; api: GraphicsApi; make: () => Promise<Executor> } {
  const id = q.get('executor') ?? '';
  const factory = EXECUTOR_IDS.includes(id) ? EXECUTORS[id as ExecutorId] : undefined;
  if (!factory) throw new WorldOpenError('not-built', 'executor not registered');
  const api = q.get('api') ?? (id === 'cpu' ? 'cpu' : 'webgl2');
  if (!APIS.includes(api)) throw new Error(`query: unknown api '${api}'`);
  const make = async (): Promise<Executor> => {
    try {
      return await factory();
    } catch (e) {
      if (e instanceof NotBuiltError) throw new WorldOpenError('not-built', e.message);
      throw e;
    }
  };
  return { id: id as ExecutorId, api: api as GraphicsApi, make };
}

/** Creates and inits an executor on a canvas of `width` x `height`. */
async function initExecutor(make: () => Promise<Executor>, api: GraphicsApi, width: number, height: number): Promise<{ executor: Executor; info: ExecutorInfo }> {
  const executor = await make();
  const init = await executor.init({ canvas: canvasOf(width, height), api, width, height });
  if (!init.ok) {
    executor.destroy();
    if (init.reason === 'api-unavailable') throw new WorldOpenError('unsupported', init.detail.trim() === '' ? 'init: api-unavailable' : init.detail);
    throw new Error(`init: init-failed: ${init.detail}`);
  }
  return { executor, info: init.info };
}

/** The decode worker, or in-process with `decode=inprocess`; a worker that does not start is `unsupported`. */
async function openDecode(q: URLSearchParams): Promise<{ service: DecodeService; kind: 'worker' | 'inprocess'; close(): void }> {
  if (q.get('decode') === 'inprocess') {
    const service = await inProcessDecode();
    return { service, kind: 'inprocess', close: () => service.close() };
  }
  const w = await startDecodeWorker();
  if (typeof w === 'string') throw new WorldOpenError('unsupported', `decode worker: ${w}`);
  return { service: w.service, kind: 'worker', close: () => w.close() };
}

/**
 * Opens the world the host serves: the executor from the registry inited on a canvas of the capture size, the texture
 * target, `world.json` and the catalog through the host (parsed with the contract parsers), and the runtime with the
 * level policy, a ledger of 800 MiB with 64 MiB headroom, and the executor's retention. `close()` releases everything,
 * destroys the executor and terminates the decode worker. Throws `WorldOpenError` for `not-built` and `unsupported`.
 */
export async function openWorld(q: URLSearchParams, hooks: OpenHooks = {}): Promise<OpenedWorld> {
  const { api, make } = factoryOf(q);
  const timeout = timeoutOf(q);
  const docs = hostDocs(timeout);
  const host = hostChunks(timeout);
  const decode = await openDecode(q);
  let executor: Executor | undefined;
  try {
    const made = await initExecutor(make, api, WORLD_VIEW.width, WORLD_VIEW.height);
    executor = hooks.executor ? hooks.executor(made.executor) : made.executor;
    const info = made.info;
    const target = chooseTarget(q, info);
    const world = parsed('world.json', parseWorld(JSON.parse(await docs.get('world.json'))));
    const catalog = parsed(world.catalog.path, parseCatalog(JSON.parse(await docs.get(world.catalog.path, world.catalog.sha256))));
    const loaded = new Map<string, Promise<CatalogShard>>();
    const shard = (sx: number, sz: number): Promise<CatalogShard> => {
      const key = `${sx},${sz}`;
      let p = loaded.get(key);
      if (p === undefined) {
        const entry = catalog.shards.find((s) => s.x === sx && s.z === sz);
        p = entry === undefined
          ? Promise.reject(new Error(`missing: the catalog names no shard (${sx}, ${sz})`))
          : docs.get(entry.path, entry.sha256).then((text) => parsed(entry.path, parseCatalogShard(JSON.parse(text))));
        loaded.set(key, p);
        // A failed load is tried again on the runtime's next ask.
        p.catch(() => loaded.delete(key));
      }
      return p;
    };
    const chunks = hooks.chunks ? hooks.chunks(host) : host;
    const policy = hooks.policy ?? policyFor(q);
    const ledger = createMemoryLedger({ ceilingBytes: LEDGER_CEILING_BYTES, headroomBytes: LEDGER_HEADROOM_BYTES });
    const runtime = createWorldRuntime({
      world, catalog, shards: { load: shard }, chunks, decode: decode.service, executor, target, policy, ledger, retention: retentionFor(info),
      ...(hooks.wait === undefined ? {} : { wait: hooks.wait }),
    });
    // The coverage verifier's own shard loader: separate requests, a separate cache, failures not kept.
    const verifierCache = new Map<string, Promise<CatalogShard>>();
    const verifierShard = (entry: Catalog['shards'][number]): Promise<CatalogShard> => {
      const key = `${entry.x},${entry.z}`;
      let p = verifierCache.get(key);
      if (p === undefined) {
        p = docs.get(entry.path, entry.sha256)
          .then((text) => parsed(entry.path, parseCatalogShard(JSON.parse(text))))
          .catch((e: unknown) => {
            verifierCache.delete(key);
            throw new Error(`coverage: shard (${entry.x}, ${entry.z}) (${entry.path}) could not be loaded: ${message(e)}`);
          });
        verifierCache.set(key, p);
      }
      return p;
    };
    const counts = shardCounts(world.grid);
    const coverageShards = (cell: { x: number; z: number }): Promise<CatalogShard[]> => {
      const cx = Math.floor(cell.x / world.grid.shardCells);
      const cz = Math.floor(cell.z / world.grid.shardCells);
      const r = policy.coarseRadiusShards;
      const wanted: Promise<CatalogShard>[] = [];
      for (let sz = Math.max(0, cz - r); sz <= Math.min(counts.z - 1, cz + r); sz++) {
        for (let sx = Math.max(0, cx - r); sx <= Math.min(counts.x - 1, cx + r); sx++) {
          const entry = catalog.shards.find((e) => e.x === sx && e.z === sz);
          wanted.push(entry === undefined ? Promise.reject(new Error(`coverage: the catalog names no shard (${sx}, ${sz})`)) : verifierShard(entry));
        }
      }
      return Promise.all(wanted);
    };
    const ex = executor;
    return {
      runtime, executor: ex, info, target, chunks, ledger, world, catalog, policy, decode: decode.kind, docs, shard, coverageShards,
      allShards: () => Promise.all(catalog.shards.map(verifierShard)),
      async close() {
        const problems: string[] = [];
        try {
          await runtime.releaseAll();
        } catch (e) {
          problems.push(`releaseAll rejected: ${message(e)}`);
        }
        try {
          ex.destroy();
        } catch (e) {
          problems.push(`destroy threw: ${message(e)}`);
        }
        decode.close();
        return problems;
      },
    };
  } catch (e) {
    try {
      executor?.destroy();
    } catch {
      // the open failed already; that is what is reported
    }
    decode.close();
    throw e;
  }
}

/** The reference camera's lens, added to every pose the harness builds. */
const LENS = { fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far };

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

/** The cell of a pose, clamped to the grid (a pose outside it uses the nearest cell). */
function poseCell(world: World, pose: CameraPose): { x: number; z: number } {
  const g = world.grid;
  const clamp = (v: number, n: number): number => Math.min(n - 1, Math.max(0, v));
  return { x: clamp(Math.floor((pose.x - g.originX) / g.cellSize), g.cellsX), z: clamp(Math.floor((pose.z - g.originZ) / g.cellSize), g.cellsZ) };
}

const radiiOf = (p: LevelPolicy) => ({ detailCells: p.detailRadiusCells, cellShards: p.cellRadiusShards, coarseShards: p.coarseRadiusShards });
const policyRecord = (p: LevelPolicy): NonNullable<TrialWorldResult['policy']> =>
  ({ id: p.id, detailRadiusCells: p.detailRadiusCells, cellRadiusShards: p.cellRadiusShards, coarseRadiusShards: p.coarseRadiusShards });

/** Coverage of a frame and the capture's own account of it, over the shards `coverageShards` loads for the trace's camera cell. */
async function coverageOf(w: OpenedWorld, frame: ReturnType<WorldRuntime['frame']>, culled: boolean): Promise<CoverageProblem[]> {
  const s = w.executor.stats();
  const trace = w.runtime.trace();
  const shards = await w.coverageShards(trace.cameraCell);
  return verifyCoverage({
    world: w.world, catalog: w.catalog, shards, radii: radiiOf(w.policy), trace, frame, culled,
    stats: { instances: s.instances, skippedInstances: s.skippedInstances, ignoredHandles: s.ignoredHandles },
  });
}

type Run = { result: Omit<TrialWorldResult, 'kind' | 'mode' | 'origin' | 'ms'>; transfer?: Transferable[] };

async function views(q: URLSearchParams): Promise<Run> {
  const w = await openWorld(q);
  const base = { info: w.info, target: w.target, decode: w.decode, policy: policyRecord(w.policy) };
  let capture: Capture | undefined;
  try {
    const pose = q.get('view') === 'spawn' ? await spawnPose(w) : queryPose(q);
    w.runtime.setCamera(pose);
    await w.runtime.settle();
    // The coverage helper and the verifier centre on the cell the runtime reports, so that report is checked first.
    const want = poseCell(w.world, pose);
    const got = w.runtime.trace().cameraCell;
    if (got.x !== want.x || got.z !== want.z) throw new Error(`views: the runtime reports camera cell (${got.x}, ${got.z}), the pose's cell is (${want.x}, ${want.z})`);
    const frame = w.runtime.frame(WORLD_VIEW, { cull: true });
    capture = await w.executor.capture(frame);
    const coverage = await coverageOf(w, frame, true);
    const lifecycle = lifecycleProblems(w.runtime, w.ledger, LEDGER_CEILING_BYTES);
    const stats = w.runtime.stats();
    const closing = await w.close();
    const problems = [
      ...coverage.map((p) => `coverage ${p.rule}: ${p.detail}`), ...lifecycle.map((p) => `lifecycle: ${p}`), ...closing,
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
    const results = await runLateArrival(steps, {
      world: w.world, runtime: w.runtime, scripted: scripted!, executor: failing!,
      async onTick(step, r, o) {
        ticks++;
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
      onSettled(step) {
        batchAtEnd.set(step, w.runtime.stats().failures.batch);
      },
    });
    const failures = w.runtime.stats().failures;
    const at = steps.findIndex((x) => x.name === 'refused-batch');
    const refusedInStep = at < 0 ? 0 : (batchAtEnd.get('refused-batch') ?? 0) - (at === 0 ? 0 : batchAtEnd.get(steps[at - 1].name) ?? 0);
    const heldNothing = stepsThatHeldNothing(results);
    const closing = await w.close();
    const why = [...problems.slice(0, 20), ...closing];
    if (problems.length > 20) why.push(`and ${problems.length - 20} more problems`);
    const first = results[0];
    if (first !== undefined && !(first.coldTicks < first.ticks)) why.push(`step 1 was cold for all of its ${first.ticks} ticks`);
    if (heldNothing.length > 0) why.push(`steps that held nothing: ${heldNothing.join(', ')}`);
    if (refusedInStep === 0) why.push('the refused-batch step ended with failures.batch unchanged: nothing was refused');
    return {
      result: { ...base, status: why.length === 0 ? 'pass' : 'fail', detail: why.join('; '), late: { steps: results, problems, heldNothing, ticks, failures, refusedInStep } },
    };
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
    const steps = await runConformance(make, () => ({ canvas: canvasOf(64, 64), api, width: 64, height: 64 }), () => textures);
    const broken = steps.filter((s) => !s.ok);
    return {
      result: {
        info: probe.info, target, decode: decode.kind, conformance: steps,
        status: broken.length === 0 ? 'pass' : 'fail', detail: broken.map((s) => `${s.name}: ${s.detail}`).join('; '),
      },
    };
  } finally {
    decode.close();
  }
}

function services(q: URLSearchParams): Run {
  const timeout = timeoutOf(q);
  window.__worldFrame = { chunks: hostChunks(timeout), docs: hostDocs(timeout), refs: hostRefs(timeout), startDecodeWorker, inProcessDecode, fixture };
  return { result: { status: 'pass', detail: '' } };
}

async function run(q: URLSearchParams): Promise<Run> {
  const mode = q.get('mode') ?? '';
  try {
    if (mode === 'views') return await views(q);
    if (mode === 'late') return await late(q);
    if (mode === 'conformance') return await conformance(q);
    if (mode === 'services') return services(q);
    if (mode === 'route' || mode === 'timed') return { result: { status: 'fail', detail: 'mode not implemented until task 15' } };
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
