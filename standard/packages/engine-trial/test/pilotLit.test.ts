/**
 * The runtime's lighting decisions on the cooked pilot world (phase 3 Task 9), only with `POF_TRIAL_WORLD=1` and when
 * `pilot-r2` exists beside the control world. The runtime settles at three of the pilot's anchors (the square, a street,
 * the river bank) at player height with a look set; the coverage verifier finds nothing in the unlit frame but the
 * terrain holes of cells the pilot does not cook (the root river fallback is live and required), the lit frame passes the frame rules, its shadow caster list is not empty, water never casts,
 * and a camera moved by a millimetre, less than a texel, keeps the same list while the map's centre stays put. With
 * `POF_TRIAL_FIGURES=<file>` it writes each pose's casters by kind, planes and encoded frame size there as JSON.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CatalogShard } from '@pof-std/contracts';
import { ROW_PART, encodeFrame, frameViolation } from '@pof-std/engine-render3d';
import type { CameraPose } from '@pof-std/engine-stream';
import { LEVELS_V1, shardCounts } from '@pof-std/engine-world';
import { verifyCoverage } from '../src/coverage.ts';
import { openReferenceWorld, referenceRig, withGround } from '../src/references.ts';
import { REFERENCE_SIZE } from '../src/views.ts';

const ENABLED = process.env.POF_TRIAL_WORLD === '1';
const PILOT = join(process.env.POOF_TRIAL_WORLD_DIR || 'C:/Users/kazda/kiro/poof-trial-world', 'pilot-r2');
const ANCHORS = ['square-centre', 'street-1-mid', 'river-bank-1'] as const;
const EYE = 1.7;

describe('the pilot world lit: the runtime plans light and shadow at three anchors', () => {
  it('settles with a look set; coverage holds, the shadow list is not empty, water never casts, and a sub-texel move keeps the list', async (ctx) => {
    if (!ENABLED) ctx.skip('reads the cooked pilot world: set POF_TRIAL_WORLD=1 to run it');
    if (!existsSync(join(PILOT, 'world.json'))) ctx.skip(`the pilot world is not cooked at ${PILOT}`);
    const w = await openReferenceWorld(PILOT);
    const teleports = new Map(w.world.teleports.map((t) => [t.id, t]));
    const poses = await withGround(w, (ground) => ANCHORS.map((id): CameraPose => {
      const t = teleports.get(id);
      if (!t) throw new Error(`the pilot world has no anchor ${id}`);
      return { x: t.x, y: ground(t.x, t.z) + EYE, z: t.z, yaw: t.yaw, pitch: -0.12, fovY: 1, near: 0.1, far: 2000 };
    }));
    const policy = LEVELS_V1;
    const rig = await referenceRig(w, policy, 'bc7');
    const shards = w.shardLoader();
    const n = shardCounts(w.world.grid);
    const all: CatalogShard[] = [];
    for (let sz = 0; sz < n.z; sz++) for (let sx = 0; sx < n.x; sx++) all.push(await shards.load(sx, sz));
    const meshSlots = new Map<string, string>();
    for (const s of [w.catalog, ...all]) for (const r of s.resources) if (r.kind === 'mesh') meshSlots.set(r.sha256, r.slots.join(','));
    const figures: Record<string, unknown> = {};
    try {
      for (const [k, pose] of poses.entries()) {
        const id = ANCHORS[k];
        rig.runtime.setLighting(undefined);
        rig.runtime.setCamera(pose);
        expect((await rig.runtime.settle()).settled, id).toBe(true);
        const unlit = rig.runtime.frame(REFERENCE_SIZE);
        expect(rig.executor.render(unlit).drawn).toBe(true);
        const es = rig.executor.stats();
        const problems = verifyCoverage({
          world: w.world, catalog: w.catalog, shards: all, trace: rig.runtime.trace(), frame: unlit, culled: true,
          radii: { detailCells: policy.detailRadiusCells, cellShards: policy.cellRadiusShards, coarseShards: policy.coarseRadiusShards },
          stats: { instances: es.instances, skippedInstances: es.skippedInstances, ignoredHandles: es.ignoredHandles },
        });
        // The pilot cooks terrain only inside its region, so cells outside it have none: those holes are the cook's, not the runtime's.
        expect(problems.filter((p) => p.rule !== 'terrain-hole'), id).toEqual([]);
        expect(rig.runtime.trace().instances.filter((i) => i.kind === 'root-placement').length, `${id}: the river fallback`).toBe(w.catalog.root.placements.length);

        rig.runtime.setLighting({ look: 'realistic-v1' });
        const lit = rig.runtime.frame(REFERENCE_SIZE);
        expect(frameViolation(lit, { maxTextureSize: 8192 }), id).toBeUndefined();
        const trace = rig.runtime.trace();
        const shadow = trace.lighting!.shadow!;
        expect(shadow.casters.length, id).toBeGreaterThan(0);
        const byHandle = new Map(trace.instances.map((i) => [i.handle, i]));
        const kinds: Record<string, number> = {};
        for (const c of shadow.casters) {
          const i = byHandle.get(c.handle)!;
          let kind: string;
          if (i.kind === 'terrain') {
            // Skirted cell terrain casts through its surface part only.
            expect(c.part, `${id}: ${i.level} terrain`).toBe(i.level === 'cell-coarse' || i.level === 'cell-detail' ? 1 : ROW_PART);
            kind = `terrain ${i.level}`;
          } else {
            const slots = meshSlots.get(i.meshSha) ?? '?';
            expect(slots, `${id}: a water row casts`).not.toBe('water');
            kind = slots;
          }
          kinds[kind] = (kinds[kind] ?? 0) + 1;
        }
        // A millimetre either way along x: at least one of the two keeps the snapped centre, and with it the list.
        let kept = 0;
        for (const dx of [0.001, -0.001]) {
          rig.runtime.setCamera({ ...pose, x: pose.x + dx });
          await rig.runtime.settle();
          const moved = rig.runtime.trace().lighting!.shadow!;
          if (moved.centre.every((v, a) => v === shadow.centre[a])) {
            expect(moved.casters, id).toEqual(shadow.casters);
            expect([moved.near, moved.far]).toEqual([shadow.near, shadow.far]);
            kept++;
          }
        }
        expect(kept, id).toBeGreaterThan(0);
        figures[id] = {
          pose, casters: shadow.casters.length, kinds, near: shadow.near, far: shadow.far, ground: shadow.ground, centre: shadow.centre,
          encodedBytes: { lit: encodeFrame(lit).byteLength, unlit: encodeFrame(unlit).byteLength }, colourList: lit.draw!.handles.length,
        };
      }
    } finally {
      await rig.close();
    }
    if (process.env.POF_TRIAL_FIGURES) writeFileSync(process.env.POF_TRIAL_FIGURES, JSON.stringify(figures, null, 2));
  }, 600_000);
});
