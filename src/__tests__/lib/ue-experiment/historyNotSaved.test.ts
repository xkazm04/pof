import { describe, it, expect, vi } from 'vitest';

const warn = vi.hoisted(() => vi.fn());
vi.mock('@/lib/logger', () => ({ logger: { warn, info: vi.fn(), debug: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/ue-experiment/experiment-db', () => ({ saveExperimentRun: () => { throw new Error('database is locked'); } }));
import { getExperimentJob, startExperimentJob } from '@/lib/ue-experiment/job-store';

describe('a finished run that could not be saved to the history', () => {
  it('still finishes, and the log says it was not saved', async () => {
    const id = startExperimentJob({ python: 'x' }, undefined, async () => ({ ok: true, logs: [], markers: {}, durationMs: 1, binary: 'b', args: [] }));
    await vi.waitFor(() => expect(getExperimentJob(id)?.status).toBe('done'));
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`${id}.*database is locked`)));
  });
});
