/**
 * What the unattended loop claims: verified only with evidence, completed only when the agent and the
 * gates agree, and a run's records and spend exactly as they were. The executor, the verifier
 * and the CLI session are stubbed; the loop itself is real.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import * as fs from 'fs';
import * as path from 'path';
import { makeTempDir } from '../../helpers/temp-dirs';

const testDb = new Database(':memory:');
vi.mock('@/lib/db', () => ({ getDb: () => testDb }));

type Exec = { completed: boolean; assistantOutput: string; costUsd?: number; durationMs: number; errors?: string[] };
const hooks = vi.hoisted(() => ({
  runs: [] as string[],
  heals: 0,
  healVerify: [] as Array<{ command: string; ms: number }>,
  execute: null as null | ((areaId: string, n: number) => unknown),
  parse: null as null | (() => unknown),
  verify: null as null | ((areaId: string) => unknown),
}));

vi.mock('@/lib/harness/executor', () => ({
  executeArea: async (area: { id: string }) => {
    hooks.runs.push(area.id);
    const base: Exec = { completed: true, assistantOutput: 'ok', costUsd: 0.5, durationMs: 1, errors: [] };
    return { ...base, ...((await hooks.execute?.(area.id, hooks.runs.length)) as object | undefined) };
  },
  parseAreaResult: () => (hooks.parse ? hooks.parse() : { completed: true, features: [], learnings: [], summary: 'done' }),
  readAgentsMd: () => '',
  appendAgentsMd: () => {},
}));
vi.mock('@/lib/harness/claude-session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/harness/claude-session')>()),
  spawnClaudeSession: async () => { hooks.heals += 1; return { output: 'fixed', exitCode: 0, errors: [], costUsd: 0.1 }; },
}));
vi.mock('@/lib/harness/gate-command', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/harness/gate-command')>()),
  runGateCommand: async (command: string, _cwd: string, ms: number) => {
    hooks.healVerify.push({ command, ms });
    return { stdout: '', stderr: '', exitCode: 0, timedOut: false };
  },
}));
vi.mock('@/lib/harness/verifier', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/harness/verifier')>()),
  verify: async (area: { id: string }, iteration: number) => ({
    iteration, areaId: area.id, timestamp: '', gates: [], allPassed: true, requiredFailures: 0,
    ...((await hooks.verify?.(area.id)) as object | undefined),
  }),
}));

import { getRun } from '@/lib/harness-runs-db';
import { createHarnessOrchestrator, readHarnessCost, readHarnessPlan, readRunMeta, resolveRunIdentity } from '@/lib/harness/orchestrator';
import type { GamePlan, HarnessConfig, HarnessEvent, ModuleArea, PlannedFeature, ProgressEntry } from '@/lib/harness/types';

beforeEach(() => {
  testDb.exec('DROP TABLE IF EXISTS harness_runs; DROP TABLE IF EXISTS harness_runs_old');
  Object.assign(hooks, { runs: [], heals: 0, healVerify: [], execute: null, parse: null, verify: null });
});

const feature = (name: string): PlannedFeature => ({ id: `m::${name}`, name, status: 'pending', quality: null, lastSession: null });
function area(id: string, over: Partial<ModuleArea> = {}): ModuleArea {
  return { id, moduleId: 'arpg-combat' as never, label: id, description: '', checklistItemIds: [], featureNames: [], dependsOn: [], status: 'pending', features: [], ...over };
}
const GREEN = { name: 'build', type: 'build' as const, required: true, command: 'node -e "process.exit(0)"' };

function seed(areas: ModuleArea[], over: Partial<HarnessConfig> = {}, executor: Partial<HarnessConfig['executor']> = {}) {
  const projectPath = makeTempDir('ld-proj-');
  const statePath = makeTempDir('ld-state-');
  const plan: GamePlan = {
    game: 'PoF', projectPath, ueVersion: '5.8', areas, iteration: 0,
    totalFeatures: areas.reduce((n, a) => n + a.features.length, 0), passingFeatures: 0,
    createdAt: '', updatedAt: '',
  };
  fs.writeFileSync(path.join(statePath, 'game-plan.json'), JSON.stringify(plan));
  const config: HarnessConfig = {
    projectPath, projectName: 'PoF', ueVersion: '5.8', statePath,
    executor: { sessionTimeoutMs: 1000, maxRetriesPerArea: 1, allowedTools: [], skipPermissions: true, bareMode: true, maxConcurrent: 1, ...executor },
    gates: [GREEN], maxIterations: 10, generateGuide: false, updateAgentsMd: false,
    targetPassRate: 100, passRateBasis: 'verified', unlimited: true, ...over,
  };
  return { statePath, config, file: (n: string) => path.join(statePath, n) };
}
function collect(o: { on(l: (e: HarnessEvent) => void): () => void }) {
  const events: HarnessEvent[] = [];
  o.on((e) => events.push(e));
  return events;
}
const progressOf = (statePath: string) => JSON.parse(fs.readFileSync(path.join(statePath, 'progress.json'), 'utf-8')) as ProgressEntry[];

describe('a run scored on what the sessions report', () => {
  it('does not end on the claims of an area whose gate failed', async () => {
    const claimed = { completed: true, features: [{ name: 'f1', status: 'pass', quality: 4 }], learnings: [], summary: 'done' };
    hooks.parse = () => claimed;
    // The first session's work does not build, not even after a repair; the second one's does.
    hooks.verify = () => (hooks.runs.length < 2
      ? { allPassed: false, requiredFailures: 1, gates: [{ gate: 'build', type: 'build', required: true, passed: false, output: 'error' }] }
      : {});
    const { config, statePath } = seed([area('a', { features: [feature('f1')], featureNames: ['f1'] })], { passRateBasis: 'self-reported' }, { maxRetriesPerArea: 3 });
    await createHarnessOrchestrator(config).start();
    expect(readHarnessPlan(statePath)?.areas[0].status).toBe('completed');
    expect(hooks.runs).toEqual(['a', 'a']);
  });
});

describe('damaged run records', () => {
  it.each([['progress.json', '[{"areaId":"a","outco'], ['guide.json', '{"steps": [']])('%s stops the run and is left as found', async (name, text) => {
    const { config, file } = seed([area('a')], { generateGuide: true });
    fs.writeFileSync(file(name), text);
    await expect(createHarnessOrchestrator(config).start()).rejects.toThrow(/CORRUPT/);
    expect(hooks.runs).toEqual([]);
    expect(fs.readFileSync(file(name), 'utf-8')).toBe(text);
  });

  it('a damaged run-meta.json is not read as "no run here"', () => {
    const { statePath, file } = seed([area('a')]);
    fs.writeFileSync(file('run-meta.json'), '{"runId": "run_1", "proj');
    expect(() => resolveRunIdentity(statePath)).toThrow(/run-meta\.json/);
  });
});

describe('a resumed fork', () => {
  it('still knows the run it came from and when it started', async () => {
    const { statePath, config } = seed([area('a'), area('b')]);
    const orch = createHarnessOrchestrator(config, { parentRunId: 'run_parent' });
    hooks.execute = () => { orch.pause(); return undefined; };
    await orch.start();
    const before = readRunMeta(statePath)!;
    hooks.execute = null;
    await new Promise((r) => setTimeout(r, 5));
    await orch.resume();
    expect(readRunMeta(statePath)).toEqual(before);
    expect(before.parentRunId).toBe('run_parent');
  });
});

describe('verified and completed need evidence', () => {
  const pass = () => ({ completed: true, features: [{ name: 'Attack', status: 'pass', quality: 4, notes: '' }], learnings: [], summary: '' });
  const one = () => [area('a', { features: [feature('Attack')] })];

  it('with only advisory gates a reported pass is not verified', async () => {
    const { statePath, config } = seed(one(), { gates: [{ ...GREEN, required: false }] });
    hooks.parse = pass;
    const orch = createHarnessOrchestrator(config);
    const events = collect(orch);
    await orch.start();
    expect(readHarnessPlan(statePath)).toMatchObject({ passingFeatures: 1, verifiedFeatures: 0 });
    expect(events.some((e) => e.type === 'harness:error' && !e.fatal && /no required gate/i.test(e.error))).toBe(true);
  });

  it('with a green required gate it is', async () => {
    const { statePath, config } = seed(one());
    hooks.parse = pass;
    await createHarnessOrchestrator(config).start();
    expect(readHarnessPlan(statePath)).toMatchObject({ passingFeatures: 1, verifiedFeatures: 1 });
  });

  it('an area whose agent says it did not finish is tried again, not completed', async () => {
    const { statePath, config } = seed(one(), {}, { maxRetriesPerArea: 2 });
    hooks.parse = () => ({ ...pass(), completed: hooks.runs.length > 1 });
    await createHarnessOrchestrator(config).start();
    expect(progressOf(statePath).map((p) => p.outcome)).toEqual(['partial', 'success']);
    expect(readHarnessPlan(statePath)?.areas[0].status).toBe('completed');
  });
});

describe('spend nobody reported', () => {
  it('is booked at what the other sessions cost, and counted as an estimate', async () => {
    const { statePath, config } = seed([area('a'), area('b')]);
    hooks.execute = (id) => ({ costUsd: id === 'a' ? 3 : undefined });
    await createHarnessOrchestrator(config).start();
    expect(readHarnessCost(statePath)).toMatchObject({ spentUsd: 6, sessions: 2, unmeasuredSessions: 1 });
  });
});

describe('the end of a run', () => {
  const ends = (events: HarnessEvent[]) => events.flatMap((e) => (e.type === 'harness:completed' ? [e.reason] : []));

  it.each([
    ['target', [], true], ['iterations', [area('b', { dependsOn: ['c'] }), area('c', { dependsOn: ['b'] })], false], ['areas-done', [], false],
  ] as const)('is announced once, with its reason: %s', async (reason, stuck, green) => {
    const { statePath, config } = seed([area('a', { features: [feature('Attack')] }), ...stuck], { maxIterations: 1 });
    hooks.parse = () => ({ completed: true, features: green ? [{ name: 'Attack', status: 'pass', quality: 4, notes: '' }] : [], learnings: [], summary: '' });
    const orch = createHarnessOrchestrator(config);
    const events = collect(orch);
    await orch.start();
    expect(ends(events)).toEqual([reason]);
    expect(getRun(readRunMeta(statePath)!.runId)?.status).toBe('completed');
  });

  it('a run that ends on an error is not announced as completed after it', async () => {
    const { statePath, config } = seed([area('a', { features: [feature('Attack')] }), area('b', { dependsOn: ['c'] }), area('c', { dependsOn: ['b'] })]);
    const orch = createHarnessOrchestrator(config);
    const events = collect(orch);
    await orch.start();
    expect(events.filter((e) => e.type === 'harness:error' && e.fatal)).toHaveLength(1);
    expect(ends(events)).toEqual([]);
    expect(getRun(readRunMeta(statePath)!.runId)?.status).toBe('error');
  });
});

describe('an error in one area', () => {
  it('waits for the sessions beside it before the run ends', async () => {
    const { statePath, config } = seed([area('a'), area('b')], {}, { maxConcurrent: 2 });
    let live = 0;
    hooks.execute = async (id) => {
      live += 1;
      if (id === 'b') await new Promise((r) => setTimeout(r, 60));
      live -= 1;
      return undefined;
    };
    const orch = createHarnessOrchestrator(config);
    // The plan can not be saved once: its path is a folder at that moment.
    orch.on((e) => {
      if (e.type !== 'harness:area-completed' || e.areaId !== 'a') return;
      fs.rmSync(path.join(statePath, 'game-plan.json'));
      fs.mkdirSync(path.join(statePath, 'game-plan.json'));
    });
    await expect(orch.start()).rejects.toThrow();
    expect(live).toBe(0);
  });
});
