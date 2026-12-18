/**
 * Poof's own renderer on WebGL2, run through the probe harness in headless Chromium on SwiftShader only
 * (no GPU, no visible window).
 */
import { describe, expect, it } from 'vitest';
import { runMatrix } from '../src/matrix.ts';

describe('engine-exec-poof on WebGL2 (headless Chromium, SwiftShader)', () => {
  it('poof on WebGL2 passes the probe in headless Chromium', async () => {
    const r = await runMatrix({ browsers: ['chromium-swiftshader'], apis: ['webgl2'], executors: ['poof'] });
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ api: 'webgl2', executor: 'poof', status: 'pass', failures: [] });
    expect(r.cells[0].info).toMatchObject({ executor: 'poof', api: 'webgl2' });
    expect(r.cells[0].info!.adapter).not.toBe('');
    // The harness reads stats after the destroy step: 104 instances drawn at revision 1, 103 in the last pass.
    expect(r.cells[0].stats).toMatchObject({
      instances: 103, triangles: 206, skippedInstances: 0, appliedRevision: 2, appliedResourceSeq: 1,
    });
    expect(r.cells[0].stats!.drawCalls).toBeLessThanOrEqual(8); // instanced by mesh and material, not 103 draws
    expect(r.cells[0].stats!.resourceBytes.libraryGpu).toBeGreaterThan(0);
  }, 120_000);
});
