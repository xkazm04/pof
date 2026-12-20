/**
 * Task 9b: the runtime when things go wrong, on the recording executor. The late-arrival script (`lateArrivalSteps`)
 * runs once on `syntheticWorld({ cells: 16, shardCells: 4 })` with radii (1, 1, 2), behind a failing executor wrapper and
 * a scripted chunk source; the lifecycle invariants are checked after every tick and the named tests read what that run
 * observed. Then one test per failure path: retry pacing, a decode failure, an estimate made too small, a world batch
 * that throws or is refused, and a device loss in the middle of step 2.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { ResourceBatch, ResourceCommand, WorldChangeBatch } from '@pof-std/engine-render3d';
import type { TextureResource } from '@pof-std/contracts';
import { LEVELS_V1, type LevelPolicy } from '@pof-std/engine-world';
import {
  cellPose, createDecodeService, createMemoryLedger, createWorldRuntime, estimate, failingExecutor, fakeCodec, lateArrivalSteps, lifecycleProblems, recordingExecutor, runLateArrival,
  scriptedChunks, shardLoader, stepsThatHeldNothing, syntheticWorld,
  type ChunkSource, type DecodeService, type FailingExecutor, type FailingPlan, type LateStep, type LateStepResult, type MemoryLedger, type RecordingExecutor, type RuntimeTrace,
  type ScriptedChunks, type SyntheticWorld, type TickReport, type WorldRuntime,
} from '../src/index.ts';
import { idOfKey, instantChunks } from './runtimeWorld.ts';

const POLICY: LevelPolicy = { ...LEVELS_V1, id: 'late-1-1-2', detailRadiusCells: 1, cellRadiusShards: 1, coarseRadiusShards: 2 };
const CPU_RETENTION = { gpu: false, meshCpu: true, textureCpu: true };
/** Just below the unconstrained peak of the run (2.58 MB), so the ceiling refuses at least once and the invariant is not vacuous. */
const CEILING = 2_400_000;
const START = { x: 1, z: 1 };
const LOSS = 'the executor reports a loss';

let worldP: Promise<SyntheticWorld> | undefined;
const world16 = (): Promise<SyntheticWorld> => (worldP ??= syntheticWorld({ cells: 16, shardCells: 4 }));

interface Late { sw: SyntheticWorld; runtime: WorldRuntime; recording: RecordingExecutor; executor: FailingExecutor; scripted: ScriptedChunks; ledger: MemoryLedger }

/** A runtime over the recording executor behind a failing wrapper. Scripted (the default): chunks answer only on `scripted.step()`, which is the runtime's wait. */
async function late(sw: SyntheticWorld, o: { plan?: FailingPlan; decode?: DecodeService; chunks?: ChunkSource; scripted?: boolean; concurrency?: number; ceiling?: number } = {}): Promise<Late> {
  const recording = recordingExecutor();
  const executor = failingExecutor(recording, o.plan ?? {});
  const init = await executor.init({ api: 'cpu', width: 16, height: 16 });
  if (!init.ok) throw new Error(init.detail);
  const scripted = scriptedChunks(o.chunks ?? instantChunks(sw.blobs), []);
  const ledger = createMemoryLedger({ ceilingBytes: o.ceiling ?? CEILING, headroomBytes: 0 });
  const runtime = createWorldRuntime({
    world: sw.world, catalog: sw.catalog, shards: shardLoader(sw.shards), chunks: o.scripted === false ? o.chunks ?? instantChunks(sw.blobs) : scripted.source,
    decode: o.decode ?? createDecodeService(fakeCodec()), executor, target: 'bc7', policy: POLICY, ledger, retention: CPU_RETENTION,
    ...(o.scripted === false ? {} : { wait: () => scripted.step() }), ...(o.concurrency === undefined ? {} : { concurrency: o.concurrency }),
  });
  return { sw, runtime, recording, executor, scripted, ledger };
}

/** Ruling 11's ledger and residency invariants, through the kit's one shared function. */
const lifecycle = (l: Late): string[] => lifecycleProblems(l.runtime, l.ledger, CEILING);

const cheb = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));

/** How a shard's terrain is drawn in a trace: one level, 'mixed', or 'none'. */
function shardLevel(t: RuntimeTrace, shardCells: number, sx: number, sz: number): string {
  const found = new Set<string>();
  for (const i of t.instances) {
    if (i.kind !== 'terrain') continue;
    const shardLevelInstance = i.level === 'root' || i.level === 'shard';
    const ix = shardLevelInstance ? i.x : Math.floor(i.x / shardCells);
    const iz = shardLevelInstance ? i.z : Math.floor(i.z / shardCells);
    if (ix === sx && iz === sz) found.add(shardLevelInstance ? i.level : 'cells');
  }
  return found.size === 0 ? 'none' : found.size > 1 ? 'mixed' : [...found][0];
}

