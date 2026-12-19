import { describe, expect, it } from 'vitest';
import { buildProbeScene, checkCapture, emptyBatch, probeDestroyStep } from '@pof-std/engine-render3d';
import { createCpuExecutor } from '../src/index.ts';

async function ready() {
  const ex = createCpuExecutor();
  const s = buildProbeScene();
  expect((await ex.init({ api: 'cpu', width: 256, height: 256 })).ok).toBe(true);
  expect((await ex.applyResources(s.resources)).ok).toBe(true);
  return { ex, s };
}

describe('cpu reference executor', () => {
  it('draws the probe scene exactly', async () => {
    const { ex, s } = await ready();
    expect(ex.applyWorld(s.world)).toEqual({ ok: true, revision: 1 });
    expect(checkCapture(await ex.capture(s.frame), s.samples)).toEqual([]);
    expect(ex.stats()).toMatchObject({
      instances: 104, triangles: 208, drawCalls: 4, skippedInstances: 0, appliedRevision: 1, appliedResourceSeq: 1,
    });
    expect(ex.stats().resourceBytes.meshCpu).toBeGreaterThan(0);
    expect('meshGpu' in ex.stats().resourceBytes).toBe(false);
  });

  it('reports itself as the cpu reference', async () => {
    const init = await createCpuExecutor().init({ api: 'cpu', width: 8, height: 8 });
    expect(init).toEqual({
      ok: true,
      info: {
        executor: 'cpu', api: 'cpu', adapter: 'cpu-reference',
        features: ['opaque-triangles', 'flat-color', 'no-transparency', 'no-near-clip', 'boundary-v1-drawing'],
        textureTargets: ['rgba8'], maxTextureSize: 8192,
      },
    });
  });

  it('reflects a destroy in the next capture', async () => {
    const { ex, s } = await ready();
    ex.applyWorld(s.world);
    const step = probeDestroyStep(s);
    expect(ex.applyWorld(step.world)).toEqual({ ok: true, revision: 2 });
    expect(checkCapture(await ex.capture(s.frame), step.samples)).toEqual([]);
  });

  it('draws every live instance when the frame has no draw list', async () => {
    const { ex, s } = await ready();
    ex.applyWorld(s.world);
    const { draw: _draw, ...open } = s.frame;
    expect(checkCapture(await ex.capture(open), s.samples)).toEqual([]);
    expect(ex.stats().instances).toBe(104);
    const one = { ...s.frame, draw: { handles: s.frame.draw!.handles.slice(0, 1), lods: new Uint8Array(1) } };
    await ex.capture(one);
    expect(ex.stats()).toMatchObject({ instances: 1, triangles: 2, drawCalls: 1 });
  });

  it('refuses any api but cpu, stays uninitialised after it, and refuses a resource seq gap', async () => {
    const ex = createCpuExecutor();
    const bad = await ex.init({ api: 'webgl2', width: 256, height: 256 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.reason).toBe('api-unavailable');
    const s = buildProbeScene();
    await expect(ex.applyResources({ ...s.resources, seq: 2 })).rejects.toThrow('executor is not initialised');
    expect((await ex.init({ api: 'cpu', width: 256, height: 256 })).ok).toBe(true);
    const gap = await ex.applyResources({ ...s.resources, seq: 2 });
    expect(gap.ok).toBe(false);
    if (!gap.ok) expect(gap.reason).toBe('seq-gap');
  });

  it('answers unknown-id for releasing an id it does not hold, and releases held ones', async () => {
    const { ex } = await ready();
    const unknown = await ex.applyResources({ seq: 2, commands: [{ op: 'release', kind: 'mesh', id: 77 }] });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.reason).toBe('unknown-id');
    expect(ex.stats().appliedResourceSeq).toBe(1);
    expect(ex.stats().resourceBytes.meshCpu).toBe(72); // the probe quad: 12 positions and 6 indices
    expect(await ex.applyResources({ seq: 2, commands: [{ op: 'release', kind: 'material', id: 4 }] })).toEqual({ ok: true, seq: 2 });
    expect(ex.stats().resourceBytes.meshCpu).toBe(72); // a material holds no mesh bytes
    expect(await ex.applyResources({ seq: 3, commands: [{ op: 'release', kind: 'mesh', id: 1 }] })).toEqual({ ok: true, seq: 3 });
    expect(ex.stats().resourceBytes.meshCpu).toBe(0);
  });

  it('skips an instance whose mesh is not present and counts it', async () => {
    const { ex, s } = await ready();
    ex.applyWorld(s.world);
    const extra = emptyBatch(2);
    extra.create = {
      handles: new Uint32Array([200]), entityIds: new Uint32Array([999]), meshes: new Uint32Array([99]),
      materials: new Uint32Array([1]), parts: new Uint32Array(1), boundsRadii: new Float32Array([1]), transforms: s.world.create.transforms.slice(0, 16),
    };
    expect(ex.applyWorld(extra)).toEqual({ ok: true, revision: 2 });
    const frame = { ...s.frame, draw: { handles: new Uint32Array([...s.frame.draw!.handles, 200]), lods: new Uint8Array(105) } };
    expect(checkCapture(await ex.capture(frame), s.samples)).toEqual([]);
    expect(ex.stats()).toMatchObject({ skippedInstances: 1, instances: 104 });
  });
});
