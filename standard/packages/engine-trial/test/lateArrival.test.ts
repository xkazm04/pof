/**
 * Task 9b: the late-arrival script through the CPU reference, with the independent coverage verifier on every tick.
 * `syntheticWorld({ cells: 16, shardCells: 4 })`, radii (1, 1, 2), the fake codec, chunks answered only when the script
 * steps. After each tick the runtime's frame (unculled) is captured and `verifyCoverage` must find nothing; the level
 * and LOD rules apply when the trace is settled, coverage, wholeness, dependencies and the draw account always. Then a
 * device loss in the middle of step 2 must come back to the capture of an undisturbed run.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createCpuExecutor } from '@pof-std/engine-exec-cpu';
import type { Capture } from '@pof-std/engine-render3d';
import {
  createDecodeService, createMemoryLedger, createWorldRuntime, failingExecutor, fakeCodec, lateArrivalSteps, runLateArrival, scriptedChunks, shardLoader, syntheticWorld,
  type ChunkSource, type FailingExecutor, type FailingPlan, type LateStep, type MemoryLedger, type RuntimeTrace, type ScriptedChunks, type SyntheticWorld, type TickReport,
  type WorldRuntime,
} from '@pof-std/engine-stream';
import { LEVELS_V1, type LevelPolicy } from '@pof-std/engine-world';
import { verifyCoverage } from '../src/coverage.ts';

const POLICY: LevelPolicy = { ...LEVELS_V1, id: 'late-1-1-2', detailRadiusCells: 1, cellRadiusShards: 1, coarseRadiusShards: 2 };
const RADII = { detailCells: 1, cellShards: 1, coarseShards: 2 };
const CPU_RETENTION = { gpu: false, meshCpu: true, textureCpu: true };
const VIEW = { width: 32, height: 32 };
/** Just below the unconstrained peak of the run (2.58 MB), so the ceiling refuses at least once and the invariant is not vacuous. */
const CEILING = 2_400_000;
const START = { x: 1, z: 1 };

let worldP: Promise<SyntheticWorld> | undefined;
const world16 = (): Promise<SyntheticWorld> => (worldP ??= syntheticWorld({ cells: 16, shardCells: 4 }));

/** Answers in microtasks without hashing; the scripted source decides when. */
const instant = (blobs: Map<string, Uint8Array>): ChunkSource => ({
  get(sha256, range) {
    const b = blobs.get(sha256);
    if (!b) return Promise.reject(new Error(`missing: ${sha256}`));
    return Promise.resolve(range ? b.slice(range.offset, range.offset + range.bytes) : b.slice());
  },
});

interface Late { runtime: WorldRuntime; executor: FailingExecutor; scripted: ScriptedChunks; ledger: MemoryLedger }

async function late(sw: SyntheticWorld, plan: FailingPlan = {}): Promise<Late> {
  const executor = failingExecutor(createCpuExecutor(), plan);
  const init = await executor.init({ api: 'cpu', width: VIEW.width, height: VIEW.height });
  if (!init.ok) throw new Error(init.detail);
  const scripted = scriptedChunks(instant(sw.blobs), []);
  const ledger = createMemoryLedger({ ceilingBytes: CEILING, headroomBytes: 0 });
  const runtime = createWorldRuntime({
    world: sw.world, catalog: sw.catalog, shards: shardLoader(sw.shards), chunks: scripted.source, decode: createDecodeService(fakeCodec()), executor, target: 'bc7',
    policy: POLICY, ledger, retention: CPU_RETENTION, wait: () => scripted.step(),
  });
  return { runtime, executor, scripted, ledger };
}

/** Captures the runtime's unculled frame and returns verifyCoverage's problems plus the capture's own account. */
async function coverage(sw: SyntheticWorld, l: Late): Promise<string[]> {
  const frame = l.runtime.frame(VIEW, { cull: false });
  await l.executor.capture(frame);
  const s = l.executor.stats();
  const out = verifyCoverage({
    world: sw.world, catalog: sw.catalog, shards: sw.shards, radii: RADII, trace: l.runtime.trace(), frame, culled: false,
    stats: { instances: s.instances, skippedInstances: s.skippedInstances, ignoredHandles: s.ignoredHandles },
  }).map((p) => `${p.rule}: ${p.detail}`);
  if (s.skippedInstances !== 0) out.push(`the capture skipped ${s.skippedInstances} instances`);
  if (s.ignoredHandles !== 0) out.push(`the capture ignored ${s.ignoredHandles} handles`);
  return out;
}