const commandKey = (c: ResourceCommand): string => `${c.op}|${'kind' in c ? c.kind : ''}|${c.id}`;

interface Observed {
  steps: LateStep[];
  results: LateStepResult[];
  ticks: Record<string, number>;
  lifecycle: string[];
  ends: { step: string; settled: boolean; traceSettled: boolean; equal: boolean; cell: { x: number; z: number } }[];
  parent: { shard: string; pendingTicks: number; violations: string[]; final: string }[];
  cancel: { cancelled: number; wasted: number; stray: string[] };
  refused: { count: number; heldEqual: boolean; traceEqual: boolean; stagedAfter: number; creates: number; resent: boolean; gap: number };
  end: { live: number; held: number[]; wasted: number; batch: number; pool: number; refusedAtCeiling: number; traceSettled: boolean; instances: number };
}

/** Runs the six steps once, recording what the named tests check. */
async function observe(): Promise<Observed> {
  const sw = await world16();
  const l = await late(sw);
  const steps = lateArrivalSteps({ world: sw.world, catalog: sw.catalog, shards: sw.shards, policy: POLICY, start: START });
  const g = sw.world.grid;
  const obs: Observed = {
    steps, results: [], ticks: {}, lifecycle: [], ends: [], parent: [],
    cancel: { cancelled: 0, wasted: 0, stray: [] },
    refused: { count: 0, heldEqual: false, traceEqual: false, stagedAfter: 0, creates: 0, resent: false, gap: -1 },
    end: { live: -1, held: [], wasted: 0, batch: 0, pool: -1, refusedAtCeiling: 0, traceSettled: true, instances: -1 },
  };
  // Step 3: the shards refined by the border crossing, each with its cells' coarse terrain blobs.
  const [from, to] = [steps[1].camera, steps[2].camera];
  const shardOf = (c: { x: number; z: number }) => ({ x: Math.floor(c.x / g.shardCells), z: Math.floor(c.z / g.shardCells) });
  const refined = sw.shards.filter((s) => cheb(s, shardOf(to)) <= POLICY.cellRadiusShards && cheb(s, shardOf(from)) > POLICY.cellRadiusShards).map((s) => ({
    x: s.x, z: s.z, shas: new Set(s.cells.map((c) => s.resources[c.coarse.terrain!.heightfield].sha256)), pendingTicks: 0, violations: [] as string[],
  }));
  // State as it was at the end of the previous tick, so a step's first tick can be compared with it.
  let current = '';
  let logBefore = 0;
  let before = { cancelled: 0, wasted: 0 };
  let prevHeld = l.recording.held();
  let prevTrace = JSON.stringify(l.runtime.trace().resources);
  let prevCalls = 0;
  let refusedAt = -1;
  let refusedBatch: ResourceBatch | undefined;
  const remember = (): void => {
    logBefore = l.scripted.log().length;
    before = { cancelled: l.runtime.stats().cancelled, wasted: l.ledger.counters().wastedBytes };
  };
  obs.results = await runLateArrival(steps, {
    world: sw.world, runtime: l.runtime, scripted: l.scripted, executor: l.executor,
    onTick(step: string, r: TickReport) {
      if (step !== current) current = step;
      obs.ticks[step] = (obs.ticks[step] ?? 0) + 1;
      obs.lifecycle.push(...lifecycle(l).map((p) => `${step}, tick ${r.tick}: ${p}`));
      if (step === 'shard-border') {
        const released = new Set(l.scripted.log().slice(logBefore).filter((e) => typeof e.releasedAtStep === 'number').map((e) => e.sha256));
        for (const s of refined) {
          if ([...s.shas].every((h) => released.has(h))) continue;
          s.pendingTicks++;
          const level = shardLevel(l.runtime.trace(), g.shardCells, s.x, s.z);
          if (level !== 'shard') s.violations.push(`tick ${r.tick}: shard (${s.x}, ${s.z}) drawn as ${level} before all its coarse terrain arrived`);
        }
      }
      if (step === 'refused-batch') {
        const calls = l.executor.calls().resources;
        if (l.executor.refused.resources.length > obs.refused.count) {
          obs.refused.count = l.executor.refused.resources.length;
          refusedAt = r.tick;
          refusedBatch = l.executor.refused.resources.at(-1)!;
          const now = l.recording.held();
          const same = (a: Map<number, unknown>, b: Map<number, unknown>): boolean => a.size === b.size && [...a].every(([id, v]) => b.get(id) === v);
          obs.refused.heldEqual = same(prevHeld.meshes, now.meshes) && same(prevHeld.textures, now.textures) && same(prevHeld.materials, now.materials);
          obs.refused.traceEqual = JSON.stringify(l.runtime.trace().resources) === prevTrace;
          obs.refused.stagedAfter = l.runtime.debug().generations.filter((x) => x.state === 'staged').length;
          obs.refused.creates = refusedBatch.commands.filter((c) => c.op === 'createMesh' || c.op === 'createTexture').length;
        } else if (refusedAt > 0 && obs.refused.gap < 0 && calls > prevCalls) {
          obs.refused.gap = r.tick - refusedAt;
          const next = new Set(l.recording.accepted.resources.at(-1)!.commands.map(commandKey));
          obs.refused.resent = refusedBatch!.commands.every((c) => next.has(commandKey(c)));
        }
        prevCalls = calls;
      } else prevCalls = l.executor.calls().resources;
      prevHeld = l.recording.held();
      prevTrace = JSON.stringify(l.runtime.trace().resources);
    },
    onSettled(step: string, r: TickReport) {
      const s = steps.find((x) => x.name === step)!;
      obs.ends.push({ step, settled: r.settled, traceSettled: l.runtime.trace().settled, equal: l.runtime.stats().reconcile.equal, cell: l.runtime.trace().cameraCell });
      if (step === 'shard-border') {
        for (const x of refined) obs.parent.push({ shard: `${x.x},${x.z}`, pendingTicks: x.pendingTicks, violations: x.violations, final: shardLevel(l.runtime.trace(), g.shardCells, x.x, x.z) });
      }
      if (step === 'there-and-back') {
        const wanted = l.runtime.wanted();
        obs.cancel = {
          cancelled: l.runtime.stats().cancelled - before.cancelled, wasted: l.ledger.counters().wastedBytes - before.wasted,
          stray: l.ledger.live().map((x) => idOfKey(x.key)).filter((id) => !wanted.has(id)),
        };
      }
      void s;
      remember();
    },
  });
  await l.runtime.releaseAll();
  const held = l.recording.held();
  obs.end = {
    live: l.ledger.live().length, held: [held.meshes.size, held.textures.size, held.materials.size, l.recording.view().count],
    wasted: l.ledger.counters().wastedBytes, batch: l.runtime.stats().failures.batch, pool: l.runtime.stats().handles.pool, refusedAtCeiling: l.ledger.counters().refusedAtCeiling,
    traceSettled: l.runtime.trace().settled, instances: l.runtime.trace().instances.length,
  };
  return obs;
}

