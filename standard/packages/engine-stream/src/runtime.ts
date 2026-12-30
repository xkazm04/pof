/**
 * The world runtime: draws a cooked world through an executor. Each `tick` is one step with no timer: take the shard
 * loads and requests that finished, set the wanted set from the camera's cell (`wanted.ts`), cancel what is no longer
 * wanted, pin what is drawn, send at most one resource batch within the upload budget (retirements, uploads, and
 * materials whose textures are held), apply one world batch toward `activeLevels` (an instance exists exactly while
 * its representation is active and every resource it needs is usable, D9), then start what may start under the memory
 * ceiling (`pipeline.ts`). The runtime's account of what is live is `trace()`, which the trial's coverage verifier checks.
 *
 * When things go wrong (Task 9b) the world on screen stays whole. A failed fetch or decode is released as 'failed',
 * counted and started again after `2 ** min(n, 5)` steps; a request no longer wanted when it finishes is released as
 * 'cancelled'. A resource batch the executor refuses (or that throws) applied nothing: its uploads stay staged, its
 * retirements pending, and the next batch waits the same pacing. A world batch the executor refuses (or that throws)
 * aborts its plan, so no handle leaks, and the plan is made again next step. While `executor.isLost()` a step makes no
 * executor call and starts nothing; `deviceLost()`, called once the executor has been destroyed and initialised again,
 * forgets what the old one held so the next steps load it again as a recovery.
 */
import type { Catalog, CatalogShard, World } from '@pof-std/contracts';
import { DEFAULT_EXECUTOR_CAPACITY, type Executor, type FrameRequest, type ResourceCommand, type TextureRole, type TextureTarget } from '@pof-std/engine-render3d';
import { activeLevels, catalogFormatRevision, shardCounts, type LevelPolicy, type Levels, type Readiness } from '@pof-std/engine-world';
import { createBinder, type MaterialSpec, type TerrainSpec } from './binder.ts';
import type { ChunkSource } from './chunks.ts';
import { copyLighting, resolveLighting, type LightingState, type ResolvedLighting } from './lighting.ts';
import type { DecodeService } from './decodeService.ts';
import type { ByteClass, LedgerCounters, MemoryLedger } from './memoryLedger.ts';
import { createRequestPipeline, type Retention, type WantSpec } from './pipeline.ts';
import { planFrame, type CameraPose } from './planner.ts';
import { planShadow, terrainPartHeights, type ShadowPlan, type ShadowResident } from './shadowPlanner.ts';
import { createResidency, type Generation } from './residency.ts';
import type { LightingRecord, ResourceRecord, RuntimeTrace } from './trace.ts';
import { computeWanted } from './wanted.ts';

export interface RuntimeOptions {
  world: World;
  catalog: Catalog;
  shards: { load(sx: number, sz: number): Promise<CatalogShard> };
  chunks: ChunkSource;
  decode: DecodeService;
  /** Initialised by the caller. */
  executor: Executor;
  target: TextureTarget;
  policy: LevelPolicy;
  ledger: MemoryLedger;
  /** Upload budget per tick in bytes (texture levels plus mesh vertices and indices); default 33_554_432. */
  uploadBytesPerTick?: number;
  /**
   * Requests in flight at once (fetching or decoding); default `DEFAULT_CONCURRENCY`. It bounds what waits, not what
   * works: with one decode worker behind `decode`, decodes still run one at a time.
   */
  concurrency?: number;
  /** Copies the executor keeps; default `{ gpu: true, meshCpu: false, textureCpu: false }`. The CPU reference keeps `{ gpu: false, meshCpu: true, textureCpu: true }`. */
  retention?: Retention;
  /** What a tick with nothing finished awaits; default `Promise.race(inFlight)`. */
  wait?: (inFlight: readonly Promise<unknown>[]) => Promise<unknown>;
  /** The executor's instance capacity; default `DEFAULT_EXECUTOR_CAPACITY`. */
  capacity?: number;
  /** Handles placement groups may not take, so a terrain swap always fits; a non-negative integer below the capacity; default 256 (a quarter of a capacity below 1024). */
  terrainReserve?: number;
}

export interface TickReport {
  tick: number;
  /**
   * Every wanted resource satisfied, the levels as wanted, nothing in flight, for the camera this step read and still
   * current. With no camera (after `releaseAll`) it is true once nothing is wanted, held, drawn or in flight, which is
   * what lets a `settle` overtaken by `releaseAll` resolve; `trace().settled` is false whenever there is no camera.
   */
  settled: boolean;
  /** Wanted resources not yet satisfied, plus requests and shard loads in flight or staged. */
  pending: number;
  batches: number;
  uploadedBytes: number;
  revision: number;
  /**
   * Milliseconds, each a sum over what this step harvested or did. `decode`: the latency of the successful decodes
   * harvested (call to answer, with a worker's round trip and queue; fetch time is not in it). `decodeWork`: the same
   * decodes' own work where they ran. `delivery`: assembling the resource batch. `upload`: the step's wall time inside
   * the executor: the awaited `applyResources` of its resource batch (the executor's uploads and object creation and
   * whatever it awaits before it answers: on WebGPU its error scopes, during which other tasks may run) plus its
   * `applyWorld` call; 0 for a step that sent neither batch.
   */
  ms: { decode: number; decodeWork: number; delivery: number; upload: number };
  /** What could not be bound or applied, each reported once: unbindable placements, refused batches, a resource that failed 3 times in a row, an estimate found too small, a device loss. */
  problems: string[];
}

