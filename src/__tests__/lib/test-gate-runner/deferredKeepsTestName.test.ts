/** A test that is not in UE yet must stay runnable: its name lives only in the deferred reason. */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';

const store = new Map<string, PipelineArtifact>();
const key = (c: string, e: string, s: string) => `${c}|${e}|${s}`;
vi.mock('@/lib/pipeline-artifacts-db', () => ({
  getArtifact: (c: string, e: string, s: string) => store.get(key(c, e, s)) ?? null,
  listDeferredArtifacts: () => [...store.values()].filter((a) => a.status === 'deferred'),
  upsertArtifact: (a: PipelineArtifact) => { store.set(key(a.catalogId, a.entityId, a.step), a); return a; },
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));
const executor = vi.hoisted(() => ({ id: 'fake', tier: 'L3' as const, available: async () => true, run: vi.fn() }));
vi.mock('@/lib/test-gate-runner/executors', () => ({ buildExecutors: () => [executor] }));

import { collectDeferred, drainAll } from '@/lib/test-gate-runner/drain';
import { parseTestName } from '@/lib/test-gate-runner/parse';
import { runDrainTick, startDrainWorker, stopDrainWorker } from '@/lib/test-gate-runner/worker';
import { listPlannedTests } from '@/lib/ue-test-scaffold/plannedTests';

beforeEach(() => {
  store.clear();
  store.set(key('items', 'a', 'g'), {
    catalogId: 'items', entityId: 'a', step: 'g', tier: 'L3', status: 'deferred', data: {}, ueAssets: [],
    reason: 'live-UE runner not yet run: VSLootTest',
  });
  executor.run.mockReset().mockResolvedValue({ status: 'deferred', detail: 'VSLootTest: no automation test registered (planned, not in UE)' });
});

describe('a deferred verdict', () => {
  it('leaves the test name in place, so the next drain runs the gate and the scaffold list keeps it', async () => {
    await drainAll([executor]);
    expect(collectDeferred()[0].testName).toBe('VSLootTest');
    expect(listPlannedTests().map((p) => p.testName)).toEqual(['VSLootTest']);
    await drainAll([executor]);
    expect(executor.run).toHaveBeenCalledTimes(2);
    const reason = store.get(key('items', 'a', 'g'))!.reason!;
    expect(reason).toContain('no automation test registered');
    expect(reason.split('VSLootTest').length - 1).toBe(2); // the detail and the name once, not once per drain
  });

  it('is not re-run on every worker tick', async () => {
    startDrainWorker({ intervalMs: 999_999, cooldownMs: 10_000 });
    await runDrainTick(1_000);
    await runDrainTick(2_000);
    expect(executor.run).toHaveBeenCalledTimes(1);
    await runDrainTick(12_000);
    expect(executor.run).toHaveBeenCalledTimes(2);
    stopDrainWorker();
  });
});

describe('rows that lost the prefix before this rule', () => {
  it.each([
    ['VSFooTest: no test matched the requested name (planned, not registered in UE) — planned — scaffold available (POST /api/ue-test-scaffold)', 'VSFooTest'],
    ['PoF.Topic.Config: no automation test registered (planned, not in UE)', 'PoF.Topic.Config'],
    ['VSFooTest: not reached - the editor crashed (fatal error in the log) before this test ran (interrupted boot, resumed when budget allows)', 'VSFooTest'],
    ['visual hud: auto-judge unavailable (no key) — frame captured for review (C:/a.png)', null],
    ['malformed reason', null],
  ])('%s', (reason, name) => {
    expect(parseTestName(reason)).toBe(name);
  });
});