describe('the late-arrival script on the recording executor', () => {
  let obs: Observed;
  beforeAll(async () => {
    obs = await observe();
  }, 30_000);

  it('lateArrivalSteps gives the six steps for the 16 x 16 world from cell (1, 1)', () => {
    expect(obs.steps.map((s) => [s.name, s.camera.x, s.camera.z])).toEqual([
      ['settle-at-start', 1, 1], ['late-detail', 2, 2], ['shard-border', 4, 2], ['there-and-back', 6, 2], ['refused-batch', 5, 2], ['teleport', 15, 15],
    ]);
    expect(obs.steps[3].thenReturnTo).toEqual({ x: 4, z: 2 });
    expect(obs.steps[4].executor).toBe('refuse-next-resource-batch');
    expect(obs.steps.map((s) => s.rules.length)).toEqual([0, 1, 2, 1, 0, 0]);
  });

  it('every rule held something (R21 B), and only the first step had a cold start, which ended', () => {
    expect(stepsThatHeldNothing(obs.results)).toEqual([]);
    expect(obs.results.map((r) => r.name)).toEqual(obs.steps.map((s) => s.name));
    for (const r of obs.results.slice(1, 4)) for (const m of r.matches) expect(m, r.name).toBeGreaterThan(0);
    expect(obs.results[2].matches).toEqual([1, 15]); // the held reply, then the other fifteen in reverse
    expect(obs.results[0].coldTicks).toBeGreaterThan(0);
    expect(obs.results[0].coldTicks).toBeLessThan(obs.results[0].ticks);
    expect(obs.results.slice(1).map((r) => r.coldTicks)).toEqual([0, 0, 0, 0, 0]);
  });

  it('only a step the script marked skipped is exempt from the held-nothing guard: a note alone exempts nothing', () => {
    const ran = { name: 'shard-border', ticks: 9, coldTicks: 0, note: 'refines shard (2, 1); the coarse terrain of cell (4, 2) is held 10 steps' };
    // The step that runs carries a descriptive note; before, any note switched the guard off for it.
    expect(obs.results[2].note).toMatch(/^refines shard \(\d+, \d+\); the coarse terrain of cell \(\d+, \d+\) is held 10 steps$/);
    expect(obs.results[2].skipped).toBeUndefined();
    expect(stepsThatHeldNothing([{ ...ran, matches: [0, 15] }])).toEqual(['shard-border']);
    expect(stepsThatHeldNothing([{ ...ran, matches: [1, 0] }])).toEqual(['shard-border']);
    expect(stepsThatHeldNothing([{ ...ran, matches: [1, 15] }])).toEqual([]);
    // A skipped step has no rule and holds nothing by design; it says why.
    expect(stepsThatHeldNothing([{ name: 'shard-border', ticks: 1, coldTicks: 0, matches: [], note: 'skipped: the grid has one shard', skipped: true }])).toEqual([]);
    expect(stepsThatHeldNothing([{ name: 'x', ticks: 1, coldTicks: 0, matches: [0], note: 'skipped: by name only' }])).toEqual(['x']);
  });

  it('every tick keeps the lifecycle invariants; every step settles and reconciles; releaseAll ends with nothing held', () => {
    expect(obs.lifecycle).toEqual([]);
    expect(Object.keys(obs.ticks)).toEqual(obs.steps.map((s) => s.name));
    expect(obs.ends.map((e) => [e.step, e.settled, e.traceSettled, e.equal])).toEqual(obs.steps.map((s) => [s.name, true, true, true]));
    expect(obs.ends.map((e) => e.cell)).toEqual(obs.steps.map((s) => s.thenReturnTo ?? s.camera));
    expect(obs.end.live).toBe(0);
    expect(obs.end.held).toEqual([0, 0, 0, 0]);
    expect(obs.end.pool).toBe(0);
    expect(obs.end.wasted).toBeGreaterThan(0);
    expect(obs.end.batch).toBeGreaterThanOrEqual(1);
    expect(obs.end.refusedAtCeiling).toBeGreaterThan(0);
    // Ruling 7: with no camera the trace is never settled and draws nothing.
    expect([obs.end.traceSettled, obs.end.instances]).toEqual([false, 0]);
  });

  it('a shard shows its parent until all sixteen of its cells have coarse terrain', () => {
    expect(obs.parent.length).toBeGreaterThan(0);
    for (const p of obs.parent) {
      expect(p.violations, `shard ${p.shard}`).toEqual([]);
      expect(p.final, `shard ${p.shard}`).toBe('cells');
    }
    // One of them waited for the reply held ten steps, showing its parent the whole time.
    expect(Math.max(...obs.parent.map((p) => p.pendingTicks))).toBeGreaterThanOrEqual(10);
    expect(obs.parent.some((p) => p.pendingTicks > 0 && p.violations.length === 0)).toBe(true);
  });

  it('a cancelled request releases its reservation and counts wasted bytes', () => {
    expect(obs.cancel.cancelled).toBeGreaterThan(0);
    expect(obs.cancel.wasted).toBeGreaterThan(0);
    expect(obs.cancel.stray).toEqual([]);
  });

  it('a refused batch is retried and nothing is left half applied', () => {
    expect(obs.refused.count).toBe(1);
    expect(obs.refused.heldEqual).toBe(true);
    expect(obs.refused.traceEqual).toBe(true);
    expect(obs.refused.stagedAfter).toBeGreaterThanOrEqual(obs.refused.creates);
    expect(obs.refused.resent).toBe(true);
    expect(obs.refused.gap).toBe(2); // the first refusal waits 2 ** 1 steps
  });
});

