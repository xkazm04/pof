/**
 * What every mode of the world frame (`world.ts`) opens: the executor from the registry, the decode worker, the
 * world's documents through the host, the stream runtime, and the coverage verifier's own shard loader. Split out of
 * `world.ts` so the mode files (`worldRoute.ts`, `worldTimed.ts`) share it; no top-level side effect, so their result
 * types can be imported anywhere.
 */
import { parseCatalog, parseCatalogShard, parseWorld, type Catalog, type CatalogShard, type World } from '@pof-std/contracts';
import type { Executor, ExecutorId, ExecutorInfo, GraphicsApi, PresentationProfile, TextureTarget } from '@pof-std/engine-render3d';
import { PRESENTATION_PROFILES } from '@pof-std/engine-render3d';
import {
  DEFAULT_CONCURRENCY, TARGET_ORDER, createMemoryLedger, createWorldRuntime, type CameraPose, type ChunkSource, type DecodeService, type MemoryLedger, type Retention,
  type RuntimeOptions, type WorldRuntime,
} from '@pof-std/engine-stream';
import { LEVELS_V1, catalogShardMismatch, shardCounts, type LevelPolicy } from '@pof-std/engine-world';
import { verifyCoverage, type CoverageProblem } from '../src/coverage.ts';
import { CAMERA, REFERENCE_SIZE } from '../src/views.ts';
import type { CellStatus } from '../src/report.ts';
import { EXECUTORS, NotBuiltError } from './registry.ts';
import { DEFAULT_TIMEOUT_MS, hostChunks, hostDocs, inProcessDecode, postProgress, startDecodeWorker, withDecodeClock, type DocClient } from './worldClient.ts';

/**
 * How the runtime's requests run in every world mode: `concurrency` requests in flight at once (fetching or decoding,
 * the runtime's default, passed explicitly so the record is what ran) and the decode workers behind them. With one
 * worker, decodes run one at a time whatever the concurrency: the rest wait in its queue.
 */
export interface PipelineRecord { concurrency: number; decodeWorkers: number }
export const PIPELINE_CONCURRENCY = DEFAULT_CONCURRENCY;

/** The capture size of every world mode: the reference size, so a capture compares with a reference. */
export const WORLD_VIEW = REFERENCE_SIZE;
export const LEDGER_CEILING_BYTES = 838_860_800;
export const LEDGER_HEADROOM_BYTES = 67_108_864;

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
  /** The request concurrency the runtime was given and the decode workers behind it (0 with `decode=inprocess`: the frame's own thread decodes). */
  pipeline: PipelineRecord;
  /** The host's document service. */
  docs: DocClient;
  /** The canvas the executor was initialised on (in the page, so `render` shows on it). */
  canvas: HTMLCanvasElement;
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
  /** The size of the canvas the executor is initialised on; default `WORLD_VIEW`. */
  size?: { width: number; height: number };
}

/** A failure of `openWorld` that is not `fail`: the executor is not built, or the browser lacks the API. */
export class WorldOpenError extends Error {
  override name = 'WorldOpenError';
  status: CellStatus;
  constructor(status: CellStatus, detail: string) {
    super(detail);
    this.status = status;
  }
}

const EXECUTOR_IDS: readonly string[] = ['playcanvas', 'poof', 'wgpu', 'cpu'];
const APIS: readonly string[] = ['webgl2', 'webgpu', 'cpu'];
export const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function parsed<T>(what: string, r: { ok: true; value: T } | { ok: false; issues: unknown }): T {
  if (!r.ok) throw new Error(`${what} does not parse: ${JSON.stringify(r.issues).slice(0, 300)}`);
  return r.value;
}

/** The shard, when it is of the catalog's format revision; throws naming both files otherwise. */
function sameRevision(catalog: Catalog, catalogPath: string, shardPath: string, shard: CatalogShard): CatalogShard {
  const mixed = catalogShardMismatch(catalog, catalogPath, shard, shardPath);
  if (mixed !== undefined) throw new Error(mixed);
  return shard;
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

/** LEVELS_V1, or with the query's `radii=d,c,k` the same policy under those three radii and an id that names them. */
export function policyFor(q: URLSearchParams): LevelPolicy {
  const raw = q.get('radii');
  if (raw === null) return LEVELS_V1;
  const r = raw.split(',').map(Number);
  if (r.length !== 3 || !r.every((n) => Number.isInteger(n) && n >= 0)) throw new Error(`radii: '${raw}' is not three non-negative integers`);
  return { ...LEVELS_V1, id: `levels-v1-radii-${r.join('-')}`, detailRadiusCells: r[0], cellRadiusShards: r[1], coarseRadiusShards: r[2] };
}

export function timeoutOf(q: URLSearchParams): number {
  const n = Number(q.get('chunkTimeoutMs'));
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
}

/** A positive integer query parameter, or `fallback` when absent; anything else throws naming it. */
export function intParam(q: URLSearchParams, key: string, fallback: number): number {
  const raw = q.get(key);
  if (raw === null) return fallback;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 1) throw new Error(`query: ${key} must be a positive integer, got '${raw}'`);
  return n;
}

