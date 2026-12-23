/**
 * A drained gate is the one thing that can make an entity `verified`, so the route that writes the
 * verdict re-derives the lifecycle, as every sweep and submit does. Both drain writers left the
 * stored row at its pre-drain state until something else happened to sync it.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({ drainAll: vi.fn(), settle: vi.fn(), sync: vi.fn() }));
vi.mock('@/lib/test-gate-runner', async (orig) => ({
  ...(await orig<typeof import('@/lib/test-gate-runner')>()), drainAll: m.drainAll, buildExecutors: () => [],
}));
vi.mock('@/lib/test-gate-runner/settleFromTest', () => ({ settleGatesFromTestRun: m.settle }));
vi.mock('@/lib/catalog/acceptance/regrade', async (orig) => ({
  ...(await orig<typeof import('@/lib/catalog/acceptance/regrade')>()), realArtifactIO: { syncLifecycle: m.sync },
}));

import { POST as drainPOST } from '@/app/api/pipeline-artifacts/drain/route';
import { POST as settlePOST } from '@/app/api/pipeline-artifacts/drain/settle-test/route';
import { __resetLeases } from '@/lib/test-gate-runner/drain-lease';

const post = (h: (r: NextRequest) => Promise<Response>, body: unknown) => h(new NextRequest('http://localhost/api/x', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));
const gate = (entityId: string, step: string) => ({ catalogId: 'items', entityId, step });

beforeEach(() => { __resetLeases(); m.sync.mockReset(); m.drainAll.mockReset(); m.settle.mockReset(); });

describe('a drained verdict reaches the stored lifecycle', () => {
  it('drain syncs each entity it wrote once, and none it skipped', async () => {
    m.drainAll.mockResolvedValue({ ran: 3, passed: 3, failed: 0, skipped: 1, results: [
      { job: gate('sword', 'A'), verdict: { status: 'pass' } }, { job: gate('sword', 'B'), verdict: { status: 'pass' } },
      { job: gate('axe', 'A'), verdict: { status: 'fail' } }, { job: gate('bow', 'A'), skipped: 'no executor' },
    ] });
    expect((await post(drainPOST, { catalogId: 'items' })).status).toBe(200);
    expect(m.sync.mock.calls).toEqual([['items', 'sword'], ['items', 'axe']]);
  });

  it('settle-test syncs the gates it settled, and nothing for a pending run', async () => {
    m.settle.mockReturnValue({ gates: [{ ...gate('sword', 'A'), status: 'pass' }, { ...gate('axe', 'A'), status: null }] });
    expect((await post(settlePOST, { testName: 'T', result: {} })).status).toBe(200);
    expect(m.sync.mock.calls).toEqual([['items', 'sword']]);
  });

  it('a sync that throws does not lose the drain result', async () => {
    m.sync.mockImplementation(() => { throw new Error('db busy'); });
    m.drainAll.mockResolvedValue({ ran: 1, passed: 1, failed: 0, skipped: 0, results: [{ job: gate('sword', 'A'), verdict: { status: 'pass' } }] });
    const res = await post(drainPOST, {});
    expect(res.status).toBe(200);
    expect((await res.json()).data.passed).toBe(1);
  });
});
