/**
 * The runtime's lighting state (phase 3 Task 9, rulings 1 to 3): the caller sets a look and any overrides; what it
 * leaves unset comes from the look, and the sun's direction from the bake. A runtime without a look sends unlit frames;
 * lit drawing needs a revision 2 world.
 */
import { describe, expect, it } from 'vitest';
import { LOOKS, lookHash } from '@pof-std/engine-materials';
import { frameViolation } from '@pof-std/engine-render3d';
import { BAKED_SUN_DIRECTION } from '@pof-std/engine-world';
import { frameLighting, resolveLighting } from '../src/index.ts';
import { poseAt, rig, synthetic } from './runtimeWorld.ts';

describe('frameLighting', () => {
  it('takes every value it is not given from the look, and the sun direction from the bake', () => {
    for (const look of ['realistic-v1', 'stylised-v1'] as const) {
      const p = LOOKS[look].params;
      expect(frameLighting({ look })).toEqual({
        look, lookHash: lookHash(LOOKS[look]), sunDirection: [...BAKED_SUN_DIRECTION], sunRadiance: [...p.sunRadiance], skyZenith: [...p.skyZenith],
        skyHorizon: [...p.skyHorizon], ground: [...p.ground], fogDensity: p.fogDensity, fogHeightFalloff: p.fogHeightFalloff, exposure: p.exposure,
      });
    }
  });

  it('uses the overrides it is given; a sun direction is made a unit vector', () => {
    const l = frameLighting({ look: 'stylised-v1', sunDirection: [0, 2, 0], sunRadiance: [1, 2, 3], skyZenith: [0.1, 0.2, 0.3], skyHorizon: [0.4, 0.5, 0.6], ground: [0.7, 0.8, 0.9], fogDensity: 0.01, fogHeightFalloff: 0.02, exposure: 0.5 });
    expect(l).toMatchObject({ sunDirection: [0, 1, 0], sunRadiance: [1, 2, 3], skyZenith: [0.1, 0.2, 0.3], skyHorizon: [0.4, 0.5, 0.6], ground: [0.7, 0.8, 0.9], fogDensity: 0.01, fogHeightFalloff: 0.02, exposure: 0.5 });
    expect(l.lookHash).toBe(lookHash(LOOKS['stylised-v1']));
  });

  it('refuses an unknown look, a sun direction with no length and a value that is not finite, naming it', () => {
    expect(() => frameLighting({ look: 'cartoon-v1' as 'realistic-v1' })).toThrow(/cartoon-v1/);
    expect(() => frameLighting({ look: 'realistic-v1', sunDirection: [0, 0, 0] })).toThrow(/sunDirection/);
    expect(() => frameLighting({ look: 'realistic-v1', exposure: Number.NaN })).toThrow(/exposure/);
    expect(() => frameLighting({ look: 'realistic-v1', ground: [1, Infinity, 1] })).toThrow(/ground/);
  });

  it('resolveLighting fills the shadow options with their defaults and keeps shadows on unless turned off', () => {
    const r = resolveLighting({ look: 'realistic-v1' });
    expect(r.shadows).toBe(true);
    expect(r.shadow).toMatchObject({ mapSize: 1024, extent: 64, fadeStart: 0.75 });
    expect(resolveLighting({ look: 'realistic-v1', shadows: false }).shadows).toBe(false);
    expect(resolveLighting({ look: 'realistic-v1', shadow: { depthBias: 0.2 } }).shadow.depthBias).toBe(0.2);
  });
});

describe('the runtime and its lighting state', () => {
  it('without a look every frame is unlit; with one every frame carries the look, its hash and the light, and passes the frame rules', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw, { deterministic: true });
    runtime.setCamera(poseAt(sw, 2, 2));
    await runtime.settle();
    const unlit = runtime.frame({ width: 32, height: 32 });
    expect(unlit.lighting).toBeUndefined();
    expect(unlit.shadow).toBeUndefined();
    runtime.setLighting({ look: 'stylised-v1', exposure: 0.4 });
    const lit = runtime.frame({ width: 32, height: 32 });
    expect(lit.lighting).toEqual(frameLighting({ look: 'stylised-v1', exposure: 0.4 }));
    expect(frameViolation(lit, { maxTextureSize: 8192 })).toBeUndefined();
    // The colour list does not depend on the light.
    expect(Array.from(lit.draw!.handles)).toEqual(Array.from(unlit.draw!.handles));
    runtime.setLighting(undefined);
    expect(runtime.frame({ width: 32, height: 32 }).lighting).toBeUndefined();
  });

  it('a look on a revision 1 world is refused at once, naming the world, its revision and the re-cook; unlit it draws', async () => {
    const sw = await synthetic();
    const r1 = { ...sw, catalog: { ...sw.catalog, format: 'pof.catalog/1' } };
    const { runtime } = await rig(r1 as typeof sw, { deterministic: true });
    expect(() => runtime.setLighting({ look: 'realistic-v1' })).toThrow(/world 'synthetic' is catalog revision 1 .*re-cook.*revision 2/);
    runtime.setCamera(poseAt(sw, 2, 2));
    expect((await runtime.settle()).settled).toBe(true);
    expect(runtime.frame({ width: 32, height: 32 }).lighting).toBeUndefined();
  });
});