export function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // A block, so the canvas adds no line box below itself and a frame sized to it shows no scrollbar.
  canvas.style.display = 'block';
  document.body.appendChild(canvas);
  return canvas;
}

export function factoryOf(q: URLSearchParams): { id: ExecutorId; api: GraphicsApi; make: () => Promise<Executor> } {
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

/**
 * The page's presentation profile: `presentation=desktop-hq` in its query, or `executorConfig=msaa4` (the Task 10b name of
 * the same thing); `locked` otherwise. Every capture, comparison and conformance run is `locked`.
 */
export function presentationOf(q: URLSearchParams): PresentationProfile {
  return q.get('presentation') === 'desktop-hq' || q.get('executorConfig') === 'msaa4' ? 'desktop-hq' : 'locked';
}

/**
 * Creates and inits an executor on a canvas of `width` x `height`, with the page's presentation profile. The init answer's
 * `info` (with `presentSamples`) goes out with every result the page answers: the record of how the run presented.
 */
export async function initExecutor(
  make: () => Promise<Executor>, api: GraphicsApi, width: number, height: number,
): Promise<{ executor: Executor; info: ExecutorInfo; canvas: HTMLCanvasElement }> {
  const executor = await make();
  const canvas = canvasOf(width, height);
  const { presentSamples } = PRESENTATION_PROFILES[presentationOf(new URLSearchParams(location.search))];
  const init = await executor.init({ canvas, api, width, height, ...(presentSamples === 1 ? {} : { presentSamples }) });
  if (!init.ok) {
    executor.destroy();
    if (init.reason === 'api-unavailable') throw new WorldOpenError('unsupported', init.detail.trim() === '' ? 'init: api-unavailable' : init.detail);
    throw new Error(`init: init-failed: ${init.detail}`);
  }
  return { executor, info: init.info, canvas };
}

/**
 * The decode worker, or in-process with `decode=inprocess`. A worker that does not start is a `fail` (ruling 5 of
 * Task 15): `unsupported` is only for an API the browser lacks, so a required cell can never vanish as unsupported.
 * The worker's service carries the chunk clients' wall clock (`withDecodeClock`, the query's `chunkTimeoutMs`): a decode
 * that never answers fails its request instead of hanging the tick that awaits it.
 */
export async function openDecode(q: URLSearchParams): Promise<{ service: DecodeService; kind: 'worker' | 'inprocess'; close(): void }> {
  if (q.get('decode') === 'inprocess') {
    postProgress('open: the codec, in process');
    const service = await inProcessDecode();
    return { service, kind: 'inprocess', close: () => service.close() };
  }
  postProgress('open: the decode worker');
  const w = await startDecodeWorker();
  if (typeof w === 'string') throw new Error(`decode worker: ${w}`);
  return { service: withDecodeClock(w.service, timeoutOf(q)), kind: 'worker', close: () => w.close() };
}

/**
 * Opens the world the host serves: the executor from the registry inited on a canvas of the capture size (or
 * `hooks.size`), the texture target, `world.json` and the catalog through the host (parsed with the contract parsers),
 * and the runtime with the level policy, a ledger of 800 MiB with 64 MiB headroom, and the executor's retention.
 * `close()` releases everything, destroys the executor and terminates the decode worker. Throws `WorldOpenError` for
 * `not-built` and `unsupported`.
 */
export async function openWorld(q: URLSearchParams, hooks: OpenHooks = {}): Promise<OpenedWorld> {
  const { api, make } = factoryOf(q);
  const timeout = timeoutOf(q);
  const docs = hostDocs(timeout);
  const host = hostChunks(timeout);
  const decode = await openDecode(q);
  const size = hooks.size ?? WORLD_VIEW;
  let executor: Executor | undefined;
  try {
    postProgress('open: executor init', `${q.get('executor') ?? ''} on ${api}, ${size.width}x${size.height}`);
    const made = await initExecutor(make, api, size.width, size.height);
    executor = hooks.executor ? hooks.executor(made.executor) : made.executor;
    const info = made.info;
    const target = chooseTarget(q, info);
    postProgress('open: world.json');
    const world = parsed('world.json', parseWorld(JSON.parse(await docs.get('world.json'))));
    postProgress('open: the catalog', world.catalog.path);
    const catalog = parsed(world.catalog.path, parseCatalog(JSON.parse(await docs.get(world.catalog.path, world.catalog.sha256))));
    const loaded = new Map<string, Promise<CatalogShard>>();
    const shard = (sx: number, sz: number): Promise<CatalogShard> => {
      const key = `${sx},${sz}`;
      let p = loaded.get(key);
      if (p === undefined) {
        const entry = catalog.shards.find((s) => s.x === sx && s.z === sz);
        p = entry === undefined
          ? Promise.reject(new Error(`missing: the catalog names no shard (${sx}, ${sz})`))
          : docs.get(entry.path, entry.sha256).then((text) => sameRevision(catalog, world.catalog.path, entry.path, parsed(entry.path, parseCatalogShard(JSON.parse(text)))));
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
      concurrency: PIPELINE_CONCURRENCY, ...(hooks.wait === undefined ? {} : { wait: hooks.wait }),
    });
    postProgress('open: ready', `target ${target}, policy ${policy.id}`);
    // The coverage verifier's own shard loader: separate requests, a separate cache, failures not kept.
    const verifierCache = new Map<string, Promise<CatalogShard>>();
    const verifierShard = (entry: Catalog['shards'][number]): Promise<CatalogShard> => {
      const key = `${entry.x},${entry.z}`;
      let p = verifierCache.get(key);
      if (p === undefined) {
        p = docs.get(entry.path, entry.sha256)
          .then((text) => sameRevision(catalog, world.catalog.path, entry.path, parsed(entry.path, parseCatalogShard(JSON.parse(text)))))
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
      runtime, executor: ex, info, target, chunks, ledger, world, catalog, policy, decode: decode.kind, docs, canvas: made.canvas, shard, coverageShards,
      pipeline: { concurrency: PIPELINE_CONCURRENCY, decodeWorkers: decode.kind === 'worker' ? 1 : 0 },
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
export const LENS = { fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far };

/** The cell of a pose, clamped to the grid (a pose outside it uses the nearest cell). */
export function poseCell(world: World, pose: { x: number; z: number }): { x: number; z: number } {
  const g = world.grid;
  const clamp = (v: number, n: number): number => Math.min(n - 1, Math.max(0, v));
  return { x: clamp(Math.floor((pose.x - g.originX) / g.cellSize), g.cellsX), z: clamp(Math.floor((pose.z - g.originZ) / g.cellSize), g.cellsZ) };
}

/** Throws unless the runtime's last completed step was for `pose`'s cell (ruling 3: checked before any verify). */
export function assertCameraCell(w: OpenedWorld, pose: CameraPose, what: string): void {
  const want = poseCell(w.world, pose);
  const got = w.runtime.trace().cameraCell;
  if (got.x !== want.x || got.z !== want.z) throw new Error(`${what}: the runtime reports camera cell (${got.x}, ${got.z}), the pose's cell is (${want.x}, ${want.z})`);
}

const radiiOf = (p: LevelPolicy) => ({ detailCells: p.detailRadiusCells, cellShards: p.cellRadiusShards, coarseShards: p.coarseRadiusShards });
export interface PolicyRecord { id: string; detailRadiusCells: number; cellRadiusShards: number; coarseRadiusShards: number }
export const policyRecord = (p: LevelPolicy): PolicyRecord =>
  ({ id: p.id, detailRadiusCells: p.detailRadiusCells, cellRadiusShards: p.cellRadiusShards, coarseRadiusShards: p.coarseRadiusShards });

/** Coverage of a frame and the capture's own account of it, over the shards `coverageShards` loads for the trace's camera cell. */
export async function coverageOf(w: OpenedWorld, frame: ReturnType<WorldRuntime['frame']>, culled: boolean): Promise<CoverageProblem[]> {
  const s = w.executor.stats();
  const trace = w.runtime.trace();
  const shards = await w.coverageShards(trace.cameraCell);
  return verifyCoverage({
    world: w.world, catalog: w.catalog, shards, radii: radiiOf(w.policy), trace, frame, culled,
    stats: { instances: s.instances, skippedInstances: s.skippedInstances, ignoredHandles: s.ignoredHandles },
  });
}
