/**
 * Poof's own renderer on WebGPU, run through the probe harness in installed Chrome on the machine's GPU. It needs
 * a real GPU and opens a visible Chrome window for a few seconds, so it runs only with `POF_TRIAL_GPU=1`;
 * otherwise it is skipped with the reason shown.
 */
import { describe, expect, it } from 'vitest';
import { runMatrix } from '../src/matrix.ts';

const ENABLED = process.env.POF_TRIAL_GPU === '1';

describe('engine-exec-poof on WebGPU (installed Chrome, real GPU)', () => {
  it('poof on WebGPU passes the probe in installed Chrome', async ({ skip }) => {
    if (!ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    const r = await runMatrix({ browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['poof'], headed: true });
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ api: 'webgpu', executor: 'poof', status: 'pass', failures: [] });
    expect(r.cells[0].info).toMatchObject({ executor: 'poof', api: 'webgpu' });
    expect(r.cells[0].info!.adapter).not.toBe('');
    // The harness reads stats after the destroy step: 104 instances drawn at revision 1, 103 in the last pass.
    expect(r.cells[0].stats).toMatchObject({
      instances: 103, triangles: 206, skippedInstances: 0, appliedRevision: 2, appliedResourceSeq: 1,
    });
    expect(r.cells[0].stats!.drawCalls).toBeLessThanOrEqual(8); // instanced by mesh and material, not 103 draws
    expect(r.cells[0].stats!.resourceBytes.libraryGpu).toBeGreaterThan(0);
  }, 180_000);
});
