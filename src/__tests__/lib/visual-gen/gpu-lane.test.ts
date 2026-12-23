// @vitest-environment node
/** One graphics card, one local generation at a time: the next one waits, says so, and gets its turn. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ProcessOutcome } from '@/lib/visual-gen/local-process';

const h = vi.hoisted(() => ({
  running: 0, peak: 0, started: [] as string[],
  end: [] as { ok: (o: ProcessOutcome) => void; fail: (e: Error) => void }[],
}));
vi.mock('@/lib/visual-gen/local-process', async (orig) => ({
  ...(await orig<typeof import('@/lib/visual-gen/local-process')>()),
  runLocalProcess: vi.fn((cmd: string) => {
    h.running++; h.peak = Math.max(h.peak, h.running); h.started.push(cmd);
    return new Promise<ProcessOutcome>((resolve, reject) => h.end.push({
      ok: (o) => { h.running--; resolve(o); }, fail: (e) => { h.running--; reject(e); },
    }));
  }),
}));

import { runTriposr } from '@/lib/visual-gen/triposr-runner';
import { runHunyuan } from '@/lib/visual-gen/hunyuan-runner';
import { runTrellis } from '@/lib/visual-gen/trellis-runner';
import { runSkintokens } from '@/lib/visual-gen/skintokens-runner';
import { runArdy } from '@/lib/visual-gen/ardy-runner';
import { startTriposrJob, getTriposrJob } from '@/lib/visual-gen/triposr-job-store';
import { startHunyuanJob, getHunyuanJob } from '@/lib/visual-gen/hunyuan-job-store';

const deps = {
  fileExists: () => true,
  env: {
    POF_TRIPOSR_ROOT: 'C:/tsr', POF_HUNYUAN_ROOT: 'C:/hy', POF_HUNYUAN_VENV: 'C:/hy/py.exe',
    POF_TRELLIS_ROOT: 'C:/t2', POF_TRELLIS_VENV: 'C:/t2/py.exe', POF_SKINTOKENS_ROOT: 'C:/sk', POF_ARDY_ROOT: 'C:/ardy',
  },
};
const io = { imagePath: 'C:/in.png', outputPath: 'C:/out.glb' };
const FAILED: ProcessOutcome = { stdout: '', code: 1 };
const settle = () => new Promise((r) => setTimeout(r, 5));
beforeEach(() => { h.running = 0; h.peak = 0; h.started = []; h.end = []; });

describe('local generations on one graphics card', () => {
  it('never run two at once, whichever generator asked, and all of them finish', async () => {
    const all = Promise.all([
      runTriposr(io, deps), runHunyuan(io, deps), runTrellis(io, deps),
      runSkintokens({ meshPath: 'C:/m.glb', outputPath: 'C:/r.glb', mode: 'rig', maxAttempts: 1 } as never, deps),
      runArdy({ prompt: 'walk', outputStem: 'C:/w' } as never, deps),
    ]);
    for (let ended = 0; ended < 5; ended++) {
      await vi.waitFor(() => expect(h.end.length).toBeGreaterThan(ended));
      await settle();
      h.end[ended].ok(FAILED);
    }
    expect((await all).map((r) => r.ok)).toEqual([false, false, false, false, false]);
    expect(h.peak).toBe(1);
    expect(h.started).toHaveLength(5);
  });

  it('a run that is killed, or throws, frees the card for the next one', async () => {
    const first = runTriposr(io, deps);
    const second = runHunyuan(io, deps).catch((e: Error) => e.message);
    const third = runTrellis(io, deps);
    await settle();
    expect(h.started).toHaveLength(1);
    h.end[0].ok({ stdout: '', code: null, timedOut: true });
    expect((await first).error).toMatch(/timed out after 5 min/);
    await vi.waitFor(() => expect(h.started).toHaveLength(2));
    h.end[1].fail(new Error('spawn seam broke'));
    expect(await second).toBe('spawn seam broke');
    await vi.waitFor(() => expect(h.started).toHaveLength(3));
    h.end[2].ok(FAILED);
    await third;
  });

  it('a run whose job fails at the moment its turn comes frees the card too', async () => {
    const first = runTriposr(io, deps);
    const second = runHunyuan(io, { ...deps, onWaiting: (waiting) => { if (!waiting) throw new Error('job is gone'); } }).catch((e: Error) => e.message);
    const third = runTrellis(io, deps);
    await settle();
    h.end[0].ok(FAILED);
    await first;
    expect(await second).toBe('job is gone');
    await vi.waitFor(() => expect(h.started).toHaveLength(2), { timeout: 2_000 });
    h.end[1].ok(FAILED);
    await third;
  });

  it('a rigging run the caller allowed onto the CPU does not wait for the card', async () => {
    const gpu = runTriposr(io, deps);
    const cpu = runSkintokens({ meshPath: 'C:/m.glb', outputPath: 'C:/r.glb', mode: 'rig', device: 'cpu', allowCpu: true, maxAttempts: 1 } as never, deps);
    await vi.waitFor(() => expect(h.started).toHaveLength(2));
    h.end[0].ok(FAILED); h.end[1].ok(FAILED);
    await Promise.all([gpu, cpu]);
  });

  it('the time a run waited is not part of its generation time', async () => {
    const first = runTriposr(io, deps);
    const second = runHunyuan(io, deps);
    await new Promise((r) => setTimeout(r, 300));
    h.end[0].ok(FAILED);
    await first;
    await vi.waitFor(() => expect(h.started).toHaveLength(2));
    h.end[1].ok(FAILED);
    expect((await second).durationMs).toBeLessThan(200);
  });
});

describe('a waiting job says that it waits', () => {
  it('until its turn comes', async () => {
    const critic = async () => ({ ok: true }) as never;
    const a = startTriposrJob(io, (spec, hooks) => runTriposr(spec, { ...deps, ...hooks }), critic);
    const b = startHunyuanJob(io, (spec, hooks) => runHunyuan(spec, { ...deps, ...hooks }), critic);
    await settle();
    expect(getTriposrJob(a)).not.toHaveProperty('waiting');
    expect(getHunyuanJob(b)).toMatchObject({ status: 'running', waiting: expect.stringMatching(/^Waiting for the graphics card/) });
    h.end[0].ok(FAILED);
    await vi.waitFor(() => expect(h.started).toHaveLength(2));
    expect(getHunyuanJob(b)?.status).toBe('running');
    expect(getHunyuanJob(b)).not.toHaveProperty('waiting');
    h.end[1].ok(FAILED);
    await vi.waitFor(() => expect(getHunyuanJob(b)?.status).toBe('error'));
  });
});
