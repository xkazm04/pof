// @vitest-environment jsdom
/** Following a walk of the story: what a dropped poll, a lost job and leaving the page do. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useStoryWalk } from '@/components/floor/story/play/useStoryWalk';
import { UI_TIMEOUTS } from '@/lib/constants';

const TARGET = { graphId: 'main', project: 'glass-ferry' };
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
const job = (state: string) => reply({ success: true, data: { jobId: 'walk-1', state, progress: { done: 1, total: 40 }, ...(state === 'done' ? { report: {} } : {}) } });
let polls: (() => Response)[] = [], asked = 0;

beforeEach(() => {
  vi.useFakeTimers();
  asked = 0;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return job('queued');
    return polls[Math.min(asked++, polls.length - 1)]();
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const dropped = (): Response => { throw new TypeError('Failed to fetch'); };

async function started() {
  const hook = renderHook(() => useStoryWalk(TARGET));
  await act(async () => { await hook.result.current.start(); });
  return hook;
}
const waits = async (n: number) => { for (let k = 0; k < n; k++) await flush(UI_TIMEOUTS.storyWalkPoll); };

describe('following a walk', () => {
  it('is not ended by one dropped poll', async () => {
    polls = [dropped, () => job('done')];
    const hook = await started();
    await waits(1);
    expect(hook.result.current.phase.kind).toBe('running');
    await waits(1);
    expect(hook.result.current.phase.kind).toBe('done');
  });

  it('is given up after three polls in a row that reach no server', async () => {
    polls = [dropped];
    const hook = await started();
    await waits(6);
    expect(hook.result.current.phase).toEqual({ kind: 'failed', message: 'Failed to fetch' });
    expect(asked).toBe(3);
  });

  it('ends with the reason when the job is gone', async () => {
    polls = [() => reply({ success: false, error: 'walk job walk-1 not found' }, 404)];
    const hook = await started();
    await waits(4);
    expect(hook.result.current.phase).toEqual({ kind: 'failed', message: 'walk job walk-1 not found' });
    expect(asked).toBe(1);
  });

  it('stops asking, and leaves no timer, once the page is left', async () => {
    polls = [() => job('running')];
    const hook = await started();
    await waits(1);
    hook.unmount();
    await waits(10);
    expect(asked).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
