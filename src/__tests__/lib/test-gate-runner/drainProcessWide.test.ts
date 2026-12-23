/** The boot hook and the routes are separate bundles: each loads its own copy of these modules. */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('@/lib/pipeline-artifacts-db', () => ({ getArtifact: () => null, listDeferredArtifacts: () => [], upsertArtifact: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

async function bundle() {
  vi.resetModules();
  return { lease: await import('@/lib/test-gate-runner/drain-lease'), worker: await import('@/lib/test-gate-runner/worker') };
}
afterEach(() => { vi.useRealTimers(); });

describe('two copies of the drain modules in one process', () => {
  it('see one lease', async () => {
    const a = await bundle();
    const b = await bundle();
    expect(a.lease.acquireLeases(['items|a']).ok).toBe(true);
    expect(b.lease.acquireLeases(['*|*'])).toEqual({ ok: false, conflict: 'items|a' });
    a.lease.__resetLeases();
  });

  it('see one worker, and either can stop it', async () => {
    vi.useFakeTimers();
    const a = await bundle();
    const b = await bundle();
    a.worker.startDrainWorker({ intervalMs: 999_999, origin: 'autostart' });
    expect(b.worker.getWorkerStatus()).toMatchObject({ running: true, origin: 'autostart' });
    b.worker.stopDrainWorker();
    expect(vi.getTimerCount()).toBe(0);
    expect(a.worker.getWorkerStatus().running).toBe(false);
  });
});
