import {
  CHAINS, JOINT_NAMES, jointPosition, worldJoints, type Chain, type Pose, type Quat,
  type RigInstance, type Vec3,
} from '@pof-std/engine-motion';
import { type playback } from './rollScore.ts';
import { type Ground } from './liveGround.ts';
import { shoe } from './liveStride.ts';
import { at, ease, mix, mix3, projectLimb } from './liveLimb.ts';
import { clock, duration, plantLeg, plantTime, rolling, type Roll } from './liveRoll.ts';

/** Average the neighbourhood on the same quaternion hemisphere. */
function mean(sources: ArrayLike<number>[], weights: number[], offset: number, ref: ArrayLike<number>): Quat {
  const x = ref[offset], y = ref[offset+1], z = ref[offset+2], w = ref[offset+3];
  let a = 0, b = 0, c = 0, d = 0;
  for (let j = 0; j < sources.length; j++) {
    const s = sources[j];
    const rx = s[offset], ry = s[offset+1], rz = s[offset+2], rw = s[offset+3];
    const k = x*rx + y*ry + z*rz + w*rw < 0 ? -weights[j] : weights[j];
    a += k*rx; b += k*ry; c += k*rz; d += k*rw;
  }
  const len = Math.hypot(a,b,c,d);
  return [a/len,b/len,c/len,d/len];
}

const chains: Chain[] = ['arm.l','arm.r','leg.l','leg.r'];

function sample(rig: RigInstance, pose: Pose) {
  return { pose, world:worldJoints(pose,rig) };
}
type Sample = ReturnType<typeof sample>;

/** Centre a short filter on the current tick. The look-ahead consists
 * solely of the roll's own pose plan for its chosen path. Impulses and
 * button responses are applied live after this operation. */
export function rollFilter(action: ReturnType<typeof playback>, rig: RigInstance, world: Ground, roll: Roll) {
  const cache: Sample[] = [];
  const radius = 5;
  let planned = 0;
  return function predict() {
    const u = roll.age;
    const age = clock(roll);
    while (planned < Math.min(u+radius,duration+roll.gather)) {
      roll.age = ++planned;
      cache[planned] = sample(rig,rolling(action,rig,world,roll.along(planned),roll));
    }
    roll.age = u;
    const { pose: current } = cache[u];
    const amount = ease(0,7,u) * ease(duration,duration-5,age);
    if (!amount) return { root:current.root, local:current.local.slice() };
    const window: Sample[] = [];
    let sum = 0;
    const weights: number[] = [];
    const entering = ease(20,10,age);
    const sigma = mix(1.05, 1.45 + 0.11*Math.abs(roll.turn), entering);
    for (let i = Math.max(1,u-radius); i <= planned; i++) {
      const w = Math.exp(-0.5*((i-u)/sigma)**2);
      sum += w;
      weights.push(w);
      window.push(cache[i]);
    }
    let position: Vec3 = [0,0,0];
    for (let i = 0; i < weights.length; i++) {
      weights[i] = weights[i]/sum*amount + (window[i] === cache[u] ? 1-amount : 0);
      for (let k = 0; k < 3; k++) position[k] += weights[i]*window[i].pose.root.position[k];
    }
    const rotation = mean(window.map(s=>s.pose.root.rotation),weights,0,current.root.rotation);
    const local = new Float32Array(current.local.length);
    const values = window.map(s=>s.pose.local);
    for (let i = 0; i < JOINT_NAMES.length; i++) local.set(mean(values,weights,4*i,current.local),4*i);
    const pose = { root:{ position, rotation }, local };
    // A chain of smoothed rotations alone can still whip an extremity
    // around. Project its end onto the smoothed world path as well.
    const fk = worldJoints(pose,rig);
    for (const chain of chains) {
      const { end } = CHAINS[chain];
      const goal: Vec3 = [0,0,0];
      for (let i = 0; i < weights.length; i++) {
        const p = jointPosition(window[i].world,end);
        for (let k=0;k<3;k++) goal[k] += weights[i]*p[k];
      }
      const target = at(fk,end);
      target.position = mix3(target.position,goal,chain.startsWith('arm') ? 0.8*entering : 0.84);
      projectLimb(pose,rig,fk,chain,target);
    }
    if (age < 18) {
      const touch = plantTime(roll);
      const a = 0.68*ease(roll.retain ? 3 : 8,14,age);
      const locked = ease(touch-1,touch+2,age)*ease(15,12,age);
      const target = shoe(rig,roll.takeoff,a);
      target.position[1] += 0.126*ease(11.5,17,age);
      plantLeg(pose,rig,roll.lead,target,-a,locked);
    }
    return pose;
  };
}
