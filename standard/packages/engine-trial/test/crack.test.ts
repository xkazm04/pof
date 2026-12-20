/**
 * The crack check on the cooked 1 km world (Task 11, rulings 8 and R24), only with `POF_TRIAL_WORLD=1`. A camera in
 * cell (17, 9), 30 m above the ground at the cell's centre, looks at the point 25 m along the edge between cells
 * (19, 9) and (20, 9). At that camera cell the level rule draws (19, 9) in detail and (20, 9) coarse, the boundary an
 * external review measured up to 2.46 m apart.
 *
 * Measured 2026-12-19 (near 0.1 m), pose { x: 48, y: 55.7709, z: -208, yaw: 1.45877, pitch: -0.26088 }:
 * under LEVELS_V1 (skirts 4 m) 1 enclosed pixel in all, 0 of it terrain-only (sky between two placements in cells
 * (19, 11) and (19, 12)); with `skirtMetres: 0` 7 enclosed pixels, 6 of them terrain-only (three cracks along the
 * detail/coarse edges at x 128). So the skirts close the crack, and the check can see one.
 *
 * The same crack, referenced as a review view (`what: 'review'`) of this complete cook, is refused (R24): partiality is the
 * world's (`isPartialCook`: false here, true for the pilot beside it when it is there), not the `what`'s.
 */
import { describe, expect, it } from 'vitest';
import { LEVELS_V1, type LevelPolicy } from '@pof-std/engine-world';
import { holes, terrainHoles } from '../src/compare.ts';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isPartialCook, openReferenceWorld, referenceRig, terrainEntitiesOf, withGround, worldDirFromEnv, writeReferences } from '../src/references.ts';
import { CAMERA } from '../src/views.ts';

const ENABLED = process.env.POF_TRIAL_WORLD === '1';

describe('the crack between detail and coarse terrain on trial-1km', () => {
  it('skirts close it: no terrain hole under LEVELS_V1, terrain holes without skirts', async (ctx) => {
    if (!ENABLED) ctx.skip('reads the cooked 1 km world: set POF_TRIAL_WORLD=1 to run it');
    const w = await openReferenceWorld(worldDirFromEnv());
    const g = w.world.grid;
    const pose = await withGround(w, (ground) => {
      const cx = g.originX + 17 * g.cellSize + g.cellSize / 2;
      const cz = g.originZ + 9 * g.cellSize + g.cellSize / 2;
      const tx = g.originX + 20 * g.cellSize;
      const tz = g.originZ + 9 * g.cellSize + 25;
      const cy = ground(cx, cz) + 30;
      const dx = tx - cx;
      const dz = tz - cz;
      return { x: cx, y: cy, z: cz, yaw: Math.atan2(dx, dz), pitch: Math.atan2(ground(tx, tz) - cy, Math.hypot(dx, dz)), fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far };
    });
    expect(pose.x).toBe(48);
    expect(pose.z).toBe(-208);
    const count = async (policy: LevelPolicy): Promise<{ all: number; terrain: number }> => {
      const rig = await referenceRig(w, policy, 'bc7');
      try {
        const s = await rig.shoot(`crack ${policy.id}`, pose);
        expect(s.trace.cameraCell).toEqual({ x: 17, z: 9 });
        return { all: holes(s.capture), terrain: terrainHoles(s.capture, new Set(terrainEntitiesOf(s.trace))) };
      } finally {
        await rig.close();
      }
    };
    const skirts = await count(LEVELS_V1);
    const bare = await count({ ...LEVELS_V1, id: 'levels-v1-no-skirt', skirtMetres: 0 });
    // The numbers of the comment above, so a change in them shows here.
    expect({ skirts, bare }).toEqual({ skirts: { all: 1, terrain: 0 }, bare: { all: 7, terrain: 6 } });

    // A complete cook under `what: 'review'` still refuses the crack, and the throw leaves no references behind.
    expect(await isPartialCook(w)).toBe(false);
    const noSkirt = { ...LEVELS_V1, id: 'levels-v1-no-skirt-review', skirtMetres: 0 };
    await expect(writeReferences({ worldDir: w.dir, policy: noSkirt, target: 'bc7', what: 'review', poses: [{ id: 'crack-review', pose }] }))
      .rejects.toThrow(/crack-review: the reference capture has 6 terrain-hole pixels/);
    expect(existsSync(join(w.dir, '.refs', noSkirt.id))).toBe(false);
    const pilot = join(dirname(w.dir), 'pilot-r2');
    if (existsSync(join(pilot, 'world.json'))) expect(await isPartialCook(await openReferenceWorld(pilot))).toBe(true);
  }, 300_000);
});
