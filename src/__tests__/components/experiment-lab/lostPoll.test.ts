/** A status read that is lost is not a failed run: the editor works on. */
import { describe, it, expect, vi } from 'vitest';
import { MAX_LOST_POLLS, runExperimentJob } from '@/components/experiment-lab/client';

const res = (data: unknown) => ({ json: async () => ({ success: true, data }) }) as unknown as Response;
const spec = { python: 'x' };
const opts = (fetchImpl: ReturnType<typeof vi.fn>) => ({ fetchImpl: fetchImpl as unknown as typeof fetch, pollMs: 0, maxPolls: 10 });

describe('runExperimentJob over a flaky connection', () => {
  it('waits out one lost read and returns the result', async () => {
    const result = { ok: true, logs: [], markers: {}, durationMs: 1 };
    const f = vi.fn()
      .mockResolvedValueOnce(res({ jobId: 'e1' }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(res({ status: 'done', result }));
    await expect(runExperimentJob(spec, opts(f))).resolves.toEqual({ jobId: 'e1', result });
  });

  it('gives up after several in a row and says the run may still be going', async () => {
    const f = vi.fn().mockResolvedValueOnce(res({ jobId: 'e1' })).mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(runExperimentJob(spec, opts(f))).rejects.toThrow(/may still be running/);
    expect(f).toHaveBeenCalledTimes(1 + MAX_LOST_POLLS);
  });
});
