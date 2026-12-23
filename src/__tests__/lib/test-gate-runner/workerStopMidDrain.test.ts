import { describe, it, expect, vi } from 'vitest';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@/lib/pipeline-artifacts-db', () => ({
  getArtifact: (_c: string, e: string) => rows.get(e) ?? null,
  listDeferredArtifacts: () => [...rows.values()],
  upsertArtifact: (a: PipelineArtifact) => { rows.set(a.entityId, a); return a; },
}));
vi.mock('@/lib/test-gate-runner/settledLifecycle', () => ({ syncSettledLifecycle: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));
const executor = vi.hoisted(() => ({ id: 'fake', tier: 'L3', available: async () => true, run: vi.fn() }));
vi.mock('@/lib/test-gate-runner/executors', () => ({ buildExecutors: () => [executor] }));

import { runDrainTick, startDrainWorker, stopDrainWorker } from '@/lib/test-gate-runner/worker';

describe('stopping the worker while a drain runs', () => {
  it('lets the gate in hand finish and starts no other', async () => {
    for (const e of ['a', 'b', 'c']) {
      rows.set(e, { catalogId: 'items', entityId: e, step: 'g', tier: 'L3', status: 'deferred', data: {}, ueAssets: [], reason: `live-UE runner not yet run: T${e}` });
    }
    executor.run.mockImplementation(async () => {
      stopDrainWorker();
      return { status: 'pass', detail: 'ok', evidence: { kind: 'automation', at: '2026-01-01T00:00:00.000Z', markers: ['ok'] } };
    });
    startDrainWorker({ intervalMs: 999_999 });
    const summary = await runDrainTick(1_000);
    expect(executor.run).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({ ran: 1, passed: 1, skipped: 2 });
    expect((rows.get('c') as PipelineArtifact).status).toBe('deferred');
  });
});
