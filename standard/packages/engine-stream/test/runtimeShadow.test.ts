/**
 * The runtime's shadow block and its trace (phase 3 Task 9, rulings 6 and 7): with a look set, every frame carries a
 * shadow block planned from the live rows (unless shadows are off), terrain casts through its surface part, water never
 * casts, a placement casts at its detail LOD, the camera's frustum plays no part, and the trace names what was decided.
 */
import { describe, expect, it } from 'vitest';
import { ROW_PART, frameViolation } from '@pof-std/engine-render3d';
import { LOOKS, lookHash } from '@pof-std/engine-materials';
import type { InstanceRecord } from '../src/index.ts';
import { poseAt, rig, rootedWorld, synthetic } from './runtimeWorld.ts';

const VIEW = { width: 32, height: 32 };

describe('the runtime plans a shadow map for every lit frame', () => {
  it('a block the frame rules accept, terrain casting through its surface part only, placements at their detail LOD, wherever the camera looks', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw, { deterministic: true });
    // A narrow view, looking along +x: most of the map's volume is outside it.
    runtime.setCamera(poseAt(sw, 3, 3, { yaw: Math.PI / 2, fovY: 0.3, pitch: -0.3 }));
    await runtime.settle();
    runtime.setLighting({ look: 'realistic-v1' });
    const f = runtime.frame(VIEW);
    expect(f.shadow).toBeDefined();
    expect(frameViolation(f, { maxTextureSize: 8192 })).toBeUndefined();
    const s = f.shadow!;
    expect(s.draw.handles.length).toBeGreaterThan(0);
    const byHandle = new Map(runtime.trace().instances.map((i) => [i.handle, i]));
    const colour = new Set(f.draw!.handles);
    const all = runtime.frame(VIEW, { cull: false });
    const colourLod = new Map(Array.from(all.draw!.handles, (h, k) => [h, all.draw!.lods[k]]));
    let outsideView = 0;
    let coarsePlacements = 0;
    s.draw.handles.forEach((h, k) => {
      const i = byHandle.get(h)!;
      if (!colour.has(h)) outsideView++;
      if (i.kind === 'terrain') {
        // A cell's terrain is skirted (policy skirt 4 m): it casts through part 1, its surface; shard and root pieces through their own.
        const skirted = i.level === 'cell-coarse' || i.level === 'cell-detail';
        expect(s.draw.parts[k], `${i.level} (${i.x}, ${i.z})`).toBe(skirted ? 1 : ROW_PART);
      } else {
        expect(s.draw.parts[k]).toBe(ROW_PART);
        // The synthetic world's placements are lod 1 coarse and lod 0 detail: every caster draws lod 0.
        expect(s.draw.lods[k]).toBe(0);
        if (colourLod.get(h) === 1) coarsePlacements++;
      }
    });
    expect(outsideView).toBeGreaterThan(0);
    // Some casters are placements of coarse cells, drawn at lod 1 in colour and cast at lod 0.
    expect(coarsePlacements).toBeGreaterThan(0);
    // The colour list is the unlit one.
    runtime.setLighting(undefined);
    expect(Array.from(runtime.frame(VIEW).draw!.handles)).toEqual(Array.from(f.draw!.handles));
  });

  it('water never casts, even inside the map', async () => {
    const sw = await rootedWorld();
    const { runtime } = await rig(sw, { deterministic: true });
    runtime.setCamera(poseAt(sw, 4, 3));
    await runtime.settle();
    runtime.setLighting({ look: 'stylised-v1' });
    const f = runtime.frame(VIEW);
    const water = runtime.trace().instances.filter((i) => i.kind === 'root-placement').map((i) => i.handle);
    expect(water).toHaveLength(2);
    // The river (x 54..74, z 64..66) is in the map's region: it is a receiver, never a caster.
    expect(Array.from(f.shadow!.draw.handles).some((h) => water.includes(h))).toBe(false);
  });

  it('shadows off: lighting without a shadow block', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw, { deterministic: true });
    runtime.setCamera(poseAt(sw, 2, 2));
    await runtime.settle();
    runtime.setLighting({ look: 'realistic-v1', shadows: false });
    const f = runtime.frame(VIEW);
    expect(f.lighting).toBeDefined();
    expect(f.shadow).toBeUndefined();
    expect(runtime.trace().lighting).toEqual({ look: 'realistic-v1', lookHash: lookHash(LOOKS['realistic-v1']) });
  });

  it('the trace names the look, its hash and the frame\'s caster list; the same step plans the same block every time', async () => {
    const sw = await synthetic();
    const { runtime } = await rig(sw, { deterministic: true });
    runtime.setCamera(poseAt(sw, 5, 2));
    await runtime.settle();
    expect(runtime.trace().lighting).toBeUndefined();
    runtime.setLighting({ look: 'stylised-v1' });
    const a = runtime.frame(VIEW);
    const b = runtime.frame(VIEW);
    expect(b.shadow).toEqual(a.shadow);
    const t = runtime.trace().lighting!;
    expect(t.look).toBe('stylised-v1');
    expect(t.lookHash).toBe(lookHash(LOOKS['stylised-v1']));
    const s = a.shadow!;
    expect(t.shadow!.casters).toEqual(Array.from(s.draw.handles, (handle, k) => ({ handle, lod: s.draw.lods[k], part: s.draw.parts[k] })));
    expect(t.shadow!.near).toBeGreaterThan(t.shadow!.far);
    // Every caster is a live row of the trace.
    const live = new Set(runtime.trace().instances.map((i: InstanceRecord) => i.handle));
    for (const c of t.shadow!.casters) expect(live.has(c.handle)).toBe(true);
  });
});
