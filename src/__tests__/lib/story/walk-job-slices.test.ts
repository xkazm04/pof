import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearWalkJobs, getWalkJob, startWalkJob, WALK_SLICE_MS } from '@/lib/story/walk-jobs';
import { sampleGraph } from '@/lib/story/walker';
import { node, story, link } from './_known';

const short = () => story({ nodes: [node('START', 'entry'), node('E', 'ending')], edges: [link('START', 'E')], endings: ['E'] });

/** Run a job on a clock that moves `perRead` ms each time it is read; returns the job and its progress at every yield. */
async function runJob(perRead: number, samples: number) {
  let clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += perRead));
  const job = startWalkJob(short(), { seed: 1, samples });
  const seen: number[] = [];
  while (getWalkJob(job.id)!.state !== 'done') {
    await new Promise<void>((r) => setImmediate(r));
    const { done } = getWalkJob(job.id)!.progress;
    if (done > (seen.at(-1) ?? 0)) seen.push(done);
  }
  return { job: getWalkJob(job.id)!, seen };
}

afterEach(() => {
  vi.restoreAllMocks();
  clearWalkJobs();
});

describe('a walk job gives the server back by time, not by walk count', () => {
  it('yields after every walk when one walk fills the slice', async () => {
    const { seen } = await runJob(WALK_SLICE_MS, 6);
    expect(seen).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('runs many quick walks in one slice', async () => {
    const { seen } = await runJob(WALK_SLICE_MS / 1000, 300);
    expect(seen).toEqual([300]);
  });

  it('reports exactly what one uninterrupted run reports', async () => {
    const { job } = await runJob(WALK_SLICE_MS, 6);
    expect(job.report).toEqual(sampleGraph(short(), { seed: 1, samples: 6 }));
  });
});
