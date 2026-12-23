/**
 * The dev server re-evaluates a route module when its code changes. The batch review kept its
 * one-at-a-time state in module variables, so a reload forgot a running batch: it could no longer
 * be polled or stopped, and a second start spawned the same modules again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { resolveDispatchModelChoice } from '@/lib/model-policy';
import { NextRequest } from 'next/server';

const startExecution = vi.fn<(...args: unknown[]) => string>(() => 'exec-1');
vi.mock('@/lib/claude-terminal/cli-service', () => ({ startExecution: (...args: unknown[]) => startExecution(...args) }));
// A run that ends only when it is aborted.
vi.mock('@/lib/claude-terminal/run-settle', () => ({
  settleExecution: (_id: string, o: { signal: AbortSignal }) => new Promise((resolve) => {
    o.signal.addEventListener('abort', () => resolve({ ok: false, error: { reason: 'cancelled', message: 'stopped' } }));
  }),
}));
vi.mock('@/lib/cli-task', () => ({
  TaskFactory: { featureReview: () => ({}) }, buildTaskPrompt: () => 'prompt', resolveCallback: async () => ({ success: true }),
}));

const load = async () => { vi.resetModules(); return import('@/app/api/feature-matrix/batch-review/route'); };
const post = (body: unknown) => new NextRequest('http://localhost/api/feature-matrix/batch-review', { method: 'POST', body: JSON.stringify(body) });

beforeEach(() => { delete (globalThis as { __pofBatchReview?: unknown }).__pofBatchReview; startExecution.mockClear(); });

describe('a batch review across a reload of its route', () => {
  it('is still listed, still blocks a second start, and can still be stopped', async () => {
    const before = await load();
    expect((await before.POST(post({ projectPath: 'C:/p', moduleIds: ['arpg-combat'] }))).status).toBe(200);
    expect(startExecution).toHaveBeenCalledTimes(1);
    // The model policy picks the model, as for the review of one feature.
    expect(startExecution.mock.calls[0][4]).toMatchObject(resolveDispatchModelChoice({ taskType: 'feature-review' }));
    expect(startExecution.mock.calls[0][4]).toHaveProperty('model');

    const after = await load();
    expect((await (await after.GET()).json()).data.batch?.status).toBe('running');
    expect((await after.POST(post({ projectPath: 'C:/p', moduleIds: ['arpg-combat'] }))).status).toBe(409);
    expect(startExecution).toHaveBeenCalledTimes(1);

    expect((await after.POST(post({ action: 'abort' }))).status).toBe(200);
    await vi.waitFor(async () => expect((await (await after.GET()).json()).data.batch.status).toBe('aborted'));
  });
});
