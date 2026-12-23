// @vitest-environment node
/**
 * POST /api/pipeline-artifacts/drain-python holds the drain lease while it runs: its modules
 * execute on the one live editor thread, so two overlapping POSTs ran every module twice. The
 * dry run takes it too, because `apply: false` still dispatches the modules.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { drainAll } = vi.hoisted(() => ({ drainAll: vi.fn<(f: unknown, d: unknown, o: unknown) => Promise<{ results: never[] }>>() }));
vi.mock('@/lib/catalog/pipelines/registry.generated', () => ({}));
vi.mock('@/lib/catalog/acceptance/pythonDrain', () => ({ drainPythonAll: drainAll, readDispatch: () => null, hasResult: () => false }));

import { POST } from '@/app/api/pipeline-artifacts/drain-python/route';
import { __resetLeases, acquireLeases, getLeaseState } from '@/lib/test-gate-runner/drain-lease';

const post = (body: unknown) => POST(new NextRequest('http://localhost/api/pipeline-artifacts/drain-python', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));

beforeEach(() => { __resetLeases(); drainAll.mockReset(); drainAll.mockResolvedValue({ results: [] }); });

describe('POST drain-python: one run at a time', () => {
  it('a second POST during a run is 409 and dispatches nothing', async () => {
    let finish = (): void => {};
    drainAll.mockImplementationOnce(() => new Promise((r) => { finish = () => r({ results: [] }); }));
    const running = post({ catalogId: 'player-movement' });
    await vi.waitFor(() => expect(drainAll).toHaveBeenCalledTimes(1));
    const second = await post({ catalogId: 'player-movement', apply: false });
    expect(second.status).toBe(409);
    expect(drainAll).toHaveBeenCalledTimes(1);
    finish();
    expect((await running).status).toBe(200);
    expect(getLeaseState().held).toBe(false);
  });

  it('is refused while a gate drain holds the editor', async () => {
    acquireLeases(['*|*']);
    expect((await post({ catalogId: 'player-movement' })).status).toBe(409);
    expect(drainAll).not.toHaveBeenCalled();
  });

  it('releases the lease when the run throws', async () => {
    drainAll.mockRejectedValueOnce(new Error('bridge gone'));
    expect((await post({})).status).toBe(500);
    expect(getLeaseState().held).toBe(false);
  });
});