describe('failure paths', () => {
  it('a request that fails is started again 2, 4, 8 and 16 steps later, then succeeds; a fetch that never delivered wastes nothing', async () => {
    const sw = await world16();
    const root = sw.catalog.resources[1].sha256;
    const inner = instantChunks(sw.blobs);
    let tick = 0;
    const asked: number[] = [];
    const chunks: ChunkSource = {
      get(sha256, range) {
        if (sha256 === root) {
          asked.push(tick);
          if (asked.length <= 4) return Promise.reject(new Error('missing: not yet'));
        }
        return inner.get(sha256, range);
      },
    };
    // Pacing says "not before"; a wide concurrency and a roomy ceiling let it start the moment the pause ends, so the
    // gaps are exact.
    const l = await late(sw, { chunks, scripted: false, concurrency: 256, ceiling: 128 << 20 });
    l.runtime.setCamera(cellPose(sw.world, START));
    const problems: string[] = [];
    let settled = false;
    for (let i = 0; i < 400 && !settled; i++) {
      tick = i + 1;
      const r = await l.runtime.tick();
      expect(r.tick).toBe(tick);
      problems.push(...r.problems);
      settled = r.settled;
    }
    expect(settled).toBe(true);
    expect(asked).toHaveLength(5);
    expect(asked.slice(1).map((t, k) => t - asked[k])).toEqual([2, 4, 8, 16]);
    expect(l.runtime.trace().resources.some((r) => r.kind === 'texture' && r.sha256 === root)).toBe(true);
    expect(l.runtime.stats().failures).toMatchObject({ fetch: 4, decode: 0, estimate: 0 });
    expect(l.ledger.counters().wastedBytes).toBe(0);
    expect(problems.filter((p) => p.includes(root) && p.includes('3 times in a row'))).toHaveLength(1);
  });

  it('a request holds nothing until its bytes arrive, then compressed and scratch while it decodes', async () => {
    const sw = await world16();
    const root = sw.catalog.resources[1] as TextureResource;
    const inner = createDecodeService(fakeCodec());
    let open!: () => void;
    const gate = new Promise<void>((r) => {
      open = r;
    });
    let decoding = false;
    const decode: DecodeService = {
      ...inner,
      async texture(range, whole, d, base, target) {
        if (d.sha256 === root.sha256) {
          decoding = true;
          await gate;
        }
        return inner.texture(range, whole, d, base, target);
      },
    };
    const l = await late(sw, { decode });
    l.runtime.setCamera(cellPose(sw.world, START));
    const mine = () => l.ledger.live().find((x) => idOfKey(x.key) === root.sha256);
    await l.runtime.tick(); // starts the fetch; the script has not answered it
    expect(mine()?.held).toEqual({});
    for (let i = 0; i < 20 && !decoding; i++) await l.runtime.tick();
    expect(decoding).toBe(true);
    const base = l.runtime.wanted().get(root.sha256)!.baseLevel;
    const est = estimate({ kind: 'texture', descriptor: root, baseLevel: base, priority: 0 }, base, 'bc7', CPU_RETENTION);
    expect(mine()?.held).toEqual({ compressed: est.compressed, scratch: est.scratch });
    expect(l.ledger.held().scratch).toBeGreaterThanOrEqual(est.scratch);
    open();
    expect((await l.runtime.settle()).settled).toBe(true);
    expect(mine()?.settled).toBe(true);
    expect(l.ledger.held().scratch).toBe(0);
  });

  it('a decode failure is counted as one, wastes exactly what the request held while decoding, and is retried', async () => {
    const sw = await world16();
    const root = sw.catalog.resources[1] as TextureResource;
    const inner = createDecodeService(fakeCodec());
    let failed = 0;
    const decode: DecodeService = {
      ...inner,
      texture: (range, whole, d, base, target) => (d.sha256 === root.sha256 && failed++ === 0 ? Promise.reject(new Error('decode broke')) : inner.texture(range, whole, d, base, target)),
    };
    const l = await late(sw, { decode, scripted: false });
    l.runtime.setCamera(cellPose(sw.world, START));
    expect((await l.runtime.settle()).settled).toBe(true);
    expect(l.runtime.stats().failures).toMatchObject({ fetch: 0, decode: 1 });
    const base = l.runtime.wanted().get(root.sha256)!.baseLevel;
    const est = estimate({ kind: 'texture', descriptor: root, baseLevel: base, priority: 0 }, base, 'bc7', CPU_RETENTION);
    expect(est.scratch).toBeGreaterThan(0);
    expect(l.ledger.counters().wastedBytes).toBe(est.compressed + est.scratch);
    expect(l.runtime.trace().resources.some((r) => r.kind === 'texture' && r.sha256 === root.sha256)).toBe(true);
    expect(l.runtime.stats().reconcile.equal).toBe(true);
  });

  it('an estimate made too small on purpose is reported with both numbers, released as failed, and not retried', async () => {
    const sw = await world16();
    const root = sw.catalog.resources[1] as TextureResource;
    const inner = createDecodeService(fakeCodec());
    let calls = 0;
    const decode: DecodeService = {
      ...inner,
      async texture(range, whole, d, base, target) {
        const t = await inner.texture(range, whole, d, base, target);
        if (d.sha256 !== root.sha256) return t;
        calls++;
        return { ...t, levels: [...t.levels, new Uint8Array(8 << 20)] }; // far more than the reservation
      },
    };
    const l = await late(sw, { decode, scripted: false });
    l.runtime.setCamera(cellPose(sw.world, START));
    const problems: string[] = [];
    for (let i = 0; i < 200; i++) problems.push(...(await l.runtime.tick()).problems);
    const named = problems.filter((p) => p.includes(root.sha256));
    expect(named).toHaveLength(1);
    expect(named[0]).toMatch(/estimate/);
    const numbers = /decoded (\d+) bytes against (\d+) reserved/.exec(named[0]);
    expect(numbers, named[0]).not.toBeNull();
    expect(Number(numbers![1])).toBeGreaterThan(Number(numbers![2]));
    expect(calls).toBe(1);
    expect(l.runtime.stats().failures.estimate).toBe(1);
    expect(l.ledger.live().some((x) => idOfKey(x.key) === root.sha256)).toBe(false);
    await expect(l.runtime.settle(50)).rejects.toThrow(root.sha256);
    expect(calls).toBe(1);
  });

  it('a refused batch that carries uploads leaves them staged and offers the same commands again', async () => {
    const sw = await world16();
    const l = await late(sw, { scripted: false });
    l.runtime.setCamera(cellPose(sw.world, START));
    await l.runtime.settle();
    l.runtime.setCamera(cellPose(sw.world, { x: 2, z: 2 }));
    // Refuse the first batch that uploads something; compare what is held just before the step that sends it.
    const uploads = (b: ResourceBatch | WorldChangeBatch): boolean => 'commands' in b && b.commands.some((c) => c.op === 'createTexture' || c.op === 'createMesh');
    l.executor.refuseNext('resource', { when: uploads });
    let held = l.recording.held();
    let trace = JSON.stringify(l.runtime.trace().resources);
    let r: TickReport | undefined;
    for (let i = 0; i < 200 && l.executor.refused.resources.length === 0; i++) {
      held = l.recording.held();
      trace = JSON.stringify(l.runtime.trace().resources);
      r = await l.runtime.tick();
    }
    expect(l.executor.refused.resources).toHaveLength(1);
    const refused = l.executor.refused.resources[0];
    const creates = refused.commands.filter((c) => c.op === 'createTexture' || c.op === 'createMesh').length;
    expect(creates).toBeGreaterThan(0);
    expect(r!.batches).toBeLessThanOrEqual(1); // a world batch may go; the resource batch did not
    const now = l.recording.held();
    expect([...now.textures.keys()]).toEqual([...held.textures.keys()]);
    expect([...now.meshes.keys()]).toEqual([...held.meshes.keys()]);
    expect(JSON.stringify(l.runtime.trace().resources)).toBe(trace);
    // Every upload of the refused batch is still a staged generation, waiting for the next batch.
    expect(l.runtime.debug().generations.filter((g) => g.state === 'staged').length).toBeGreaterThanOrEqual(creates);
    const accepted = l.recording.accepted.resources.length;
    for (let i = 0; i < 10 && l.recording.accepted.resources.length === accepted; i++) await l.runtime.tick();
    const next = new Set(l.recording.accepted.resources[accepted].commands.map(commandKey));
    expect(refused.commands.every((c) => next.has(commandKey(c)))).toBe(true);
    expect((await l.runtime.settle()).settled).toBe(true);
    expect(l.runtime.stats().failures.batch).toBe(1);
    expect(l.runtime.stats().reconcile.equal).toBe(true);
  });

  it('a world batch that throws, or is refused, aborts its plan and leaks no handle', async () => {
    const sw = await world16();
    const l = await late(sw, { scripted: false });
    l.runtime.setCamera(cellPose(sw.world, START));
    await l.runtime.settle();
    const cells = [{ x: 2, z: 2 }, { x: 3, z: 3 }];
    for (const [k, how] of (['throw', 'refuse'] as const).entries()) {
      l.runtime.setCamera(cellPose(sw.world, cells[k]));
      l.executor.refuseNext('world', { throw: how === 'throw' });
      const before = l.executor.refused.world.length;
      for (let i = 0; i < 200 && l.executor.refused.world.length === before; i++) await l.runtime.tick();
      expect(l.executor.refused.world.length, how).toBe(before + 1);
      const batch = l.executor.refused.world.at(-1)!;
      expect(batch.create.handles.length, how).toBeGreaterThan(0);
      expect(batch.destroy.handles.length, how).toBeGreaterThan(0);
      const h = l.runtime.stats().handles;
      expect(h.pool, how).toBe(h.live);
      expect(h.live, how).toBe(l.runtime.trace().instances.length);
      expect(l.recording.view().count, how).toBe(h.live);
      expect((await l.runtime.settle()).settled, how).toBe(true);
      const after = l.runtime.stats().handles;
      expect(after.pool, how).toBe(after.live);
      expect(l.recording.view().count, how).toBe(after.live);
    }
    expect(l.runtime.stats().failures.world).toBe(2);
  });

  it('a device loss in the middle of step 2: no executor call while lost, then recovery reloads with recovery bytes and admits nothing new', { timeout: 30_000 }, async () => {
    const sw = await world16();
    const steps = lateArrivalSteps({ world: sw.world, catalog: sw.catalog, shards: sw.shards, policy: POLICY, start: START }).slice(0, 2);
    const quiet = { onTick: () => {} };
    const a = await late(sw);
    await runLateArrival(steps, { world: sw.world, runtime: a.runtime, scripted: a.scripted, executor: a.executor, ...quiet });

    const plan: FailingPlan = {};
    const b = await late(sw, { plan });
    await runLateArrival(steps.slice(0, 1), { world: sw.world, runtime: b.runtime, scripted: b.scripted, executor: b.executor, ...quiet });
    plan.loseAtResourceBatch = b.executor.calls().resources + 2;
    let lossReports = 0;
    let lostTicks = 0;
    let callsAtLoss: { resources: number; world: number } | undefined;
    const violations: string[] = [];
    await runLateArrival(steps.slice(1), {
      world: sw.world, runtime: b.runtime, scripted: b.scripted, executor: b.executor,
      async onTick(_step, r) {
        lossReports += r.problems.filter((p) => p === LOSS).length;
        violations.push(...lifecycle(b));
        if (lostTicks >= 3 || !b.executor.isLost()) return;
        if (callsAtLoss === undefined) callsAtLoss = b.executor.calls();
        else if (JSON.stringify(b.executor.calls()) !== JSON.stringify(callsAtLoss)) violations.push(`tick ${r.tick}: an executor call while lost`);
        if (r.settled) violations.push(`tick ${r.tick}: settled while lost`);
        if (lostTicks === 1) {
          // R21 C: settle and releaseAll reject at once, naming the loss, and make no executor call.
          const s1 = await b.runtime.settle().then(() => 'resolved', (e: unknown) => String(e));
          const s2 = await b.runtime.releaseAll().then(() => 'resolved', (e: unknown) => String(e));
          if (!s1.includes(LOSS) || !s2.includes(LOSS)) violations.push(`settle and releaseAll while lost: ${s1} / ${s2}`);
          if (JSON.stringify(b.executor.calls()) !== JSON.stringify(callsAtLoss)) violations.push('settle or releaseAll called the executor while lost');
          // At once: neither took a tick, so the next tick is the one after this one, and it too is a loss step.
          const t = await b.runtime.tick();
          if (t.tick !== r.tick + 1 || t.settled) violations.push(`settle or releaseAll ticked while lost (next tick ${t.tick}, this one ${r.tick})`);
        }
        if (++lostTicks === 3) {
          b.executor.destroy();
          const init = await b.executor.init({ api: 'cpu', width: 16, height: 16 });
          if (!init.ok) throw new Error(init.detail);
          b.runtime.deviceLost();
          violations.push(...lifecycle(b));
          if (b.runtime.trace().instances.length !== 0) violations.push('instances survived deviceLost');
        }
      },
    });
    expect(violations).toEqual([]);
    expect(lostTicks).toBe(3);
    expect(lossReports).toBe(1);
    expect(b.runtime.stats().deviceGeneration).toBe(2);
    expect(b.ledger.counters().recoveryBytes).toBeGreaterThan(0);
    expect(b.ledger.counters().firstAdmissionBytes).toBe(a.ledger.counters().firstAdmissionBytes);
    expect(b.runtime.stats().reconcile.equal).toBe(true);
    const strip = (t: RuntimeTrace) => ({ ...t, revision: 0, instances: t.instances.map(({ handle: _h, ...rest }) => rest) });
    expect(strip(b.runtime.trace())).toEqual(strip(a.runtime.trace()));
  });

  it('a second loss during recovery keeps the admission counters equal to an undisturbed run', { timeout: 30_000 }, async () => {
    const sw = await world16();
    const steps = lateArrivalSteps({ world: sw.world, catalog: sw.catalog, shards: sw.shards, policy: POLICY, start: START }).slice(0, 2);
    const a = await late(sw);
    await runLateArrival(steps, { world: sw.world, runtime: a.runtime, scripted: a.scripted, executor: a.executor, onTick: () => {} });

    const plan: FailingPlan = {};
    const b = await late(sw, { plan });
    await runLateArrival(steps.slice(0, 1), { world: sw.world, runtime: b.runtime, scripted: b.scripted, executor: b.executor, onTick: () => {} });
    plan.loseAtResourceBatch = b.executor.calls().resources + 2;
    let losses = 0;
    let lostTicks = 0;
    const violations: string[] = [];
    await runLateArrival(steps.slice(1), {
      world: sw.world, runtime: b.runtime, scripted: b.scripted, executor: b.executor,
      async onTick() {
        violations.push(...lifecycle(b));
        if (losses >= 2 || !b.executor.isLost() || ++lostTicks < 2) return;
        b.executor.destroy();
        const init = await b.executor.init({ api: 'cpu', width: 16, height: 16 });
        if (!init.ok) throw new Error(init.detail);
        b.runtime.deviceLost();
        losses++;
        lostTicks = 0;
        // The second loss comes with the first resource batch of the recovery, while most reloads are still to come.
        if (losses === 1) plan.loseAtResourceBatch = b.executor.calls().resources + 1;
      },
    });
    expect(violations).toEqual([]);
    expect(losses).toBe(2);
    expect(b.runtime.stats().deviceGeneration).toBe(3);
    const [ca, cb] = [a.ledger.counters(), b.ledger.counters()];
    expect(cb.recoveryBytes).toBeGreaterThan(0);
    expect(cb.firstAdmissionBytes).toBe(ca.firstAdmissionBytes);
    expect(cb.repeatedAdmissionBytes).toBe(ca.repeatedAdmissionBytes);
    expect(b.runtime.stats().reconcile.equal).toBe(true);
  });

  it('a refusal that only mentions a loss is an ordinary refusal while the executor is not lost', async () => {
    const sw = await world16();
    const l = await late(sw, { scripted: false });
    const apply = l.recording.applyResources.bind(l.recording);
    let once = true;
    l.recording.applyResources = (batch) => {
      if (!once) return apply(batch);
      once = false;
      return Promise.resolve({ ok: false, reason: 'failed', detail: 'a texture was lost in transit' });
    };
    l.runtime.setCamera(cellPose(sw.world, START));
    const problems: string[] = [];
    let settled = false;
    for (let i = 0; i < 400 && !settled; i++) {
      const r = await l.runtime.tick();
      problems.push(...r.problems);
      settled = r.settled;
    }
    expect(settled).toBe(true);
    expect(problems).not.toContain(LOSS);
    expect(l.runtime.stats().failures.batch).toBe(1);
  });

  it('a request that fails after its resource stopped being wanted is cancelled, not counted or paced', async () => {
    const sw = await world16();
    const inner = instantChunks(sw.blobs);
    // A detail map wanted at (1, 1) and not at (8, 8); its fetch fails once the camera has left.
    const shard = sw.shards.find((x) => x.x === 0 && x.z === 0)!;
    const cell = shard.cells.find((c) => c.x === 2 && c.z === 2)!;
    const target = shard.resources[shard.materials[cell.detail.terrain!.material].baseColor!].sha256;
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const chunks: ChunkSource = {
      get(sha256, range) {
        if (sha256 === target) return gate.then(() => Promise.reject(new Error('missing: gone')));
        return inner.get(sha256, range);
      },
    };
    const l = await late(sw, { chunks, scripted: false });
    l.runtime.setCamera(cellPose(sw.world, START));
    for (let i = 0; i < 200 && !l.runtime.debug().generations.some((g) => g.sha256 === target && g.state === 'fetching'); i++) await l.runtime.tick();
    expect(l.runtime.debug().generations.some((g) => g.sha256 === target && g.state === 'fetching')).toBe(true);
    l.runtime.setCamera(cellPose(sw.world, { x: 8, z: 8 }));
    await l.runtime.tick();
    const cancelled = l.runtime.stats().cancelled;
    release();
    expect((await l.runtime.settle()).settled).toBe(true);
    expect(l.runtime.stats().failures.fetch).toBe(0);
    expect(l.runtime.stats().cancelled).toBeGreaterThan(cancelled);
  });

  it('after a loss a refusal of resource batch 1 is reported again', async () => {
    const sw = await world16();
    const plan: FailingPlan = {};
    const l = await late(sw, { plan, scripted: false });
    const named = (ps: string[]): number => ps.filter((p) => p.startsWith('the executor refused resource batch 1:')).length;
    // The same refusal, word for word, before and after the loss.
    const apply = l.recording.applyResources.bind(l.recording);
    let armed = true;
    let refusals = 0;
    l.recording.applyResources = (batch) => {
      if (!armed) return apply(batch);
      armed = false;
      refusals++;
      return Promise.resolve({ ok: false, reason: 'failed', detail: 'no room' });
    };
    const problems: string[] = [];
    l.runtime.setCamera(cellPose(sw.world, START));
    for (let i = 0; i < 20 && refusals === 0; i++) problems.push(...(await l.runtime.tick()).problems);
    expect(named(problems)).toBe(1);
    await l.runtime.settle();
    plan.loseAtResourceBatch = l.executor.calls().resources + 1;
    l.runtime.setCamera(cellPose(sw.world, { x: 2, z: 2 }));
    for (let i = 0; i < 200 && !l.executor.isLost(); i++) await l.runtime.tick();
    l.executor.destroy();
    await l.executor.init({ api: 'cpu', width: 16, height: 16 });
    l.runtime.deviceLost();
    armed = true;
    const after: string[] = [];
    for (let i = 0; i < 20 && refusals < 2; i++) after.push(...(await l.runtime.tick()).problems);
    expect(named(after)).toBe(1);
    expect((await l.runtime.settle()).settled).toBe(true);
  });
});