export interface RuntimeStats {
  resident: { triangles: number; instances: number };
  /** Of the last `frame()`. */
  submitted: { triangles: number; instances: number; drawGroups: number };
  ledger: Record<ByteClass, number>;
  counters: LedgerCounters;
  /** Cells whose terrain is drawn coarser than wanted. */
  fallbackCells: number;
  /**
   * R4: what the ledger holds as gpu and cpuRetained against what the executor reports for the kept copies. The
   * executor side leaves out wrap variants (R29 follow-up): `textureVariantGpu` is taken from `textureGpu`, and from
   * `textureCpu` too when texture sources are kept, because an executor that keeps sources keeps a variant's copy of the
   * same bytes (`engine-exec-playcanvas`: textureCpu equals textureGpu). The ledger knows nothing of variants, so a
   * world with a texture under two wraps reconciles equal and `variantGpu` still shows what the variants cost.
   */
  reconcile: { ledger: number; executor: number; equal: boolean; /** `textureVariantGpu` as the executor reports it; omitted when it reports none. */ variantGpu?: number };
  /** Failures by kind: fetches and decodes that rejected, resource and world batches the executor refused or threw on, shard loads, estimates found too small. */
  failures: { fetch: number; decode: number; batch: number; world: number; shards: number; estimate: number };
  /** Requests released as 'cancelled'. */
  cancelled: number;
  /** Live handles in the binder's pool and live instances; equal between steps. */
  handles: { pool: number; live: number };
  /** Starts at 1; `deviceLost()` adds 1. */
  deviceGeneration: number;
}

export interface WantedEntry { kind: WantSpec['kind']; baseLevel: number; priority: number }

export interface WorldRuntime {
  /** Every number of the pose must be finite: a RangeError names the first that is not, and the camera stays as it was. */
  setCamera(c: CameraPose): void;
  /**
   * The light every later `frame()` is drawn in; undefined (the start) draws unlit, exactly as before the runtime could
   * light. Lit drawing needs a world of catalog revision 2 (ledger R5): on a revision 1 world it throws at once, naming
   * the world and its revision, and changes nothing. It also throws for a state `frameLighting` refuses.
   */
  setLighting(s: LightingState | undefined): void;
  /**
   * One step. Never throws for a failed request or a refused batch: each is counted and tried again on a later step.
   * It rejects for content it cannot draw honestly: a mesh whose bounding radius is not above 0 would be culled as a
   * point, so planning an instance of it throws, naming the resource.
   */
  tick(): Promise<TickReport>;
  /**
   * Ticks until settled; rejects naming what is still pending. Without `maxTicks` the limit (R20) is 2000 + 8 x
   * (wanted resources + held resources), taken again after every tick so it grows with the wanted set; an explicit
   * `maxTicks` is used as given. While the executor reports a loss it rejects at once (and as soon as a tick meets one)
   * with an Error containing `the executor reports a loss`: the caller must destroy, init and call `deviceLost()` first.
   */
  settle(maxTicks?: number): Promise<TickReport>;
  /** The locked frame with the last completed step's tick and camera, culled unless `cull` is false, with LODs chosen. */
  frame(viewport: { width: number; height: number }, o?: { cull?: boolean; debugRole?: TextureRole }): FrameRequest;
  /** The last completed step's account; with no camera `settled` is false and `instances` is empty. */
  trace(): RuntimeTrace;
  stats(): RuntimeStats;
  /** The wanted set by resource id, for tests and tools. */
  wanted(): ReadonlyMap<string, WantedEntry>;
  /** For verification only (tests, the trial harness): the current device generation and every live residency generation, oldest first. Read-only copies. */
  debug(): { deviceGeneration: number; generations: Generation[] };
  /**
   * Drops the camera, retires everything, and resolves when the runtime holds nothing; it rejects after the same limit
   * as `settle`, and as soon as a camera is set before that: the world is then wanted again. While the executor reports a loss it rejects at once with an Error containing `the executor reports a
   * loss` (nothing can be released through a lost executor): the caller must destroy, init and call `deviceLost()` first.
   */
  releaseAll(): Promise<void>;
  /**
   * Call after a loss, once the executor has been destroyed and initialised again, between steps. In one synchronous
   * step: the device generation goes up by one; every residency generation of the old device is dropped and its
   * reservation released as 'lost'; what the old executor held (resources, materials, instances, handles) is
   * forgotten; the world revision and resource sequence restart at 0. The camera is kept. Later steps load everything
   * wanted again; what was held at the loss reserves with `recovery: true`.
   */
  deviceLost(): void;
}

interface Held {
  id: number; key: string; kind: 'mesh' | 'texture'; sha256: string; baseLevel: number; radius: number; triangles: number[][];
  /** A terrain mesh's height range per part of its LOD 0 (`terrainPartHeights`): its rows' shadow caster bounds. */
  heights?: [number, number][];
}
interface ShardSlot { state: 'loading' | 'loaded'; shard?: CatalogShard; promise?: Promise<void>; startedAt: number }

const RANK = { root: 0, shard: 1, cells: 2 } as const;
const now = (): number => performance.now();
/** Requests in flight at once when `RuntimeOptions.concurrency` is not given. */
export const DEFAULT_CONCURRENCY = 8;

