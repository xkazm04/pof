/**
 * The conformance runner (`harness/conformance.ts`) in Node against the CPU reference, and against executors that
 * break one rule each, so the sequence is shown to bite. The browser runs are in `harness.test.ts` and the
 * executor-specific trial tests.
 */
import { describe, expect, it } from 'vitest';
import { createCpuExecutor } from '@pof-std/engine-exec-cpu';
import type { Executor } from '@pof-std/engine-render3d';
import { CONFORMANCE_STEPS, runConformance } from '../harness/conformance.ts';

const INIT = { api: 'cpu', width: 64, height: 64 } as const;
const failed = async (ex: Executor) => (await runConformance(async () => ex, INIT)).filter((s) => !s.ok).map((s) => s.name);

describe('the conformance sequence', () => {
  it('passes every step on the cpu reference, in order', async () => {
    const steps = await runConformance(async () => createCpuExecutor(), INIT);
    expect(steps.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
    expect(steps.filter((s) => !s.ok)).toEqual([]);
    expect(steps.find((s) => s.name === 'bad-resource')?.detail).toMatch(/baseColor.*; .*vertex count/);
  });

  it('fails the step whose rule an executor breaks, and only that one', async () => {
    const lenient = (): Executor => {
      const ex = createCpuExecutor();
      let ready = false;
      return { ...ex, init: async (o) => { const r = await ex.init(o); ready ||= r.ok; return r; }, stats: () => (ready ? ex.stats() : ({} as never)) };
    };
    expect(await failed(lenient())).toEqual(['not-initialised']); // after destroy the real executor throws again

    const reinit = (): Executor => {
      const ex = createCpuExecutor();
      return { ...ex, init: async (o) => { ex.destroy(); return ex.init(o); } };
    };
    expect(await failed(reinit())).toEqual(['second-init']);

    const wraps = (): Executor => {
      const ex = createCpuExecutor();
      return {
        ...ex,
        capture: async (f) => {
          const c = await ex.capture(f);
          for (let p = 0; p < c.color.length; p += 4) c.color[p] = Math.min(255, c.color[p] + 1); // one step off in red
          return c;
        },
      };
    };
    expect(await failed(wraps())).toEqual(['mid-tone']);
  });

  it('records every later step as not run when init fails', async () => {
    const steps = await runConformance(async () => createCpuExecutor(), { ...INIT, api: 'webgl2' });
    expect(steps[0]).toMatchObject({ name: 'not-initialised', ok: true });
    expect(steps.slice(1).every((s) => !s.ok && /^not run: init failed: api-unavailable: /.test(s.detail))).toBe(true);
    expect(steps).toHaveLength(CONFORMANCE_STEPS.length);
  });
});
