/**
 * PlayCanvas Engine behind the render boundary, run through the probe harness. WebGL2 runs in headless Chromium
 * on SwiftShader (no GPU, no window). WebGPU needs a real GPU and opens a visible Chrome window for a few seconds,
 * so it runs only with `POF_TRIAL_GPU=1`; otherwise it is skipped with the reason shown.
 */
import { describe, expect, it } from 'vitest';
import { runMatrix } from '../src/matrix.ts';

const GPU_ENABLED = process.env.POF_TRIAL_GPU === '1';

/** The harness reads stats after the destroy step: 104 instances drawn at revision 1, 103 in the last pass. */
const AFTER_DESTROY = { instances: 103, triangles: 206, skippedInstances: 0, appliedRevision: 2, appliedResourceSeq: 1 };

describe('engine-exec-playcanvas', () => {
  it('playcanvas on WebGL2 passes the probe in headless Chromium', async () => {
    const r = await runMatrix({ browsers: ['chromium-swiftshader'], apis: ['webgl2'], executors: ['playcanvas'] });
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ api: 'webgl2', executor: 'playcanvas', status: 'pass', failures: [] });
    expect(r.cells[0].info).toMatchObject({ executor: 'playcanvas', api: 'webgl2' });
    expect(r.cells[0].info!.features).toContain('playcanvas@2.25.0');
    expect(r.cells[0].info!.adapter).not.toBe('');
    expect(r.cells[0].stats).toMatchObject(AFTER_DESTROY);
    expect(r.cells[0].stats!.drawCalls).toBeLessThanOrEqual(8); // instanced by mesh and material, not 103 draws
    expect(r.cells[0].stats!.drawCalls).toBeGreaterThan(0);
    expect(r.cells[0].stats!.resourceBytes.gpu).toBeGreaterThan(0);
    expect(r.cells[0].stats!.resourceBytes.cpu).toBeGreaterThan(0); // PlayCanvas keeps CPU copies of its buffers
  }, 120_000);

  it('playcanvas on WebGPU passes the probe in installed Chrome', async ({ skip }) => {
    if (!GPU_ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    const r = await runMatrix({ browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['playcanvas'], headed: true });
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ api: 'webgpu', executor: 'playcanvas', status: 'pass', failures: [] });
    expect(r.cells[0].info).toMatchObject({ executor: 'playcanvas', api: 'webgpu' });
    expect(r.cells[0].info!.features).toContain('playcanvas@2.25.0');
    expect(r.cells[0].info!.adapter).not.toBe('');
    expect(r.cells[0].stats).toMatchObject(AFTER_DESTROY);
    expect(r.cells[0].stats!.drawCalls).toBeLessThanOrEqual(8);
    expect(r.cells[0].stats!.drawCalls).toBeGreaterThan(0);
    expect(r.cells[0].stats!.resourceBytes.gpu).toBeGreaterThan(0);
    expect(r.cells[0].stats!.resourceBytes.cpu).toBeGreaterThan(0);
  }, 180_000);
});
