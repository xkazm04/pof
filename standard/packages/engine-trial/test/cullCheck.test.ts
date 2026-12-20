/**
 * The culling check (`src/cullCheck.ts`, finding S2-I1) on the mini world. The references, the executors and the
 * coverage verifier all draw the planner's culled list, so the check captures every pose a second time with every live
 * instance and requires the two captures to be identical. The second test reproduces the gap it closes: a visible
 * placement dropped from the draw list (as a wrong cull would drop it) is accepted by the coverage verifier and caught
 * by the comparison of the two captures.
 */
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LEVELS_V1 } from '@pof-std/engine-world';
import { verifyCoverage } from '../src/coverage.ts';
import { captureDifference, runCullCheck } from '../src/cullCheck.ts';
import { CULL_CHECK_FORMAT } from '../src/phase2Report.ts';
import { openReferenceWorld, referencePoses, referenceRig, withGround } from '../src/references.ts';
import { CAMERA, REFERENCE_SIZE, type NamedView } from '../src/views.ts';

const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const lens = { fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far };

/** Two in-grid poses of the mini world (the twelve outdoor views do not fit in 64 m): an eye at the spawn, and a look across from a corner. */
async function miniViews(): Promise<NamedView[]> {
  const w = await openReferenceWorld(MINI);
  return withGround(w, (ground) => [
    { id: 'mini-spawn-eye', pose: { x: w.world.spawn.x, y: ground(w.world.spawn.x, w.world.spawn.z) + CAMERA.eyeHeight, z: w.world.spawn.z, yaw: w.world.spawn.yaw, pitch: 0, ...lens } },
    { id: 'mini-corner-eye', pose: { x: 4, y: ground(4, 4) + CAMERA.eyeHeight, z: 4, yaw: Math.PI / 4, pitch: 0, ...lens } },
  ]);
}

describe('captureDifference', () => {
  const capture = (ids: number[], depth: number[]) => ({ entityIds: Uint32Array.from(ids), depth: Float32Array.from(depth) });

  it('answers undefined for identical captures, and compares depth by its bits', () => {
    expect(captureDifference(capture([0, 7, 7, 0], [1, 0.5, 0.5, 1]), capture([0, 7, 7, 0], [1, 0.5, 0.5, 1]), 2)).toBeUndefined();
    // NaN equals itself bit for bit: two captures that both hold it are identical.
    expect(captureDifference(capture([1], [NaN]), capture([1], [NaN]), 1)).toBeUndefined();
  });

  it('names the first differing pixel, what differs there, and how many pixels differ', () => {
    // A culled instance that would have covered two pixels: the culled capture shows what was behind it.
    const d = captureDifference(capture([0, 7, 0, 0], [1, 0.5, 1, 1]), capture([0, 7, 9, 9], [1, 0.5, 0.25, 0.25]), 2);
    expect(d).toEqual({ x: 0, y: 1, what: 'entity id', culled: 0, unculled: 9, differingPixels: 2 });
    const depthOnly = captureDifference(capture([3, 3], [0.5, 0.5]), capture([3, 3], [0.5, 0.4999999701976776]), 2);
    expect(depthOnly).toMatchObject({ x: 1, y: 0, what: 'depth', differingPixels: 1 });
  });
});

describe('the culling check on the mini world', () => {
  it('captures every pose culled and unculled, finds them identical, and counts what the culling left out', async () => {
    const w = await openReferenceWorld(MINI);
    const views = await miniViews();
    const route = await referencePoses(w, 'route');
    const lines: string[] = [];
    const r = await runCullCheck({ worldDir: MINI, poses: { views, route }, log: (s) => lines.push(s), now: () => new Date('2026-12-20T00:00:00.000Z') });
    expect(r).toMatchObject({
      format: CULL_CHECK_FORMAT, date: '2026-12-20T00:00:00.000Z', catalogSha256: w.catalogSha256, policy: LEVELS_V1.id, size: { width: 320, height: 180 },
      poses: views.length + route.length, views: 2, routePoses: route.length, equal: true,
    });
    expect('firstDifference' in r).toBe(false);
    expect(lines).toHaveLength(r.poses);
    expect(lines.every((l) => l.includes('identical'))).toBe(true);
    // The check judged something: at an eye-level pose the frustum leaves part of the world out.
    expect(r.culledInstances).toBeGreaterThan(0);
    expect(r.posesWithCulling).toBeGreaterThan(0);
  }, 60_000);

  it('a visible placement left out of the draw list passes the coverage verifier and is caught by the two captures', async () => {
    const w = await openReferenceWorld(MINI);
    const [view] = await miniViews();
    const rig = await referenceRig(w, LEVELS_V1, 'bc7');
    try {
      const shot = await rig.shoot(view.id, view.pose);
      const seen = new Set(shot.capture.entityIds);
      const listed = new Set(shot.frame.draw!.handles);
      // A placement that is in the culled list and covers pixels of the capture.
      const victim = shot.trace.instances.find((i) => i.kind !== 'terrain' && listed.has(i.handle) && seen.has(i.entity));
      expect(victim).toBeDefined();
      const gone = new Set(shot.trace.instances.filter((i) => i.entity === victim!.entity).map((i) => i.handle));
      // What a wrong cull would plan: the same frame without that placement, every one of its slots (a placement is culled whole).
      const keep = [...shot.frame.draw!.handles].map((h, i) => ({ h, lod: shot.frame.draw!.lods[i] })).filter((x) => !gone.has(x.h));
      const wrong = { ...shot.frame, draw: { handles: Uint32Array.from(keep, (x) => x.h), lods: Uint8Array.from(keep, (x) => x.lod) } };
      const wrongCapture = await rig.executor.capture(wrong);
      const es = rig.executor.stats();
      const shards = await Promise.all(w.catalog.shards.map((s) => w.shardLoader().load(s.x, s.z)));
      // The lie: the coverage verifier accepts any whole placement the culled list leaves out, visible or not.
      const coverage = verifyCoverage({
        world: w.world, catalog: w.catalog, shards, trace: shot.trace, frame: wrong, culled: true,
        radii: { detailCells: LEVELS_V1.detailRadiusCells, cellShards: LEVELS_V1.cellRadiusShards, coarseShards: LEVELS_V1.coarseRadiusShards },
        stats: { instances: es.instances, skippedInstances: es.skippedInstances, ignoredHandles: es.ignoredHandles },
      });
      expect(coverage).toEqual([]);
      // The check: the capture without it differs from the capture with every live instance.
      const all = await rig.executor.capture(rig.runtime.frame(REFERENCE_SIZE, { cull: false }));
      const d = captureDifference(wrongCapture, all, REFERENCE_SIZE.width);
      expect(d).toBeDefined();
      expect(d!.differingPixels).toBeGreaterThan(0);
      // And the honest culled capture is still identical to the unculled one.
      expect(captureDifference(shot.capture, all, REFERENCE_SIZE.width)).toBeUndefined();
    } finally {
      await rig.close();
    }
  }, 60_000);
});
