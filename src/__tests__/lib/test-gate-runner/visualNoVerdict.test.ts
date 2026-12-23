import { describe, it, expect, vi } from 'vitest';
import { makeVisualExecutor } from '@/lib/test-gate-runner/visualExecutor';
import type { GateJob } from '@/lib/test-gate-runner/types';

const job: GateJob = { catalogId: 'items', entityId: 'a', step: 'Visual', tier: 'L4' };
const run = (fetchImpl: unknown) =>
  makeVisualExecutor({ appOrigin: 'http://localhost', fetchImpl: fetchImpl as typeof fetch, screenshotResolver: async () => 'C:/shot.png' }).run(job);

describe('a visual judge that did not judge', () => {
  it('leaves the gate deferred when the answer holds no verdict', async () => {
    const v = await run(vi.fn(async () => new Response(JSON.stringify({ success: true, data: { notes: 'hm' } }), { status: 200 })));
    expect(v).toMatchObject({ status: 'deferred', screenshot: 'C:/shot.png' });
  });

  it('keeps the frame when the judge cannot be reached', async () => {
    const v = await run(vi.fn(async () => { throw new Error('ECONNREFUSED'); })).catch((e: Error) => ({ status: `threw ${e.message}` }));
    expect(v).toMatchObject({ status: 'deferred', screenshot: 'C:/shot.png', detail: expect.stringContaining('ECONNREFUSED') });
  });
});
