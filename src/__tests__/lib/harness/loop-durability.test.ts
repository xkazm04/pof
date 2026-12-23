/**
 * What the unattended loop leaves behind when something goes wrong: records kept, spend counted,
 * no session started or left running that the operator did not ask for. The executor, the verifier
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

describe('a damaged state file stops the run and stays on disk', () => {
  it('resume over a damaged spend ledger is refused, never restarted at $0', async () => {
    const { config, file } = seed([area('a')], { unlimited: false, budgetUsd: 25 });
    fs.writeFileSync(file('cost.json'), '{"spentUsd": 24.9, "sessi');
    await expect(createHarnessOrchestrator(config).resume()).rejects.toThrow(/CORRUPT/);
    expect(hooks.runs).toEqual([]);
    expect(fs.readFileSync(file('cost.json'), 'utf-8')).toBe('{"spentUsd": 24.9, "sessi');
  });
});
void [getRun, readHarnessCost, readHarnessPlan, readRunMeta, resolveRunIdentity, collect, progressOf, feature];

describe('an area that throws', () => {
  it('is recorded and stops after its retries, like any failed area', async () => {
    const { statePath, config } = seed([area('a', { features: [feature('Attack')] })], {}, { maxRetriesPerArea: 2 });
    // A malformed report: the agent listed features as null, so reading one throws.
    hooks.parse = () => ({ completed: true, features: [null], learnings: [], summary: '' });
    const orch = createHarnessOrchestrator(config);
    hooks.execute = (_id, n) => { if (n > 6) orch.pause(); return undefined; }; // the old loop never ended
    const events = collect(orch);
    await orch.start();
    expect(hooks.runs).toHaveLength(2);
    expect(progressOf(statePath)).toMatchObject([{ areaId: 'a', outcome: 'failure' }, { areaId: 'a', outcome: 'failure' }]);
    expect(progressOf(statePath)[0].errors?.join(' ')).toMatch(/null/);
    expect(events.some((e) => e.type === 'harness:area-failed' && /null/.test(e.reason))).toBe(true);
  });
});

describe('a pause is a pause, whenever it lands', () => {
  it('in the last allowed iteration the run is paused, and a resume finishes it', async () => {
    const { statePath, config } = seed([area('a'), area('b')], { maxIterations: 1, targetPassRate: 101 });
    const orch = createHarnessOrchestrator(config);
    const events = collect(orch);
    hooks.execute = () => { orch.pause(); return undefined; };
    await orch.start();
    const { runId } = readRunMeta(statePath)!;
    expect(events.filter((e) => e.type === 'harness:completed')).toHaveLength(0);
    expect(getRun(runId)?.status).toBe('paused');
    hooks.execute = null;
    await orch.resume();
    expect(hooks.runs).toEqual(['a', 'b']);
    expect(getRun(runId)?.status).toBe('completed');
  });

  it('a cap hit is reported as paused only when no session is left running', async () => {
    const { config } = seed([area('a'), area('b'), area('c')], { unlimited: false, budgetUsd: 2 }, { maxConcurrent: 2 });
    let live = 0;
    hooks.execute = async (id) => {
      live += 1;
      if (id === 'b') await new Promise((r) => setTimeout(r, 40));
      live -= 1;
      return { costUsd: 1.9 };
    };
    const orch = createHarnessOrchestrator(config);
    const liveAtPause: number[] = [];
    orch.on((e) => { if (e.type === 'harness:paused') liveAtPause.push(live); });
    await orch.start();
    expect(hooks.runs).toEqual(['a', 'b']);
    expect(liveAtPause).toEqual([0]);
  });
});

describe('self-heal', () => {
  const LINT = { name: 'lint', type: 'lint' as const, required: false, command: 'lint-cmd' };
  const UE = { name: 'ue-compile', type: 'ue-compile' as const, required: true, command: 'ubt-cmd' };
  const red = (gate: string, errors: Array<{ message: string }> = [{ message: `${gate} broke` }], output = `${gate} output`) =>
    ({ gate, passed: false, output, durationMs: 1, errors });
  const failing = (...gates: ReturnType<typeof red>[]) => ({ gates, allPassed: false, requiredFailures: 1 });

  it('confirms the repair with the required gate, and gives it that gate\'s own time', async () => {
    const { config } = seed([area('a')], { gates: [LINT, UE], maxIterations: 1 });
    hooks.verify = () => failing(red('lint'), red('ue-compile'));
    await createHarnessOrchestrator(config).start();
    expect(hooks.healVerify).toEqual([{ command: 'ubt-cmd', ms: 30 * 60 * 1000 }]);
  });

  it('runs when the gate failed without a readable error line', async () => {
    const { config } = seed([area('a')], { gates: [UE], maxIterations: 1 });
    hooks.verify = () => failing(red('ue-compile', [], 'exit 1'));
    await createHarnessOrchestrator(config).start();
    expect(hooks.heals).toBe(1);
  });

  it('is not started after a pause', async () => {
    const { config } = seed([area('a')], { gates: [UE], maxIterations: 1 });
    const orch = createHarnessOrchestrator(config);
    const events = collect(orch);
    hooks.verify = () => { orch.pause(); return failing(red('ue-compile')); };
    await orch.start();
    expect(hooks.heals).toBe(0);
    expect(events.some((e) => e.type === 'harness:learning' && /Skipping self-heal for a.*pause/.test(e.learning))).toBe(true);
  });
});
