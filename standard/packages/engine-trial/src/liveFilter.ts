import { forward } from './liveFK.ts';
import {
  CHAINS, JOINT_NAMES, jointPosition, jointRotation, quatConjugate, quatFromTo, quatMultiply, quatRotate, quatSlerp,
  type Chain, type Pose, type Quat, type RigInstance, type Vec3,
} from '@pof-std/engine-motion';
import { type playback } from './rollScore.ts';
import { type Ground } from './liveGround.ts';
import { riser, shoe } from './liveStride.ts';
import { at, ease, local as rotationOf, minus, mix, mix3, pitch, projectLimb, setLocal, yaw, type Target } from './liveLimb.ts';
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
function entrance(horizon: number, penalty: number, carry = 1) {
  const size = horizon+2;
  const system = Array.from({ length:horizon }, (_,i) => {
    const row = new Float64Array(size);
    row[i+2] = 1;
    return row;
  });
  const stencil = [1,-2,1];
  for (let i=0;i<horizon;i++) for (let a=0;a<3;a++) for (let b=0;b<3;b++) {
    if (i+a >= 2) system[i+a-2][i+b] += penalty*(i<2 ? carry : 1)*stencil[a]*stencil[b];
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

function gentle(a: number, b: number, t: number) {
  const x = Math.min(1,Math.max(0,(t-a)/(b-a)));
  return x*x*x*(10+x*(6*x-15));
}

// Aim the open palm at its support. A ramp can be steeper here than at
// the hips. The dorsal axis in the hand frame includes a small rake so
// the fleshy heel of the palm and the base of the thumb share the load.
function contact(first: boolean, side: number, turn: number, world: Ground, rest: Target) {
  const [x,,z] = rest.position;
  const normal = world.normal(x,z,0.12);
  const pad = quatRotate(rest.rotation,[0,-0.085,0]);
  const surface = world.normal(x+pad[0],z+pad[2],0.105);
  const localUp: Vec3 = [side,0.075,0.1];
  const tilt = quatFromTo(quatRotate(rest.rotation,localUp),surface);
  const aligned = quatMultiply(tilt,rest.rotation);
  const lift = first ? 0.045+0.017*ease(0.7,2.1,Math.abs(turn)) : 0.098;
  return { first, x,z, normal, aligned, lift };
}

// Sweep in over the surface. Keep the trailing hand higher until the
// leading wrist has taken the load, then let it turn out on release.
function brace(
  anchor: ReturnType<typeof contact>, age: number, target: Target, shoulder: Vec3, length: number,
) {
  const { first, x,z, normal, aligned, lift } = anchor;
  const w = first ? gentle(8,19.5,age)*ease(26.1,20.78,age) : gentle(8.5,19.5,age)*gentle(35,25.25,age);
  // As the wrist approaches the shoulder, yield the anchor early.
  // A short lever can turn a small wrist correction into a wide
  // elbow sweep at the end of the plant.
  const dx = x-target.position[0], dz = z-target.position[2];
  const level = -(dx*normal[0]+dz*normal[2])/normal[1];
  const reach = Math.hypot(x-shoulder[0],target.position[1]+level-shoulder[1],z-shoulder[2])/length;
  const unlock = first ? 0 : 0.30*ease(25,29.5,age)*ease(0.55,0.38,reach);
  const hold = w*(1-unlock);
  const climb = level*hold;
  target.position[0] += dx*hold;
  const land = first ? 18 : 19;
  target.position[1] += climb+lift*gentle(9,land-4,age)*gentle(land,land-4,age);
  target.position[2] += dz*hold;
  // Peel one hand away and keep pressure on the other until the
  // shoulder can take the load.
  if (first) target.position[1] += 0.035*ease(18,23,age)*ease(28,23,age)*ease(0.055,0.01,climb);
  else target.position[1] -= 0.031*ease(24.8,27.2,age)*ease(31,27.2,age);
  const turn = first ? ease(26,20,age) : ease(32,23,age);
  target.rotation = quatSlerp(target.rotation,aligned,w*turn);
  // Start yielding before the elbow reaches full extension.
  const d = Math.hypot(...minus(target.position,shoulder))/length;
  const excess = Math.max(0,d-0.947)+Math.max(0,0.082-Math.abs(d-0.947))**2/0.328;
  if (excess>0) target.position = mix3(target.position,shoulder,excess/d*ease(8,11,age)*ease(31,26,age));
}

const horizon = 11;
const wrist = entrance(horizon,26);
const pivotWeights = entrance(horizon,17,1.9);
const turningWrist = entrance(horizon,38,1.24);
const brakingWrist = entrance(horizon,38,1.36);
const startWeights = entrance(horizon,11);
const fallingWeights = entrance(horizon,11,1.32);

/** Centre a short filter on the current tick. The look-ahead consists
 * solely of the roll's own pose plan for its chosen path. Impulses and
 * button responses are applied live after this operation. */
export function rollFilter(
  action: ReturnType<typeof playback>, rig: RigInstance, world: Ground,
  roll: Roll, previous?: Pose, last?: Pose,
) {
  const cache: Sample[] = [];
  const anchors: Partial<Record<Chain,ReturnType<typeof contact>>> = {};
  const before = sample(rig,previous ?? last ?? roll.initial);
  cache[0] = sample(rig,last ?? roll.initial);
  // A trailing hand would take a shortcut through the hip in a fast
  // turn. Carry it around the belt in the incoming pelvis frame.
  const belt = at(cache[0].world,'pelvis');
  const turn = ease(0.52,2.25,Math.abs(roll.turn));
  function clearance(side: 'l' | 'r') {
    const hand = jointPosition(cache[0].world,`hand.${side}`);
    const back = quatRotate(quatConjugate(belt.rotation),minus(hand,belt.position))[2];
    const width = 0.54*rig.measurements.hipWidth*turn*ease(0.13,-0.09,back);
    return quatRotate(belt.rotation,[side==='l' ? width : -width,0,0]);
  }
  const left = clearance('l'), right = clearance('r');
  // Carry the downhill stride through the first two samples.
  const spinning = Math.abs(roll.spin)>0.043;
  // A braking step carries the hand forward with the torso. On a
  // free turn the wrist can follow the new direction a tick sooner.
  const approachWeights = spinning ? (roll.brake ? brakingWrist : turningWrist) : wrist;
  const entranceWeights = spinning ? pivotWeights : roll.descent ? fallingWeights : startWeights;
  const radius = 5;
  // A descent can leave the boot resting on higher ground after
  // the hands have descended. Measure the drop to the incoming support.
  const [x,y,z] = roll.takeoff.position;
  const rock = world.near(x,z,0.28).features.some(f=>f.type==='ellipsoid');
  const next = roll.along(18+roll.gather);
  const fall = y-world.height(next.x,next.z);
  const normal = world.normal(x,z,0.12);
  const ahead = (normal[0]*(next.x-x)+normal[2]*(next.z-z))/normal[1];
  const slope = ease(0.07,0.15,fall)*ease(0.06,0.17,ahead);
  const rise = rock ? ease(0.04,0.12,fall) : roll.brake ? 0.6*roll.descent*ease(0.05,0.14,fall) : 0;
  // When the hip will cross a step before the palms land, bend
  // the knee so the toe pushing off below cannot catch the lip.
  const ledge = roll.retain && roll.nearRiser ? riser(world,x,z,0.5) : undefined;
  let tuck = 0;
  if (ledge && ledge.d>0) {
    const hip = roll.along(14);
    const across = -ledge.sign*(ledge.axis ? hip.z-z : hip.x-x)-ledge.d;
    tuck = 0.245*ease(0.46,0.39,ledge.d)*ease(0.315,0.42,across);
  }
  const still = ease(2.1,0.35,roll.travelling.speed);
  const reachUp = roll.nearRiser ? still*ease(0.06,0.135,roll.swingRise) : 0;
  // Advancing the preview through the hand plant can already cross the
  // next heel strike. Keep the loaded boot on the original tread.
  const trail = roll.lead==='l' ? 'r' : 'l';
  const pivotFoot = roll.entry.feet[trail];
  const swing = ease(2.68,1.89,roll.travelling.speed);
  const pivot = !roll.brake && !roll.retain ? ease(0.4,1.1,Math.abs(roll.unwind)) : 0;
  const soleLock = roll.entry.support===trail ? swing : swing*pivot*ease(1.68,1.43,roll.incoming);
  const waiting = !roll.brake && roll.incoming>1.67 && roll.entry.rest>0.17;
  const [lx,ly,lz] = roll.landing.position;
  const edge = riser(world,lx,lz,0.5);
  const approach = roll.along(44+roll.gather);
  const climb = edge && ly>edge.base+0.07 ? ease(0.43,0.11,-edge.d)*
    ease(-0.02,0.22,edge.d+edge.sign*(edge.axis ? approach.z-lz : approach.x-lx)) : 0;
  const lifted = `shin.${roll.lead}` as const;
  const climbing = jointPosition(cache[0].world,lifted)[1]-jointPosition(before.world,lifted)[1];
  const carry = roll.brake || roll.retain ? 0 : ease(0.048,0.087,climbing)*ease(1.05,2,Math.abs(roll.turn));
  let planned = 0;
  return function predict() {
    const u = roll.age;
    const age = clock(roll);
    const end = Math.min(Math.max(horizon,u+radius),duration+roll.gather);
    const hands = age>7 ? 18+roll.gather : 0;
    while (planned < Math.max(end,hands)) {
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
    // Catch the feet under the hips while the hands swing around.
    // Smooth this arc after the back takes over from the palms.
    const gatherArm = gentle(29,36,age)*gentle(50,42,age);
    const catchWeight = gentle(28.5,39.5,age)*gentle(58,48,age);
    const sigma = mix(1.38+1.02*catchWeight, 2.15 + 0.03*Math.abs(roll.turn), entering);
    const enter = ease(10,3,u);
    // The hand sweeps a larger arc than the shoulder on a reversal.
    // Soften the approach before committing to the ground contact.
    const spread = sigma+0.7*ease(20,12,age);
    const handWeight: number[] | undefined = age<20 ? [] : undefined;
    let total = 0;
    for (let i=enter>0 ? -1 : u-radius; i<=end; i++) {
      const w = Math.abs(i-u)>radius ? 0 : Math.exp(-0.5*((i-u)/sigma)**2);
      sum += w;
      weights.push(w);
      if (handWeight) {
        const h = Math.abs(i-u)>radius ? 0 : Math.exp(-0.5*((i-u)/spread)**2);
        total += h;
        handWeight.push(h);
      }
      window.push(i === -1 ? before : cache[i]);
    }
    const position: Vec3 = [0,0,0];
    for (let i = 0; i < weights.length; i++) {
      const w = weights[i]/sum*amount + (window[i] === cache[u] ? 1-amount : 0);
      if (handWeight) {
        const h = handWeight[i]/total;
        handWeight[i] = enter>0 ? mix(h,approachWeights[u-1][i]??0,enter) : h;
      }
      weights[i] = enter > 0 ? mix(w,entranceWeights[u-1][i] ?? 0,enter) : w;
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
    // Track a point along the fingers as they open. Move the target
    // back to the wrist before the heel of the palm takes the load.
    const palm: Vec3 = [0,-0.8*rig.measurements.handLength*ease(20,11,age),0];
    for (const chain of chains) {
      const { end } = CHAINS[chain];
      const target = at(fk,end);
      const arm = chain.startsWith('arm');
      const reach = arm && handWeight;
      const goal: Vec3 = reach ? minus([0,0,0],quatRotate(target.rotation,palm)) : [0,0,0];
      for (let i=0;i<weights.length;i++) {
        const sample = window[i].world;
        const p = jointPosition(sample,end);
        if (reach) {
          const v = quatRotate(jointRotation(sample,end),palm);
          for (let k=0;k<3;k++) p[k] += v[k];
        }
        const w = reach ? reach[i] : weights[i];
        for (let k=0;k<3;k++) goal[k] += w*p[k];
      }
      target.position = mix3(target.position,goal,arm ? 0.97*entering + 0.88*gatherArm : 0.84 - 0.74*catchWeight);
      if (arm && turn && u<14) {
        const outward = chain==='arm.l' ? left : right;
        const a = u/4;
        const arc = a**3*Math.exp(3*(1-a))*ease(14,9,u);
        for (let k=0;k<3;k++) target.position[k] += arc*outward[k];
      }
      if (arm && age>7 && age<35) {
        const first = chain.endsWith(roll.lead);
        const touch = (first ? 16 : 18)+roll.gather;
        const shoulder = jointPosition(fk,CHAINS[chain].upper);
        const side = chain==='arm.l' ? 1 : -1;
        const anchor = anchors[chain] ??= contact(first,side,roll.turn,world,at(cache[touch].world,end));
        brace(anchor,age,target,shoulder,rig.measurements.armLength);
      }
      // After the braking step, lift the toe through the pivot instead
      // of dragging the outside edge of the sole around the turn.
      if (roll.brakeLoad && chain.startsWith('leg') && !chain.endsWith(roll.lead)) {
        target.position[1] += 0.067*roll.brakeLoad*gentle(2.5,6.6,age)*gentle(11,6.6,age);
      }
      // When the press and heel strike coincide, the filter mixes
      // some of the turn into a foot that is still taking the load.
      if ((roll.brake || roll.pivotLoad) && age<8 && chain.startsWith('leg') && !chain.endsWith(roll.lead)) {
        const late = roll.brake ? ease(0.885,0.97,roll.incoming) : roll.pivotLoad;
        const push = roll.brake ? 0 : ease(1.38,1.18,roll.incoming);
        // On a bend the loaded heel must resist both the approach
        // yaw and the new direction until the other foot unloads.
        const brake = spinning ? 0.8 : 0.66;
        const hold = late*ease(0,2.7,age)*(roll.brake ? brake : 0.81+0.12*push)*ease(7.75+0.52*push,2.4+push,age);
        const flex = roll.brake ? 0 : 0.663*ease(0.32,0.64,roll.incoming-1+age/16);
        const pivot = shoe(rig,roll.brake ? roll.entry.feet[trail] : pivotFoot,flex);
        const lift = target.position[1];
        target.position = mix3(target.position,pivot.position,hold);
        const drop = roll.brake ? ease(0.055,0.135,pivot.position[1]-y) : 0.72;
        target.position[1] = mix(target.position[1],lift,drop);
        target.rotation = quatSlerp(target.rotation,pivot.rotation,hold);
      }
      // From rest the boot can start right against the vertical face.
      // Give the knee time to lift before turning onto the next tread.
      if (reachUp && u<10 && chain===`leg.${roll.lead}`) {
        const base = at(cache[0].world,end);
        const hold = reachUp*ease(9.7,1.35,u);
        target.position[0] = mix(target.position[0],base.position[0],hold);
        target.position[2] = mix(target.position[2],base.position[2],hold);
        target.rotation = quatSlerp(target.rotation,base.rotation,hold);
        target.position[1] += 0.059*reachUp*ease(0,3.8,u)*ease(7,4.2,u);
      }
      // When braking to rest or pushing off the first step, the
      // rear foot can still be flat. Keep it over its toe until it lifts.
      if (soleLock && u<12 && chain===`leg.${trail}`) {
        const heel = at(cache[0].world,end);
        const hold = soleLock*ease(0,3,u)*gentle(12,3,u);
        target.position[0] = mix(target.position[0],heel.position[0],hold);
        target.position[2] = mix(target.position[2],heel.position[2],hold);
        target.rotation = quatSlerp(target.rotation,heel.rotation,hold);
      }
      if (waiting && u<12 && chain===`leg.${trail}`) {
        target.position[1] += 0.057*ease(0,4,u)*ease(12,5,u);
      }
      // In a downhill dive the hand can briefly go beyond reach.
      // Ease into extension while airborne, restoring the firmer
      // contact limit before the palms take the load.
      const softness = arm ? 0.07+0.16*ease(0,4,age)*ease(14,9,age) : undefined;
      projectLimb(pose,rig,fk,chain,target,undefined,softness);
    }
    // Continue the upward arc of a fast knee through the change of
    // direction. Counter-rotate below it to preserve boot pitch.
    if (carry && u<8) {
      const thigh = `thigh.${roll.lead}` as const;
      const a = 0.061*carry*u*(1+0.15*u)*(1-u/8)**2;
      setLocal(pose,thigh,quatMultiply(rotationOf(pose,thigh),pitch(-a)));
      setLocal(pose,lifted,quatMultiply(pitch(a),rotationOf(pose,lifted)));
    }
    if (age < 18) {
      // Turning onto a higher tread or up a slope, align the shoe sooner but
      // keep it above the lip until most of its lateral travel is over.
      const ascent = roll.brake ? roll.brakeLoad*ease(0.06,0.12,roll.swingRise) :
        0.53*ease(1.09,1.66,Math.abs(roll.turn))*ease(0.06,0.12,roll.goalRise);
      const up = roll.nearRiser ? ascent :
        roll.brake ? ease(0.085,0.16,roll.swingRise)*ease(2.35,1.8,Math.abs(roll.turn)) : 0;
      const crest = roll.downhillLoad*ease(0.06,0.16,roll.swingRise);
      const curve = roll.brake ? 0 : ease(0.03,0.11,Math.abs(roll.spin))*ease(1.65,1.79,roll.incoming);
      const plant = roll.nearRiser ? 0 : swing*pivot*ease(1.58,1.31,roll.incoming);
      const touch = plantTime(roll)-1.65*up-0.64*crest-1.22*curve-0.6*plant;
      const a = 0.68*ease(roll.retain ? 3 : 8,14,age);
      // A foot retained from the jog is already farther behind the
      // hip. Release it sooner to keep a bend in the knee at speed.
      const fast = roll.retain ? ease(3.35,4.25,roll.travelling.speed) : 0;
      const release = ease(15-fast,12-2*fast,age);
      const locked = ease(touch-1-2*up,touch+2-(roll.brake ? 0 : 0.5*up),age)*release;
      const target = shoe(rig,roll.takeoff,a);
      target.position[1] += 0.126*ease(11.5,17,age);
      target.position[1] += 0.064*up*gentle(9.2,6,age)+0.047*crest*ease(9.6,5.5,age);
      // A sharp turn can straighten the pushing knee over one tick.
      // Ease into reach earlier during the transfer of weight.
      plantLeg(pose,rig,roll.lead,target,-a,locked,roll.brake ? 0.25 : 0.07+0.18*roll.downhillLoad);
    }
    // Counter-rotate the boot to preserve its world pitch.
    if (tuck && age>6 && age<24) {
      const knee = `shin.${roll.lead}` as const;
      const boot = `foot.${roll.lead}` as const;
      const sprint = ease(3.35,4.35,roll.travelling.speed);
      const fold = tuck*gentle(8,16,age+1.25*sprint)*ease(24,18,age);
      setLocal(pose,knee,quatMultiply(rotationOf(pose,knee),pitch(fold)));
      setLocal(pose,boot,quatMultiply(pitch(-fold),rotationOf(pose,boot)));
    }
    const peel = Math.max(slope, rise, ease(2.42,1.55,roll.travelling.speed)*ease(0.06,0.12,-roll.swingRise));
    if (peel && age>12 && age<24) {
      const leg = forward(pose,rig);
      const target = at(leg,`foot.${roll.lead}`);
      target.position[1] += 0.075*peel*ease(12,17,age)*ease(24,18,age);
      projectLimb(pose,rig,leg,`leg.${roll.lead}`,target);
    }
    if (age >= 42 && age < 57) {
      const a = Math.PI/180 * (-12*ease(51,46,age) + 38*ease(52,59,age));
      const target = shoe(rig,roll.landing,a);
      const locked = ease(44,47,age)*ease(57,53,age);
      plantLeg(pose,rig,roll.lead,target,-Math.max(0,a),locked);
    }
    // When the heel lands on a higher tread, the other toe can
    // catch the lip as the runner draws it under the rising hips.
    if (climb && age>41 && age<56) {
      const leg = forward(pose,rig);
      const target = at(leg,`foot.${trail}`);
      target.position[1] += 0.079*climb*ease(41,47,age)*ease(56,50,age);
      projectLimb(pose,rig,leg,`leg.${trail}`,target);
    }
    // Spot the destination as the hips start to swivel. Leave the
    // neck free for the shoulder tuck before hand contact.
    if (u < 15) {
      const spot = 0.065*roll.turn*gentle(0,7,u)*gentle(15,7,u);
      setLocal(pose,'neck',quatMultiply(rotationOf(pose,'neck'),yaw(0.6*spot)));
      setLocal(pose,'head',quatMultiply(rotationOf(pose,'head'),yaw(0.4*spot)));
    }
    return pose;
  };
}