function ledgerProblems(l: Late): string[] {
  const out: string[] = [];
  const total = l.ledger.total();
  if (total > CEILING) out.push(`the ledger total ${total} is above the ceiling`);
  if (Object.values(l.ledger.held()).reduce((a, b) => a + b, 0) > total) out.push('the ledger holds more than its total');
  const gens = l.runtime.generations();
  const keys = new Set(gens.map((g) => g.key));
  for (const r of l.ledger.live()) if (!keys.has(r.key)) out.push(`reservation ${r.key} has no live generation`);
  const device = l.runtime.stats().deviceGeneration;
  for (const g of gens) if (g.deviceGeneration !== device) out.push(`generation ${g.key} is from an older device`);
  return out;
}

const cheb = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));

/** How each shard's terrain is drawn: one level, or 'mixed' / 'none'. */
function shardLevels(t: RuntimeTrace, shardCells: number, shards: number): string[] {
  const found = Array.from({ length: shards * shards }, () => new Set<string>());
  for (const i of t.instances) {
    if (i.kind !== 'terrain') continue;
    const whole = i.level === 'root' || i.level === 'shard';
    const sx = whole ? i.x : Math.floor(i.x / shardCells);
    const sz = whole ? i.z : Math.floor(i.z / shardCells);
    found[sz * shards + sx].add(whole ? i.level : 'cells');
  }
  return found.map((s) => (s.size === 0 ? 'none' : s.size > 1 ? 'mixed' : [...s][0]));
}

interface Observed {
  steps: LateStep[];
  problems: string[];
  ticks: number;
  coldTicks: number;
  ends: { step: string; settled: boolean; problems: string[]; equal: boolean }[];
  teleport: { levels: string[]; problems: string[] } | undefined;
  end: { live: number; meshCpu: number; textureCpu: number; instances: number; wasted: number; batch: number; refusedAtCeiling: number };
}

async function observe(): Promise<Observed> {
  const sw = await world16();
  const l = await late(sw);
  const steps = lateArrivalSteps({ world: sw.world, catalog: sw.catalog, shards: sw.shards, policy: POLICY, start: START });
  const obs: Observed = { steps, problems: [], ticks: 0, coldTicks: 0, ends: [], teleport: undefined, end: { live: -1, meshCpu: -1, textureCpu: -1, instances: -1, wasted: 0, batch: 0, refusedAtCeiling: 0 } };
  // A cold start has holes until its first terrain is usable; from the first covered frame on, every frame must pass.
  let covered = false;
  let lastStep = '';
  await runLateArrival(steps, {
    world: sw.world, runtime: l.runtime, scripted: l.scripted, executor: l.executor,
    async onTick(step: string, r: TickReport) {
      obs.ticks++;
      const problems = [...await coverage(sw, l), ...ledgerProblems(l)];
      covered ||= problems.length === 0;
      if (!covered) obs.coldTicks++;
      else obs.problems.push(...problems.map((p) => `${step}, tick ${r.tick}: ${p}`));
      if (step === 'teleport' && lastStep !== 'teleport') obs.teleport = { levels: shardLevels(l.runtime.trace(), sw.world.grid.shardCells, 4), problems };
      lastStep = step;
    },
    async onSettled(step: string, r: TickReport) {
      obs.ends.push({ step, settled: r.settled && l.runtime.trace().settled, problems: await coverage(sw, l), equal: l.runtime.stats().reconcile.equal });
    },
  });
  await l.runtime.releaseAll();
  const frame = { ...l.runtime.frame(VIEW, { cull: false }) };
  delete frame.draw; // no locked list: the executor draws every live row it holds
  l.executor.render(frame);
  const s = l.executor.stats();
  obs.end = {
    live: l.ledger.live().length, meshCpu: s.resourceBytes.meshCpu ?? -1, textureCpu: s.resourceBytes.textureCpu ?? -1, instances: s.instances,
    wasted: l.ledger.counters().wastedBytes, batch: l.runtime.stats().failures.batch, refusedAtCeiling: l.ledger.counters().refusedAtCeiling,
  };
  return obs;
}

