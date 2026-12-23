/**
 * The drain route refuses a scope key it cannot parse instead of running a WIDER drain than the
 * request named. Its siblings share `parseDrainFilter` but dropped the key: a worker started with
 * `entityId: 42` drained the whole catalog on a timer, settle-test wrote a verdict to every
 * entity waiting on the test, and the evidence audit answered for both tiers.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { start, settle } = vi.hoisted(() => ({
  start: vi.fn((cfg: unknown) => ({ running: true, cfg })),
  settle: vi.fn((..._a: unknown[]) => ({ gates: [] })),
}));
vi.mock('@/lib/test-gate-runner', async (orig) => ({
  ...(await orig<typeof import('@/lib/test-gate-runner')>()), startDrainWorker: start,
}));
vi.mock('@/lib/test-gate-runner/settleFromTest', () => ({ settleGatesFromTestRun: settle }));
vi.mock('@/lib/pipeline-artifacts-db', async (orig) => ({
  ...(await orig<typeof import('@/lib/pipeline-artifacts-db')>()), listArtifacts: () => [],
}));

import { POST as workerPOST } from '@/app/api/pipeline-artifacts/drain/worker/route';
import { POST as settlePOST } from '@/app/api/pipeline-artifacts/drain/settle-test/route';
import { GET as evidenceGET } from '@/app/api/pipeline-artifacts/drain/evidence/route';

const post = (h: (r: NextRequest) => Promise<Response>, body: unknown) => h(new NextRequest('http://localhost/api/x', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));
const BAD: [string, Record<string, unknown>][] = [
  ['entityId', { catalogId: 'items', entityId: 42 }],
  ['entityId', { catalogId: 'items', entityId: '' }],
  ['catalogId', { catalogId: ['items'] }],
  ['tier', { catalogId: 'items', tier: 'l3' }],
  ['entityIds', { catalogId: 'items', entityIds: [] }],
];

beforeEach(() => { start.mockClear(); settle.mockClear(); });

describe('a sent scope key never widens a drain sibling', () => {
  it.each(BAD)('worker start refuses an unparsed %s', async (key, scope) => {
    const res = await post(workerPOST, { action: 'start', ...scope });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain(key);
    expect(start).not.toHaveBeenCalled();
  });

  it.each([{ port: 'abc' }, { port: -1 }, { port: 1.5 }])('worker start refuses %o', async (opt) => {
    expect((await post(workerPOST, { action: 'start', ...opt })).status).toBe(400);
    expect(start).not.toHaveBeenCalled();
  });

  it.each(BAD)('settle-test refuses an unparsed %s', async (key, scope) => {
    const res = await post(settlePOST, { testName: 'T', result: {}, ...scope });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain(key);
    expect(settle).not.toHaveBeenCalled();
  });

  it.each(['tier=l3', 'tier=', 'entityId='])('the evidence audit refuses ?%s', async (qs) => {
    const res = await evidenceGET(new NextRequest(`http://localhost/api/x?catalogId=items&${qs}`));
    expect(res.status).toBe(400);
  });

  it('valid and absent scopes still pass', async () => {
    expect((await post(workerPOST, { action: 'start', catalogId: 'items', port: 30040 })).status).toBe(200);
    expect((await post(workerPOST, { action: 'start' })).status).toBe(200);
    expect((await post(settlePOST, { testName: 'T', result: {}, catalogId: 'items', entityId: 'sword' })).status).toBe(200);
    expect((await evidenceGET(new NextRequest('http://localhost/api/x?catalogId=items&tier=L3'))).status).toBe(200);
  });
});
