import { forward } from './liveFK.ts';
import {
  CHAINS, JOINT_NAMES, jointPosition, type Chain, type Pose, type Quat,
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
  return { pose, world:forward(pose,rig) };
}
type Sample = ReturnType<typeof sample>;

// Match the last two live poses at the edge of a press. Each row gives
// the solution for one tick over a short horizon. Minimise squared pose
// error plus a penalty on squared second differences. Factor once for
// all joints and actors, independent of the body and the action.
function entrance(horizon: number, penalty: number) {
  const size = horizon+2;
  const system = Array.from({ length:horizon }, (_,i) => {
    const row = new Float64Array(size);
    row[i+2] = 1;
    return row;
  });
  const stencil = [1,-2,1];
  for (let i=0;i<horizon;i++) for (let a=0;a<3;a++) for (let b=0;b<3;b++) {
    if (i+a >= 2) system[i+a-2][i+b] += penalty*stencil[a]*stencil[b];
  }
  const weights = system.map((row,i) => {
    const rhs = new Float64Array(size);
    rhs[0] = -row[0];
    rhs[1] = -row[1];
    rhs[i+2] = 1;
    return rhs;
  });
  for (let i=0;i<horizon;i++) {
    const pivot = system[i][i+2];
    for (let j=0;j<size;j++) {
      system[i][j] /= pivot;
      weights[i][j] /= pivot;
    }
    for (let m=0;m<horizon;m++) {
      if (m === i) continue;
      const factor = system[m][i+2];
      for (let j=0;j<size;j++) {
        system[m][j] -= system[i][j]*factor;
        weights[m][j] -= weights[i][j]*factor;
      }
    }
  }
  return weights;
}

const horizon = 11;
const startWeights = entrance(horizon,11);

/** Centre a short filter on the current tick. The look-ahead consists
 * solely of the roll's own pose plan for its chosen path. Impulses and
 * button responses are applied live after this operation. */
export function rollFilter(
  action: ReturnType<typeof playback>, rig: RigInstance, world: Ground,
  roll: Roll, previous?: Pose, last?: Pose,
) {
  const cache: Sample[] = [];
  const before = sample(rig,previous ?? last ?? roll.initial);
  cache[0] = sample(rig,last ?? roll.initial);
  const radius = 5;
  let planned = 0;
  return function predict() {
    const u = roll.age;
    const age = clock(roll);
    while (planned < Math.min(Math.max(horizon,u+radius),duration+roll.gather)) {
      roll.age = ++planned;
      cache[planned] = sample(rig,rolling(action,rig,world,roll.along(planned),roll));
    }
    roll.age = u;
    const { pose: current } = cache[u];
    const amount = ease(duration,duration-5,age);
    if (!amount) return { root:current.root, local:current.local.slice() };
    const window: Sample[] = [];
    let sum = 0;
    const weights: number[] = [];
    const entering = ease(20,10,age);
    const catchWeight = ease(31,39,age)*ease(57,49,age);
    const sigma = mix(1.38+0.25*catchWeight, 2.15 + 0.03*Math.abs(roll.turn), entering);
    const enter = ease(10,3,u);
    for (let i=enter>0 ? -1 : u-radius; i<=planned; i++) {
      const w = Math.abs(i-u)>radius ? 0 : Math.exp(-0.5*((i-u)/sigma)**2);
      sum += w;
      weights.push(w);
      window.push(i === -1 ? before : cache[i]);
    }
    const position: Vec3 = [0,0,0];
    for (let i = 0; i < weights.length; i++) {
      const w = weights[i]/sum*amount + (window[i] === cache[u] ? 1-amount : 0);
      weights[i] = enter > 0 ? mix(w,startWeights[u-1][i] ?? 0,enter) : w;
      for (let k = 0; k < 3; k++) position[k] += weights[i]*window[i].pose.root.position[k];
    }
    const rotation = mean(window.map(s=>s.pose.root.rotation),weights,0,current.root.rotation);
    const local = new Float32Array(current.local.length);
    const values = window.map(s=>s.pose.local);
    for (let i = 0; i < JOINT_NAMES.length; i++) local.set(mean(values,weights,4*i,current.local),4*i);
    const pose = { root:{ position, rotation }, local };
    // A chain of smoothed rotations alone can still whip an extremity
    // around. Project its end onto the smoothed world path as well.
    const fk = forward(pose,rig);
    for (const chain of chains) {
      const { end } = CHAINS[chain];
      const goal: Vec3 = [0,0,0];
      for (let i = 0; i < weights.length; i++) {
        const p = jointPosition(window[i].world,end);
        for (let k=0;k<3;k++) goal[k] += weights[i]*p[k];
      }
      const target = at(fk,end);
      target.position = mix3(target.position,goal,chain.startsWith('arm') ? 0.97*entering : 0.84 - 0.74*catchWeight);
      projectLimb(pose,rig,fk,chain,target);
    }
    if (age < 18) {
      const touch = plantTime(roll);
      const a = 0.68*ease(roll.retain ? 3 : 8,14,age);
      // A foot retained from the jog is already farther behind the
      // hip. Release it sooner to keep a bend in the knee at speed.
      const fast = roll.retain ? ease(3.35,4.25,roll.travelling.speed) : 0;
      const release = ease(15-fast,12-2*fast,age);
      const locked = ease(touch-1,touch+2,age)*release;
      const target = shoe(rig,roll.takeoff,a);
      target.position[1] += 0.126*ease(11.5,17,age);
      plantLeg(pose,rig,roll.lead,target,-a,locked);
    }
    if (age >= 42 && age < 57) {
      const a = Math.PI/180 * (-12*ease(51,46,age) + 38*ease(52,59,age));
      const target = shoe(rig,roll.landing,a);
      const locked = ease(44,47,age)*ease(57,53,age);
      plantLeg(pose,rig,roll.lead,target,-Math.max(0,a),locked);
    }
    return pose;
  };
}
