import { describe, it, expect, vi } from 'vitest';

const deleteCaptureFor = vi.hoisted(() => vi.fn());
vi.mock('@/lib/ue-experiment/capture-store', async (orig) => ({ ...(await orig<object>()), deleteCaptureFor }));
import { deleteExperimentRun, saveExperimentRun } from '@/lib/ue-experiment/experiment-db';

describe('deleting a run that is not in the history', () => {
  it('answers false and leaves its picture, which may belong to a run still going', () => {
    expect(deleteExperimentRun('exp-still-running')).toBe(false);
    expect(deleteCaptureFor).not.toHaveBeenCalled();
  });

  it('still takes the picture of a run it did delete', () => {
    saveExperimentRun({ id: 'exp-saved', createdAt: '2026-01-01T00:00:00.000Z', spec: { python: 'x' }, result: { ok: true, logs: [], markers: {}, durationMs: 1, binary: 'b', args: [] } });
    expect(deleteExperimentRun('exp-saved')).toBe(true);
    expect(deleteCaptureFor).toHaveBeenCalledWith('exp-saved');
  });
});
