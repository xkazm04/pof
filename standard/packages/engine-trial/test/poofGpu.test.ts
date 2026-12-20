/**
 * Poof's own renderer on WebGPU, run through the probe harness in installed Chrome on the machine's GPU. It needs
 * a real GPU and opens a visible Chrome window for a few seconds, so it runs only with `POF_TRIAL_GPU=1`;
 * otherwise it is skipped with the reason shown.
 */
import { describe, expect, it } from 'vitest';
import { runMatrix } from '../src/matrix.ts';
import { NEEDS_SHADOW_MAP, expectAllChecks } from './checks.ts';

const ENABLED = process.env.POF_TRIAL_GPU === '1';

describe('engine-exec-poof on WebGPU (installed Chrome, real GPU)', () => {
  it('poof on WebGPU passes the probe in installed Chrome', async ({ skip }) => {
    if (!ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    const r = await runMatrix({ browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['poof'], headed: true });
    expect(r.cells).toHaveLength(1);
    // Lit drawing without a shadow map (phase 3 Task 10a): the cell fails on the two shadow steps alone, which refuse a frame
    // with a shadow block by name until part 10b draws the map.
    expect(r.cells[0]).toMatchObject({ api: 'webgpu', executor: 'poof', status: 'fail', failures: [] });
    expect(r.cells[0].detail).toMatch(/^conformance: shadow: .*shadow block.*part 10b.*; shadow-part: .*shadow block.*part 10b/);
    expect(r.cells[0].info).toMatchObject({ executor: 'poof', api: 'webgpu' });
    expect(r.cells[0].info!.adapter).not.toBe('');
    // The harness reads stats after the destroy step: 104 instances drawn at revision 1, 103 in the last pass.
    expect(r.cells[0].stats).toMatchObject({
      instances: 103, triangles: 206, skippedInstances: 0, appliedRevision: 2, appliedResourceSeq: 1,
    });
    expect(r.cells[0].stats!.drawCalls).toBe(3); // one per (mesh, material) group: materials 2, 3 and 4 after the destroy step
    // The probe quad as it arrived (4 pms1 vertices of 24 bytes, 6 u16 indices), no texture, 128 instances of 88 bytes, the world at the default capacity, the 256x256 capture targets.
    expect(r.cells[0].stats!.resourceBytes).toMatchObject({
      meshGpu: 96 + 12, meshCpu: 0, textureGpu: 0, textureCpu: 0, instanceGpu: 128 * 88, instanceCpu: 128 * 88, worldCpu: 16384 * 94, captureTargetsGpu: 256 * 256 * 12,
      presentTargetsGpu: 256 * 256 * 4, // render's depth32float buffer, at the viewport size
    });
    expectAllChecks(r.cells[0], NEEDS_SHADOW_MAP);
  }, 180_000);
});