describe('the late-arrival script through the CPU reference', () => {
  let obs: Observed;
  beforeAll(async () => {
    obs = await observe();
  }, 30_000);

  it('LATE_ARRIVAL: every tick passes verifyCoverage with culled: false, and every step ends settled', () => {
    expect(obs.coldTicks).toBeLessThan(obs.ticks / 4);
    expect(obs.problems).toEqual([]);
    expect(obs.ends.map((e) => [e.step, e.settled, e.problems, e.equal])).toEqual(obs.steps.map((s) => [s.name, true, [], true]));
    expect(obs.end).toMatchObject({ live: 0, meshCpu: 0, textureCpu: 0, instances: 0 });
    expect(obs.end.wasted).toBeGreaterThan(0);
    expect(obs.end.batch).toBeGreaterThanOrEqual(1);
    expect(obs.end.refusedAtCeiling).toBeGreaterThan(0);
  });

  it('a teleport shows the root everywhere it has nothing better, at once', () => {
    expect(obs.teleport).toBeDefined();
    const t = obs.teleport!;
    expect(t.problems).toEqual([]);
    const sw = { shardCells: 4 };
    const to = obs.steps[5].camera;
    const shardOf = (c: { x: number; z: number }) => ({ x: Math.floor(c.x / sw.shardCells), z: Math.floor(c.z / sw.shardCells) });
    // Shards no earlier camera brought within the coarse radius were never loaded: the root is all they can show.
    const earlier = obs.steps.slice(0, 5).flatMap((s) => [s.camera, ...(s.thenReturnTo ? [s.thenReturnTo] : [])]).map(shardOf);
    for (let sz = 0; sz < 4; sz++) {
      for (let sx = 0; sx < 4; sx++) {
        const level = t.levels[sz * 4 + sx];
        const never = earlier.every((c) => cheb(c, { x: sx, z: sz }) > POLICY.coarseRadiusShards);
        const far = cheb(shardOf(to), { x: sx, z: sz }) > POLICY.coarseRadiusShards;
        if (never || far) expect(level, `shard (${sx}, ${sz})`).toBe('root');
        else expect(['root', 'shard', 'cells'], `shard (${sx}, ${sz})`).toContain(level);
      }
    }
    expect(t.levels.filter((x) => x === 'root').length).toBeGreaterThan(0);
  });
});

describe('a device loss through the CPU reference', () => {
  it('in the middle of step 2: destroy, init, deviceLost and settle give the capture of an undisturbed run', async () => {
    const sw = await world16();
    const steps = lateArrivalSteps({ world: sw.world, catalog: sw.catalog, shards: sw.shards, policy: POLICY, start: START }).slice(0, 2);
    const quiet = { onTick: () => {} };
    const a = await late(sw);
    await runLateArrival(steps, { world: sw.world, runtime: a.runtime, scripted: a.scripted, executor: a.executor, ...quiet });
    const want: Capture = await a.executor.capture(a.runtime.frame(VIEW));

    const plan: FailingPlan = {};
    const b = await late(sw, plan);
    await runLateArrival(steps.slice(0, 1), { world: sw.world, runtime: b.runtime, scripted: b.scripted, executor: b.executor, ...quiet });
    plan.loseAtResourceBatch = b.executor.calls().resources + 2;
    let lostTicks = 0;
    const problems: string[] = [];
    await runLateArrival(steps.slice(1), {
      world: sw.world, runtime: b.runtime, scripted: b.scripted, executor: b.executor,
      async onTick(_step, r) {
        problems.push(...ledgerProblems(b));
        if (lostTicks >= 2 || !b.executor.isLost()) return;
        await expect(b.executor.capture(b.runtime.frame(VIEW))).rejects.toThrow(/lost/);
        expect(r.settled).toBe(false);
        if (++lostTicks === 2) {
          b.executor.destroy();
          const init = await b.executor.init({ api: 'cpu', width: VIEW.width, height: VIEW.height });
          if (!init.ok) throw new Error(init.detail);
          b.runtime.deviceLost();
        }
      },
    });
    expect(problems).toEqual([]);
    expect(lostTicks).toBe(2);
    expect(await coverage(sw, b)).toEqual([]);
    const got = await b.executor.capture(b.runtime.frame(VIEW));
    expect(got.width).toBe(want.width);
    expect(Buffer.from(got.color).equals(Buffer.from(want.color))).toBe(true);
    expect(Buffer.from(got.entityIds.buffer).equals(Buffer.from(want.entityIds.buffer))).toBe(true);
    expect(b.ledger.counters().recoveryBytes).toBeGreaterThan(0);
    expect(b.ledger.counters().firstAdmissionBytes).toBe(a.ledger.counters().firstAdmissionBytes);
    expect(b.runtime.stats().reconcile.equal).toBe(true);
  });
});
