import { it, expect } from 'vitest';
import { jointPosition, worldJoints, type Vec3 } from '@pof-std/engine-motion';
import { playback, rig, score } from '../src/rollScore.ts';
import { Ground } from '../src/liveGround.ts';
import { startStride } from '../src/liveStride.ts';
import { clock, launch, mirror, path } from '../src/liveRoll.ts';
import { rollFilter } from '../src/liveFilter.ts';

const ground = new Ground([]);
const action = playback(Array.from({ length: 101 }, (_, i) => score(i)));

it('uses entry momentum in a reversal, completing the intended distance in all directions', () => {
  for (const speed of [2.5, 3.5, 4.5]) for (let dir = -4; dir < 4; dir++) {
    const t = { x: 0.3, z: 120, yaw: Math.PI, speed };
    const aim = t.yaw + dir * Math.PI / 4;
    const at = path(t,aim);
    expect(at(1).z).toBeLessThan(t.z);
    const target = 3.25 * (0.6 + 0.4*speed/3.5);
    expect(at(50).x).toBeCloseTo(t.x + Math.sin(aim)*target, 7);
    expect(at(50).z).toBeCloseTo(t.z + Math.cos(aim)*target, 7);
    expect(at(55).yaw).toBeCloseTo(aim, 7);
  }
});

it('exchanges the leading limbs with an anatomical reflection', () => {
  const pose = action.pose(46);
  pose.root.position = [0,0,0];
  const a = jointPosition(worldJoints(pose,rig),'hand.r');
  mirror(pose);
  const b = jointPosition(worldJoints(pose,rig),'hand.l');
  expect(a[0]).toBeCloseTo(-b[0],5);
  expect(a[1]).toBeCloseTo(b[1],5);
  expect(a[2]).toBeCloseTo(b[2],5);
});

it('pivots about the chosen support at takeoff after the turn and pose filtering', () => {
  const t = { x:0, z:0, speed:3.3, yaw:0 };
  const leads = new Set<string>();
  for (const aim of [0,1.7,Math.PI]) for (const phase of [0.07,0.43,1.13,1.55]) {
    const roll = launch(rig,ground,t,startStride(rig,ground,t,phase),aim);
    leads.add(roll.lead);
    const predict = rollFilter(action,rig,ground,roll);
    const samples: Vec3[] = [];
    for (roll.age = 1; roll.age <= 18; roll.age++) {
      const pose = predict();
      const age = clock(roll);
      if (age >= 10 && age <= 12) {
        samples.push(jointPosition(worldJoints(pose,rig),`toe.${roll.lead}`));
      }
    }
    expect(samples.length).toBeGreaterThan(1);
    for (const p of samples) {
      expect(Math.hypot(p[0]-samples[0][0],p[2]-samples[0][2])).toBeLessThan(0.005);
      expect(p[1]).toBeLessThan(0.04);
    }
  }
  expect(leads.size).toBe(2);
});