export function createWorldRuntime(o: RuntimeOptions): WorldRuntime {
  const g = o.world.grid;
  const n = shardCounts(g);
  const retention = o.retention ?? { gpu: true, meshCpu: false, textureCpu: false };
  const budget = o.uploadBytesPerTick ?? 33_554_432;
  const wait = o.wait ?? ((all: readonly Promise<unknown>[]) => Promise.race(all));
  const capacity = o.capacity ?? DEFAULT_EXECUTOR_CAPACITY;
  const binder = createBinder({ world: o.world, catalog: o.catalog, policy: o.policy, capacity, ...(o.terrainReserve === undefined ? {} : { terrainReserve: o.terrainReserve }) });
  /** Goes up by one at every `deviceLost()`; generations and jobs of an older one are dead. */
  let deviceGen = 1;
  const residency = createResidency({ deviceGeneration: () => deviceGen });
  const ledger = o.ledger;
  const requests = createRequestPipeline({
    residency, ledger, chunks: o.chunks, decode: o.decode, target: o.target, retention, concurrency: o.concurrency ?? DEFAULT_CONCURRENCY, device: () => deviceGen,
  });

  /** The camera as last set, and its cell; a step reads both once, at its start. */
  let camera: CameraPose | undefined;
  let cam = { x: 0, z: 0 };
  /** Counts setCamera calls, so a step can tell the camera changed while it ran. */
  let cameraGen = 0;
  const shardSlots = new Map<number, ShardSlot>();
  /** Consecutive failures per shard and the step before which it is not asked for again: the pipeline's rule for resources. */
  const shardStreaks = new Map<number, { n: number; notBefore: number }>();
  const shardDone: { index: number; shard?: CatalogShard; error?: string }[] = [];
  /** What the executor holds, by resource id, as the runtime believes it. */
  const held = new Map<string, Held>();
  const materials = new Map<string, { id: number; textures: number[] }>();
  let wanted = new Map<string, WantSpec>();
  let wantedMaterials = new Map<string, MaterialSpec>();
  let levels: Levels | undefined;
  let active: Levels | undefined;
  let missingShards: { x: number; z: number }[] = [];
  let seq = 0;
  let revision = 0;
  let tickNo = 0;
  let completedTick = 0;
  let frameNo = 0;
  let settled = false;
  let dirty = true;
  /** Ends the wait of a step that waits on work in flight; set only while one does. */
  let wake: (() => void) | undefined;
  /** Something changed from outside the steps: the next step has work, and one that is waiting has it now. */
  const stir = (): void => {
    dirty = true;
    wake?.();
  };
  let fallbackCells = 0;
  let desiredCount = 0;
  let waitingGroups = 0;
  /** The camera of the last completed step: what `trace()` and `frame()` describe. */
  let shownCam = { x: 0, z: 0 };
  let shownPose: CameraPose | undefined;
  let submitted = { triangles: 0, instances: 0, drawGroups: 0 };
  /** The lighting state with its defaults filled in; undefined draws unlit. */
  let lighting: ResolvedLighting | undefined;
  const failures = { shards: 0, batch: 0, world: 0 };
  /** Rule 2: consecutive refused resource batches, and the step before which no resource batch is sent. */
  let batchStreak = 0;
  let batchNotBefore = 0;
  /** The loss of the current device has been reported (rule 5: once per loss). */
  let lossReported = false;
  const problems: string[] = [];
  const seen = new Set<string>();
  const problem = (s: string): void => {
    if (seen.has(s)) return;
    seen.add(s);
    problems.push(s);
  };
  binder.rootProblems.forEach(problem);

  const shardIndex = (sx: number, sz: number): number => sz * n.x + sx;
  const loaded = (sx: number, sz: number): CatalogShard | undefined => shardSlots.get(shardIndex(sx, sz))?.shard;
  const cellOf = (x: number, z: number) => binder.shard(Math.floor(x / g.shardCells), Math.floor(z / g.shardCells))?.cells.get(z * g.cellsX + x);
  const loadingShards = (): Promise<void>[] => [...shardSlots.values()].flatMap((s) => (s.state === 'loading' && s.promise ? [s.promise] : []));

  /** Rule 16: each shard is loaded once and cached; a failed load is counted and tried again on a later tick. */
  function harvestShards(): void {
    for (const d of shardDone.splice(0).sort((a, b) => a.index - b.index)) {
      if (!d.shard || shardIndex(d.shard.x, d.shard.z) !== d.index) {
        failures.shards++;
        const streak = (shardStreaks.get(d.index)?.n ?? 0) + 1;
        shardStreaks.set(d.index, { n: streak, notBefore: Math.max((shardSlots.get(d.index)?.startedAt ?? tickNo) + 2 ** Math.min(streak, 5), tickNo + 1) });
        shardSlots.delete(d.index);
        // Named, once per distinct reason: a shard that never loads otherwise shows only as a count and a settle that never ends.
        const at = `shard (${d.index % n.x}, ${Math.floor(d.index / n.x)})`;
        problem(d.shard ? `${at} could not be loaded: the loader answered shard (${d.shard.x}, ${d.shard.z})` : `${at} could not be loaded: ${d.error ?? 'no reason given'}`);
        continue;
      }
      shardStreaks.delete(d.index);
      shardSlots.set(d.index, { state: 'loaded', shard: d.shard, startedAt: tickNo });
      binder.bindShard(d.shard).problems.forEach(problem);
    }
  }

  function refreshWanted(camera: CameraPose | undefined, cam: { x: number; z: number }): void {
    if (!camera) {
      wanted = new Map();
      wantedMaterials = new Map();
      levels = undefined;
      missingShards = [];
    } else {
      const w = computeWanted({ world: o.world, catalog: o.catalog, policy: o.policy, blockAligned: o.target !== 'rgba8', binder, loaded, cam });
      ({ resources: wanted, materials: wantedMaterials, levels, missingShards } = w);
      for (const m of missingShards) {
        const index = shardIndex(m.x, m.z);
        if (shardSlots.has(index) || (shardStreaks.get(index)?.notBefore ?? 0) > tickNo) continue;
        const slot: ShardSlot = { state: 'loading', startedAt: tickNo };
        slot.promise = Promise.resolve().then(() => o.shards.load(m.x, m.z)).then((shard) => { shardDone.push({ index, shard }); }, (e: unknown) => { shardDone.push({ index, error: e instanceof Error ? e.message : String(e) }); });
        shardSlots.set(index, slot);
      }
    }
    residency.want(new Map([...wanted].map(([id, s]) => [id, { baseLevel: s.baseLevel, priority: s.priority }])), revision);
  }

  const usable = (id: string): boolean => residency.usable(id);
  const atZero = (id: string): boolean => residency.generationsOf(id).some((x) => x.state === 'usable' && x.baseLevel === 0);
  const matReady = (m: MaterialSpec, tex: (id: string) => boolean): boolean => materials.has(m.key) && m.textures.every((t) => t === '' || tex(t));
  const terrainReady = (t: TerrainSpec | undefined): boolean => t === undefined || (usable(t.resource) && matReady(t.material, usable));
  const rootReady = (): boolean => binder.root !== undefined && terrainReady(binder.root);
  /** Every resource the root layer's placements need is usable (ledger R19: they are drawn whenever the root is). */
  const rootPlacementsReady = (): boolean => binder.rootPlacements.every((p) => usable(p.mesh.sha256) && p.materials.every((m) => matReady(m, usable)));
  /** Rule 11: readiness from the residency machine and the held materials. */
  const ready: Readiness = {
    shardCoarse: (sx, sz) => {
      const b = binder.shard(sx, sz);
      return b !== undefined && terrainReady(b.coarse);
    },
    cellCoarseTerrain: (x, z) => {
      const c = cellOf(x, z);
      return c !== undefined && terrainReady(c.coarse);
    },
    cellDetail: (x, z) => {
      const c = cellOf(x, z);
      return c !== undefined && terrainReady(c.detail);
    },
    cellPlacements: (x, z) => {
      const c = cellOf(x, z);
      if (!c) return 'none';
      const coarse = c.placements.every((pl) => pl.coarseLod === undefined || (usable(pl.mesh.sha256) && pl.materials.every((m) => matReady(m, usable))));
      if (!coarse) return 'none';
      const fine = c.placements.every((pl) => pl.fineLod === undefined || (usable(pl.mesh.sha256) && pl.materials.every((m) => matReady(m, atZero))));
      return fine ? 'detail' : 'coarse';
    },
  };

  /**
   * At most one resource batch: material releases, retirements, uploads within the budget, material creates. A batch
   * the executor refuses or throws on applied nothing (rule 2): nothing here changes, so its uploads stay staged and
   * its retirements pending, and the next batch waits `2 ** min(n, 5)` steps. `lost` when the refusal names a loss.
   */
  async function applyResourceStep(): Promise<{ applied: boolean; lost: boolean; bytes: number; delivery: number; upload: number }> {
    const t0 = now();
    if (tickNo < batchNotBefore) return { applied: false, lost: false, bytes: 0, delivery: 0, upload: 0 };
    const used = new Set(binder.live().map((l) => l.material.key));
    // Rule 8: read fresh in the tick that retires; only the generation the executor holds is released by command.
    const retire = residency.retirable().filter((gen) => held.get(gen.sha256)?.key === gen.key);
    const dropMaterials = [...materials.keys()].filter((k) => !used.has(k) && !wantedMaterials.has(k)).sort();
    const uploads = requests.pick(budget);
    const retiring = new Set(retire.map((r) => r.sha256));
    const arriving = new Set(uploads.map((u) => u.resource));
    const texReady = (t: string): boolean => t === '' || ((usable(t) || arriving.has(t)) && !retiring.has(t));
    const newMaterials = [...wantedMaterials.values()].filter((m) => !materials.has(m.key) && m.textures.every(texReady)).sort((a, b) => (a.key < b.key ? -1 : 1));
    const texIds = (m: MaterialSpec): number[] => m.textures.map((t) => (t === '' ? 0 : binder.idOf(t)));
    const commands: ResourceCommand[] = [];
    for (const k of dropMaterials) commands.push({ op: 'release', kind: 'material', id: materials.get(k)!.id });
    for (const r of retire) commands.push({ op: 'release', kind: held.get(r.sha256)!.kind, id: held.get(r.sha256)!.id });
    for (const u of uploads) commands.push({ ...u.out.command, id: binder.idOf(u.resource) } as ResourceCommand);
    for (const m of newMaterials) {
      commands.push({
        op: 'createMaterial', id: binder.materialId(m.key), baseColor: [255, 255, 255, 255], textures: texIds(m) as [number, number, number, number, number],
        uv: m.uv, wrap: m.wrap, vertexColor: m.vertexColor, normalSpace: m.normalSpace, kind: m.kind, coverage: m.coverage,
        ...(m.family === undefined ? {} : { family: m.family }), ...(m.alphaCutoff === undefined ? {} : { alphaCutoff: m.alphaCutoff }),
      });
    }
    const delivery = now() - t0;
    if (commands.length === 0) return { applied: false, lost: false, bytes: 0, delivery, upload: 0 };
    const t1 = now();
    // Rule 10: awaited, so the executor never sees a second batch while one is pending. A throw is a refusal.
    let r: Awaited<ReturnType<Executor['applyResources']>>;
    try {
      r = await o.executor.applyResources({ seq: seq + 1, commands });
    } catch (e) {
      r = { ok: false, reason: 'failed', detail: `it threw: ${e instanceof Error ? e.message : String(e)}` };
    }
    const upload = now() - t1;
    if (!r.ok) {
      // A loss is not the batch's fault: no pacing and no count; the step stops and rule 5 takes over.
      // Only when the executor says so: a refusal that merely mentions the word is an ordinary refusal.
      if (r.detail.includes('lost') && executorLost()) return { applied: false, lost: true, bytes: 0, delivery, upload };
      failures.batch++;
      batchStreak++;
      batchNotBefore = tickNo + 2 ** Math.min(batchStreak, 5);
      problem(`the executor refused resource batch ${seq + 1}: ${r.reason}: ${r.detail}`);
      return { applied: false, lost: false, bytes: 0, delivery, upload };
    }
    batchStreak = 0;
    seq = r.seq;
    for (const k of dropMaterials) materials.delete(k);
    for (const gen of retire) {
      held.delete(gen.sha256);
      requests.retire(gen.key, gen.generation);
    }
    requests.uploaded(uploads, tickNo);
    for (const u of uploads) {
      const c = u.out.command;
      held.set(u.resource, {
        id: binder.idOf(u.resource), key: u.key, kind: u.spec.kind === 'texture' ? 'texture' : 'mesh',
        sha256: u.spec.kind === 'terrain' ? u.spec.heightfield.sha256 : u.spec.descriptor.sha256, baseLevel: u.baseLevel, radius: u.out.radius, triangles: u.out.triangles,
        ...(c.op === 'createMesh' && c.layout === 'terrain' ? { heights: terrainPartHeights(c.vertices, c.lods[0]) } : {}),
      });
    }
    // A finer level replaced its texture under the same id in this batch: the old generation is gone from the executor.
    for (const gen of residency.retirable()) if (held.get(gen.sha256)?.key !== gen.key) requests.retire(gen.key, gen.generation);
    for (const m of newMaterials) materials.set(m.key, { id: binder.materialId(m.key), textures: texIds(m) });
    return { applied: true, lost: false, bytes: uploads.reduce((a, u) => a + u.out.uploadBytes, 0), delivery, upload };
  }

  /** One world batch toward the active levels. */
  function applyWorldStep(cam: { x: number; z: number }): { changed: boolean; failed: boolean; ms: number } {
    let desired: ReturnType<typeof binder.desired> = [];
    if (levels) {
      active = activeLevels(g, levels, ready, active);
      desired = binder.desired(active, rootReady(), cam, rootPlacementsReady());
      fallbackCells = 0;
      for (let z = 0; z < g.cellsZ; z++) {
        for (let x = 0; x < g.cellsX; x++) {
          const si = shardIndex(Math.floor(x / g.shardCells), Math.floor(z / g.shardCells));
          const rank = (l: Levels): number => RANK[l.shards[si]] + (l.shards[si] === 'cells' && l.detail[z * g.cellsX + x] ? 1 : 0);
          if (rank(active) < rank(levels)) fallbackCells++;
        }
      }
    } else active = undefined;
    desiredCount = desired.length;
    // An instance is planned only for a resource that is usable, so its radius is known and above 0. A missing or zero
    // radius would cull the instance as a point (it would vanish as soon as its origin left the view), so it throws.
    const plan = binder.plan(desired, revision + 1, (id) => {
      const radius = held.get(id)?.radius;
      if (radius === undefined || !(radius > 0)) throw new Error(`the bounding radius of ${id} is ${radius === undefined ? 'unknown (the resource is not held)' : String(radius)}: an instance of it cannot be culled`);
      return radius;
    });
    waitingGroups = plan.waiting;
    // Said every tick it happens, not once: a settle that can never fit must say why in its last report.
    if (plan.waiting > 0) problems.push(`${plan.waiting} instance groups are waiting for handles (capacity ${capacity}, ${binder.live().length} live)`);
    if (!plan.batch) {
      plan.commit();
      return { changed: false, failed: false, ms: 0 };
    }
    const t0 = now();
    // Rule 3: the plan ends here in every case. Only an accepted batch commits; a refusal or a throw aborts it, so the
    // pool gives back the created handles and the binder keeps its instances as the executor still has them.
    let committed = false;
    try {
      let r: ReturnType<Executor['applyWorld']>;
      try {
        r = o.executor.applyWorld(plan.batch);
      } catch (e) {
        failures.world++;
        problem(`the executor threw on world batch ${plan.batch.revision}: ${e instanceof Error ? e.message : String(e)}`);
        return { changed: false, failed: true, ms: now() - t0 };
      }
      if (!r.ok) {
        failures.world++;
        problem(`the executor refused world batch ${plan.batch.revision}: ${r.refusal.reason} at ${r.refusal.index}`);
        return { changed: false, failed: true, ms: now() - t0 };
      }
      revision = r.revision;
      plan.commit();
      committed = true;
      return { changed: true, failed: false, ms: now() - t0 };
    } finally {
      if (!committed) plan.abort();
    }
  }

  function levelsMatch(): boolean {
    if (!levels || !active) return false;
    for (let i = 0; i < levels.shards.length; i++) if (levels.shards[i] !== active.shards[i]) return false;
    for (let z = 0; z < g.cellsZ; z++) {
      for (let x = 0; x < g.cellsX; x++) {
        const c = z * g.cellsX + x;
        const refined = levels.shards[shardIndex(Math.floor(x / g.shardCells), Math.floor(z / g.shardCells))] === 'cells';
        if ((levels.detail[c] && refined) !== active.detail[c] || levels.placements[c] !== active.placements[c]) return false;
      }
    }
    return true;
  }

  const unsatisfied = (): string[] => [...wanted.keys()].filter((id) => !residency.satisfied(id)).sort();
  const pendingCount = (): number => unsatisfied().length + requests.running() + requests.finished() + requests.staged().length + missingShards.length;

  /** Every wanted resource satisfied, the levels as wanted, nothing in flight, nothing left to retire or release. */
  function isSettled(camera: CameraPose | undefined): boolean {
    // With no camera, settled means nothing is wanted, held, drawn or in flight (what releaseAll waits for).
    if (!camera) {
      return wanted.size === 0 && binder.live().length === 0 && held.size === 0 && materials.size === 0 && requests.running() === 0 && requests.finished() === 0
        && requests.staged().length === 0 && requests.reservations() === 0 && loadingShards().length === 0;
    }
    return missingShards.length === 0 && loadingShards().length === 0 && pendingCount() === 0 && rootReady() && rootPlacementsReady() && levelsMatch()
      && residency.retirable().length === 0 && residency.stale().length === 0
      && materials.size === wantedMaterials.size && [...wantedMaterials.keys()].every((k) => materials.has(k)) && binder.live().length === desiredCount;
  }

  function describePending(): string {
    const u = unsatisfied();
    const named = u.slice(0, 6).map((id) => `${id} ${residency.generationOf(id)?.state ?? 'none'}`).join(', ');
    const broken = requests.broken();
    return [
      `${u.length} wanted resources not satisfied${u.length > 0 ? ` (${named}${u.length > 6 ? ', ...' : ''})` : ''}`,
      ...(broken.length > 0 ? [`never started again because their estimate was too small: ${broken.join(', ')}`] : []),
      ...(lossReported ? ['the executor reports a loss'] : []),
      `${requests.running()} requests in flight`, `${requests.staged().length} staged`, `${missingShards.length} shards not loaded`,
      `${ledger.counters().refusedAtCeiling} refusals at the ceiling`, `${failures.batch} refused resource batches`, `${waitingGroups} instance groups waiting for handles`,
      levelsMatch() ? 'levels match' : 'levels differ from the wanted levels',
    ].join('; ');
  }

  /** Rule 5: the executor reports a loss (a destroyed executor counts as lost until it is initialised again). */
  function executorLost(): boolean {
    try {
      return o.executor.isLost();
    } catch {
      return true;
    }
  }

  function completeStep(r: { applied: boolean; bytes: number; delivery: number; upload: number } | undefined, w: { changed: boolean; ms: number } | undefined, decode = { ms: 0, workMs: 0 }): TickReport {
    const report: TickReport = {
      tick: tickNo, settled, pending: pendingCount(), batches: (w?.changed ? 1 : 0) + (r?.applied ? 1 : 0), uploadedBytes: r?.bytes ?? 0, revision,
      ms: { decode: decode.ms, decodeWork: decode.workMs, delivery: r?.delivery ?? 0, upload: (r?.upload ?? 0) + (w?.ms ?? 0) }, problems: problems.splice(0),
    };
    completedTick = report.tick;
    return report;
  }

  /** Rule C (R21): what settle and releaseAll reject with while the executor is lost, instead of ticking to their limit. */
  const lossError = (what: string): Error => new Error(`${what}: the executor reports a loss; destroy and initialise it, then call deviceLost(), before ${what} can finish`);

  /** A step that found the executor lost, or lost it on its batch: no executor call, nothing started, not settled. */
  function lostStep(r?: { applied: boolean; bytes: number; delivery: number; upload: number }, decode?: { ms: number; workMs: number }): TickReport {
    if (!lossReported) problems.push('the executor reports a loss');
    lossReported = true;
    settled = false;
    return completeStep(r, undefined, decode);
  }

  async function step(): Promise<TickReport> {
    tickNo++;
    if (executorLost()) return lostStep();
    // Rule 9: never spin. With nothing finished and nothing else to do, await work already started.
    const all = [...loadingShards(), ...requests.inFlight()];
    if (!dirty && requests.finished() === 0 && shardDone.length === 0 && requests.staged().length === 0 && all.length > 0) {
      // One slow request must not hold back a camera that has moved on: what changes the work also ends the wait.
      await Promise.race([wait(all), new Promise<void>((resolve) => { wake = resolve; })]);
      wake = undefined;
    }
    dirty = false;
    // The step works on the camera as it is now, for everything: wanted set, levels, group ranks, what trace and frame
    // describe after it. A setCamera while the step is suspended takes effect at the next step.
    const stepGen = cameraGen;
    const stepCamera = camera;
    const stepCam = { ...cam };
    harvestShards();
    refreshWanted(stepCamera, stepCam);
    requests.cancelStale();
    const h = requests.harvest(tickNo);
    problems.push(...h.problems);
    // Rule 14: what is drawn now may not retire. The resource batch comes first, so what it makes usable is drawn by
    // this tick's world batch; what that batch stops drawing retires on the next tick (rule 8: destroy, then release).
    const pins = new Set<string>();
    for (const l of binder.live()) {
      pins.add(l.resource);
      for (const t of l.material.textures) if (t !== '') pins.add(t);
    }
    residency.pin(pins);
    const epoch = deviceGen;
    const r = await applyResourceStep();
    // deviceLost() ran while this step waited on the old executor: everything below belongs to the old device.
    if (deviceGen !== epoch) {
      settled = false;
      return completeStep(undefined, undefined, h);
    }
    if (r.lost) return lostStep(r, h);
    const w = applyWorldStep(stepCam);
    requests.start(wanted, (id) => held.get(id)?.key, tickNo);
    // What the world batch stopped drawing may retire next tick, and a refused plan is made again, without waiting.
    if (w.changed || w.failed) dirty = true;
    // A step that saw the camera change is not settled: its levels are the old camera's.
    settled = cameraGen === stepGen && !w.failed && isSettled(stepCamera);
    shownCam = stepCam;
    shownPose = stepCamera;
    return completeStep(r, w, h);
  }

  /**
   * One promise chain runs every step, so steps never interleave (two suspended at `applyResources` would make the
   * executor answer busy, and a later step could cancel what an earlier one is uploading). A rejected step does not
   * poison the chain: the next call runs. `tick`, `settle` and `releaseAll` each queue one step at a time, so their
   * steps interleave step by step, never inside a step. A `settle` overtaken by `releaseAll` keeps ticking with no
   * camera and resolves settled as soon as a step finds nothing wanted, held, drawn or in flight.
   *
   * A step reads the camera once, at its start, and uses it for everything. Between steps, `trace`, `frame` and
   * `stats` describe the last completed step and its camera: `frame` builds its view, projection, culling and LODs
   * from that camera over that step's instances, so `verifyCoverage` of `trace()` with `frame()` is judged against
   * the camera both were made for. While a step is suspended at `await applyResources` they still describe the last
   * completed step (instances, held resources and materials change only after the await, together), except that
   * `stats().reconcile.executor` may already count the batch being applied. A `setCamera` made meanwhile takes effect
   * at the next step, and the suspended step reports `settled: false`.
   */
  let chain: Promise<unknown> = Promise.resolve();
  function tick(): Promise<TickReport> {
    const run = chain.then(step);
    chain = run.catch(() => undefined);
    return run;
  }
  /** R20: room for about one tick per resource to load and per resource to retire, on top of the brief's 2000. */
  const tickLimit = (): number => 2000 + 8 * (wanted.size + held.size);

  /** The live rows as the shadow planner sees them; a terrain row's heights are its held mesh's. */
  const residents = (): ShadowResident[] => binder.live().map((l) => {
    const c = l.caster;
    const h = c.heightPart === undefined ? undefined : held.get(l.resource)?.heights?.[c.heightPart];
    return {
      handle: l.handle, order: l.order, terrain: l.record.kind === 'terrain', min: h ? [c.min[0], h[0], c.min[2]] : c.min, max: h ? [c.max[0], h[1], c.max[2]] : c.max,
      casts: c.casts, lod: c.lod, part: c.part,
    };
  });
  /** The shadow plan of the last completed step for a camera, or undefined when frames are unlit or shadows are off. */
  const shadowPlan = (pose: CameraPose): ShadowPlan | undefined =>
    lighting && lighting.shadows ? planShadow(pose, lighting.block.sunDirection, residents(), lighting.shadow) : undefined;

  const trianglesOf = (resource: string, lod: number, part: number): number => {
    const t = held.get(resource)?.triangles;
    if (!t || t.length === 0) return 0;
    return t[Math.min(lod, t.length - 1)][part] ?? 0;
  };

  return {
    setCamera(c) {
      // A camera that is nowhere is near no cell, so it would retire the world around the player without a word.
      for (const [k, v] of Object.entries(c)) if (!Number.isFinite(v)) throw new RangeError(`setCamera: ${k} ${v} must be a finite number`);
      camera = { ...c };
      const clamp = (v: number, count: number): number => Math.min(count - 1, Math.max(0, v));
      cam = { x: clamp(Math.floor((c.x - g.originX) / g.cellSize), g.cellsX), z: clamp(Math.floor((c.z - g.originZ) / g.cellSize), g.cellsZ) };
      cameraGen++;
      stir();
    },
    setLighting(s) {
      if (s === undefined) {
        lighting = undefined;
        return;
      }
      const revision = catalogFormatRevision(o.catalog);
      if (revision < 2) {
        throw new Error(`lit drawing needs a world of catalog revision 2: world '${o.world.id}' is catalog revision ${revision} (${o.catalog.format}); re-cook it as revision 2 to draw it lit`);
      }
      lighting = resolveLighting(s);
    },
    tick,
    async settle(maxTicks) {
      if (executorLost()) throw lossError('settle');
      // R20: without an explicit limit it grows as the wanted set does (a cold start knows it only once shards load).
      let limit = maxTicks ?? tickLimit();
      for (let i = 0; i < limit; i++) {
        const r = await tick();
        if (r.settled) return r;
        if (lossReported) throw lossError('settle');
        if (maxTicks === undefined) limit = Math.max(limit, tickLimit());
      }
      throw new Error(`settle: not settled after ${limit} ticks; pending: ${describePending()}`);
    },
    frame(viewport, fo = {}) {
      const pose = shownPose ?? { x: g.originX, y: 100, z: g.originZ, yaw: 0, pitch: -Math.PI / 2, fovY: 1, near: 0.5, far: 4000 };
      const live = binder.live();
      const f = planFrame(live, pose, viewport, { frame: frameNo++, tick: completedTick, ...fo });
      const byHandle = new Map(live.map((l) => [l.handle, l]));
      const groups = new Set<string>();
      let triangles = 0;
      f.draw!.handles.forEach((hd, i) => {
        const l = byHandle.get(hd)!;
        const lod = f.draw!.lods[i];
        triangles += trianglesOf(l.resource, lod, l.record.part);
        groups.add(`${l.record.mesh}|${lod}|${l.record.part}|${l.record.material}`);
      });
      submitted = { triangles, instances: f.draw!.handles.length, drawGroups: groups.size };
      if (lighting) {
        f.lighting = copyLighting(lighting.block);
        const plan = shadowPlan(pose);
        if (plan) f.shadow = plan.shadow;
      }
      return f;
    },
    trace() {
      const resources: ResourceRecord[] = [];
      for (const h of held.values()) resources.push(h.kind === 'texture' ? { id: h.id, kind: 'texture', sha256: h.sha256, baseLevel: h.baseLevel } : { id: h.id, kind: 'mesh', sha256: h.sha256 });
      for (const m of materials.values()) resources.push({ id: m.id, kind: 'material', textures: [...m.textures] });
      resources.sort((a, b) => a.id - b.id);
      // Rule 7: with no camera nothing is drawn and nothing is settled, whatever is still being released.
      const shown = shownPose !== undefined;
      const t: RuntimeTrace = {
        revision, cameraCell: { ...shownCam }, settled: shown && settled,
        instances: shown ? binder.live().map((l) => ({ handle: l.handle, ...l.record }) as RuntimeTrace['instances'][number]) : [], resources,
      };
      if (lighting) {
        // The same plan `frame()` sends for this step: the planner is pure over the step's camera and live rows.
        const record: LightingRecord = { look: lighting.block.look, lookHash: lighting.block.lookHash };
        const plan = shownPose ? shadowPlan(shownPose) : undefined;
        if (plan) {
          const d = plan.shadow.draw;
          record.shadow = {
            near: plan.near, far: plan.far, centre: plan.centre, ground: plan.ground,
            casters: Array.from(d.handles, (handle, k) => ({ handle, lod: d.lods[k], part: d.parts[k] })),
          };
        }
        t.lighting = record;
      }
      return t;
    },
    stats() {
      const live = binder.live();
      const lh = ledger.held();
      const rb = o.executor.stats().resourceBytes;
      const variantGpu = rb.textureVariantGpu ?? 0;
      const variant = rb.textureVariantGpu === undefined ? {} : { variantGpu: rb.textureVariantGpu };
      const executor = (retention.gpu ? (rb.meshGpu ?? 0) + (rb.textureGpu ?? 0) - variantGpu : 0) + (retention.meshCpu ? rb.meshCpu ?? 0 : 0)
        + (retention.textureCpu ? (rb.textureCpu ?? 0) - variantGpu : 0);
      const fromLedger = lh.gpu + lh.cpuRetained;
      const c = requests.counts();
      return {
        resident: { instances: live.length, triangles: live.reduce((a, l) => a + trianglesOf(l.resource, l.lod, l.record.part), 0) },
        submitted: { ...submitted }, ledger: lh, counters: ledger.counters(), fallbackCells,
        reconcile: { ledger: fromLedger, executor, equal: fromLedger === executor, ...variant },
        failures: { fetch: c.fetch, decode: c.decode, batch: failures.batch, world: failures.world, shards: failures.shards, estimate: c.estimate },
        cancelled: c.cancelled, handles: { pool: binder.handlesLive(), live: live.length }, deviceGeneration: deviceGen,
      };
    },
    wanted: () => new Map([...wanted].map(([id, s]) => [id, { kind: s.kind, baseLevel: s.baseLevel, priority: s.priority }])),
    debug: () => ({ deviceGeneration: deviceGen, generations: residency.all() }),
    async releaseAll() {
      if (executorLost()) throw lossError('releaseAll');
      camera = undefined;
      stir();
      let limit = tickLimit();
      for (let i = 0; i < limit; i++) {
        await tick();
        if (lossReported) throw lossError('releaseAll');
        limit = Math.max(limit, tickLimit());
        if (requests.reservations() === 0 && requests.running() === 0 && held.size === 0 && materials.size === 0 && binder.live().length === 0 && loadingShards().length === 0) return;
        // What the new camera wants is loaded, not released: ticking on would only run to the limit and blame a leak.
        if (camera) throw new Error('releaseAll: a camera was set before everything was released, so the world is wanted again');
      }
      throw new Error(`releaseAll: still holding after ${limit} ticks: ${requests.reservations()} reservations, ${held.size} resources, ${binder.live().length} instances`);
    },
    deviceLost() {
      // What the old executor held, by resource id and level: reloading it at that level or coarser is a recovery.
      const was = new Map([...held].map(([id, h]) => [id, h.baseLevel]));
      deviceGen++;
      requests.deviceLost(residency.deviceLost(), was);
      held.clear();
      materials.clear();
      binder.reset();
      revision = 0;
      seq = 0;
      active = undefined;
      desiredCount = 0;
      batchStreak = 0;
      batchNotBefore = 0;
      lossReported = false;
      seen.clear(); // a new executor: its refusals are new problems, even with the same batch numbers
      settled = false;
      stir();
    },
  };
}
