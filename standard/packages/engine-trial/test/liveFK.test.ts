import { expect, it } from 'vitest';
import { worldJoints } from '@pof-std/engine-motion';
import { forward, workspace } from '../src/liveFK.ts';
import { yaw } from '../src/liveLimb.ts';
import { poseAt, rig, score } from '../src/rollScore.ts';

it('matches the reference joint transforms across a moving and turning roll', () => {
  const out = workspace();
  let worst = 0;
  for (let t=0;t<=100;t++) {
    const pose = poseAt(t,score(t));
    pose.root.position[2] += 297;
    pose.root.rotation = yaw(0.13*t);
    const ref = worldJoints(pose,rig);
    expect(forward(pose,rig,out)).toBe(out);
    for (const name of ['rotations','positions'] as const) {
      for (let i=0;i<ref[name].length;i++) {
        worst = Math.max(worst,Math.abs(ref[name][i]-out[name][i]));
      }
    }
  }
  expect(worst).toBeLessThan(1e-10);
});
