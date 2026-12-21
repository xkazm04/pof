import { forward } from './liveFK.ts';
import {
  blendPoses, centreOfMass, JOINT_INDEX, JOINT_NAMES, quatConjugate, quatFromTo, quatMultiply, quatRotate,
  quatSlerp, type JointName, type Pose, type RigInstance, type Vec3,
} from '@pof-std/engine-motion';
import { DEG, type playback, type Side } from './rollScore.ts';
import { type Ground } from './liveGround.ts';
import {
  at, blendTarget, clamp, ease, local, minus, mix, pitch, plus, projectLimb,
  setLocal, times, yaw, type Target,
} from './liveLimb.ts';
import {
  advanceStride, footPhase, foothold, hand, jogging, offset, pushOff, riser, scaleOf, shoe,
  startStride, trackHeight, type Stride, type Travel,
} from './liveStride.ts';

const reflected = JOINT_NAMES.map(name =>
  JOINT_INDEX[name.replace(/\.[lr]$/, s => s === '.r' ? '.l' : '.r') as JointName]);

export function mirror(pose: Pose) {
  const q = pose.local.slice();
  reflected.forEach((source, i) => {
    const j = 4*source;
    pose.local.set([q[j], -q[j+1], -q[j+2], q[j+3]], 4*i);
  });
}

export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const duration = 60;
export const resume = 56;
export function clock(roll: Roll) {
  const { age, gather } = roll;
  return age - gather*ease(0,12+gather,age);
}

// Integral of smoothstep. Spread out the wrist and ankle sweep across the
// back while keeping the gather and push close to the pace of the jog.
function pulse(t: number, a: number, b: number) {
  const x = (t-a)/(b-a);
  return x < 0 ? 0 : x > 1 ? t-(a+b)/2 : (b-a)*x*x*x*(1-0.5*x);
}

export const rollPhase = (t: number) => 25 + t - 0.38*pulse(t,10,16) + 0.48*pulse(t,38,47);

export function path(start: Travel, aim: number) {
  const speed = clamp(start.speed, 2.5, 4.5);
  const target = 3.25 * (0.6 + 0.4*speed/3.5);
  const twist = 11 + 4*ease(0.7,3.14,Math.abs(aim-start.yaw));
  const straight = { ...start, yaw: aim };
  const entry = minus(offset(start,0,start.speed/60), [start.x,0,start.z]);
  const exit = minus(offset(straight,0,speed/60), [start.x,0,start.z]);
  // Use the entry velocity at the button edge and the requested direction
  // on the way out. Match distance through both finite acceleration pulses.
  const goal = times(exit, target*60/speed);
  const acceleration = pulse(50,0,9), brake = pulse(50,42,55);
  const cruise = times(minus(minus(goal,times(entry,50-acceleration)),times(exit,brake)),1/(acceleration-brake));
  return (age: number): Travel => {
    const a = pulse(age,0,9), b = pulse(age,42,55);
    const delta = plus(times(entry,age-a), plus(times(cruise,a-b),times(exit,b)));
    return {
      x:start.x+delta[0], z:start.z+delta[2], speed,
      yaw:mix(start.yaw,aim,(pulse(age,0,4)-pulse(age,twist,twist+4))/twist),
    };
  };
}

function strideCopy(stride: Stride): Stride {
  return { ...stride, plantedYaw: { ...stride.plantedYaw }, feet: { ...stride.feet }, goal: { ...stride.goal } };
}

export function launch(r: RigInstance, world: Ground, start: Travel, stride: Stride, heading: number, spin = 0) {
  const delta = angle(heading - start.yaw);
  const aim = start.yaw + delta;
  const along = path({ ...start }, aim);
  // Allow a short transfer of weight even on a quarter turn.
  const magnitude = Math.abs(delta);
  const gather = Math.round(Math.max(2*ease(0.35,1.02,magnitude),6*ease(0.8,Math.PI,magnitude)));
  const current: Side = stride.phase < 1 ? 'r' : 'l';
  const u = stride.phase % 1;
  const retain = u < 0.125 && magnitude < 0.41 && start.speed > 1;
  // In late swing, finish the step before a sharp change of direction.
  // This gives the runner something to push against during the turn.
  const n = world.normal(start.x,start.z,0.12);
  const hardTurn = u>0.54 && magnitude>0.86;
  const grade = n[0]*Math.sin(start.yaw)+n[2]*Math.cos(start.yaw);
  const descent = hardTurn ? ease(2.33,1.95,magnitude)*ease(0.13,0.26,grade) : 0;
  // On a descent the departing toe stays low longer. Let it
  // finish the push before asking this leg to change direction.
  const brake = hardTurn && u>0.62+0.043*descent;
  const load = Math.max(ease(1.57,2.36,magnitude),0.78*ease(0.15,0.28,Math.abs(grade))*ease(1.03,1.52,magnitude));
  const lead: Side = retain || brake ? current : current === 'l' ? 'r' : 'l';
  const bend = start.yaw-stride.plantedYaw[current];
  const unwind = bend*ease(0.38,1.4,Math.abs(bend));
  const k = scaleOf(r);
  const width = hand(lead) * 0.12 * k;
  const point = (tick: number, forward: number, turn: number) => {
    const [x,,z] = offset({ ...along(tick), yaw:aim },width,forward*k);
    return foothold(r, world, x,z,aim+hand(lead)*turn,true);
  };
  const [x,,z] = offset({ ...along(7+gather*0.65), yaw:aim },width,0);
  const facing = aim - 0.18*delta + hand(lead)*0.045;
  let takeoff = retain ? stride.feet[lead] : pushOff(r,world,x,z,facing,!brake && magnitude>2.42 ? along(16) : undefined);
  if (!retain && !brake && u>0.6) {
    // At the end of swing, favour the incoming landing over dropping
    // the boot past a riser it was about to touch. Pivot on that tread.
    const [gx,gy,gz] = stride.goal[lead].position;
    const close = Math.hypot(gx-x,gz-z)<0.32*k;
    const outgoing = Math.abs(takeoff.position[1]-gy);
    if (close && u>0.81 && grade>0.14 && outgoing<0.042 && magnitude<0.48) {
      takeoff = stride.goal[lead];
    } else if (close && u>0.84 && takeoff.position[1]-gy>0.1) {
      takeoff = stride.goal[lead];
    } else if (close && gy-takeoff.position[1]>0.1) {
      takeoff = foothold(r,world,gx,gz,facing,true);
    }
  }
  const landing = point(46+gather,0.425,0.11);
  const patch = world.near(start.x,start.z,4);
  const initial = jogging(r,patch,start,stride);
  const last = forward(initial,r);
  const ahead = offset(start,0,start.speed/60);
  const aheadT = { ...start, x:ahead[0], z:ahead[2] };
  const walk = strideCopy(stride);
  advanceStride(r,patch,aheadT,walk);
  const next = forward(jogging(r,patch,aheadT,walk),r);
  if (!retain && !brake && stride.goal[lead].position[1]-takeoff.position[1]>0.09) {
    // When the swinging boot has crossed the face already, finish
    // its approach on the high side before changing direction.
    const [px,,pz] = takeoff.position;
    const face = riser(world,px,pz,0.24);
    if (face) {
      const { axis, sign, d } = face;
      const ankle = at(next,`foot.${lead}`).position;
      const outside = d+sign*(axis ? ankle[2]-pz : ankle[0]-px);
      const base = at(last,`foot.${lead}`).position;
      const speed = sign*(axis ? ankle[2]-base[2] : ankle[0]-base[0]);
      const outward = sign*(axis ? Math.cos(facing) : Math.sin(facing));
      if (outside+1.6*speed<0.03 && d+0.15*Math.max(0,outward)<0.215*k) {
        const inset = -sign*(d+0.07*k);
        takeoff = pushOff(r,world,px+(axis ? 0 : inset),pz+(axis ? inset : 0),facing);
      }
    }
  }
  const travelling = { ...start };
  const entry = strideCopy(stride);
  const recovery = startStride(r,world,along(48+gather),lead === 'r' ? 0.085 : 1.085);
  recovery.feet[lead] = landing;
  // A pivot needs a loaded toe. In late swing or on a descent it
  // has already peeled away, so only a reversal plants it again.
  const available = ease(0.615,0.495,u)*ease(0.24,0.09,grade);
  const pivot = 0.92*ease(0.81,2.04,magnitude)*Math.max(available,ease(1.95,2.38,magnitude));
  const swingRise = takeoff.position[1]-stride.feet[lead].position[1];
  const goalRise = takeoff.position[1]-stride.goal[lead].position[1];
  const downhill = ease(1.95,2.67,magnitude)*ease(0.105,0.225,grade)*ease(0.065,0.19,Math.max(goalRise,-swingRise));
  return {
    along, lead, retain, brake, entry, travelling, recovery, takeoff, landing, initial, last, next,
    live:strideCopy(recovery), straight:[] as Pose[],
    // Load the brake foot more deeply on wide turns. If the heel
    // is already descending into contact, take the existing step.
    brakeLoad:brake ? load*ease(0.94,0.82,u) : 0,
    pivotLoad:brake ? 0 : Math.max(pivot,downhill)*ease(1.6,2.5,start.speed),
    downhillLoad:brake ? 0 : downhill*ease(1.6,2.5,start.speed),
    nearRiser:!!riser(world,x,z,1.4),
    swingRise, goalRise,
    age:0, gather, descent, unwind, spin, incoming:footPhase(stride.phase,lead), turn:delta,
  };
}

export type Roll = ReturnType<typeof launch>;

interface Key {
  local: Float32Array;
  balance: Vec3;
  height: number;
}
type Action = ReturnType<typeof playback>;
const library = new WeakMap<Action,WeakMap<RigInstance,Map<number,Key>>>();

/** Only the local key and its rest-frame mass centre can be shared. The
 * finite set of phases comes from integer gather durations and ticks. */
function key(action: Action, rig: RigInstance, phase: number, lead: Side) {
  let cast = library.get(action);
  if (!cast) library.set(action,cast=new WeakMap());
  let keys = cast.get(rig);
  if (!keys) cast.set(rig,keys=new Map());
  const id = lead === 'l' ? -phase : phase;
  let value = keys.get(id);
  if (!value) {
    const pose = action.pose(phase);
    if (lead === 'l') mirror(pose);
    pose.root = { rotation:[0,0,0,1], position:[0,0,0] };
    value = {
      local:pose.local, balance:centreOfMass(pose,rig),
      height:action.controls(phase)[0]*scaleOf(rig)/100,
    };
    keys.set(id,value);
  }
  return value;
}

/** Rotate the fitted key about this body's mass centre. The actor can
 * incline independently of the world-space path on a bank or hill. */
function tumble(action: ReturnType<typeof playback>, r: RigInstance, g: Ground, t: Travel, roll: Roll) {
  const u = clock(roll);
  const phase = rollPhase(u);
  const frame = key(action,r,phase,roll.lead);
  const tilt = ease(3, 15, u) * ease(57, 45, u);
  // Fit across the length of the tucked body. As the back crosses a
  // crest its support moves continuously from one face to the other.
  let dx = 0, dz = 0, weight = 0;
  for (let i=1;i<=7;i++) {
    const d = 0.083*i, k = d*(8-i);
    dx += k*(g.envelope(t.x-d,t.z,0.64)-g.envelope(t.x+d,t.z,0.64));
    dz += k*(g.envelope(t.x,t.z-d,0.64)-g.envelope(t.x,t.z+d,0.64));
    weight += 2*d*k;
  }
  const slope = quatFromTo([0,1,0], [dx*tilt/weight, 1, dz*tilt/weight]);
  const rotation = quatMultiply(slope,yaw(t.yaw));
  const centre: Vec3 = [t.x, trackHeight(g,t)+frame.height, t.z];
  const position = minus(centre,quatRotate(rotation,frame.balance));
  return { root:{ rotation,position }, local:frame.local.slice() };
}

export function plantLeg(
  pose: Pose, r: RigInstance, side: Side, target: Target, bend: number, weight: number, softness?: number,
) {
  if (weight <= 0) return;
  const world = forward(pose,r);
  const ankle = at(world,`foot.${side}`);
  projectLimb(pose,r,world,`leg.${side}`,blendTarget(ankle,target,weight),undefined,softness);
  const joint: JointName = `toe.${side}`;
  setLocal(pose,joint,quatSlerp(local(pose,joint),pitch(bend),weight));
}

export function plantTime(roll: Roll) {
  return roll.retain ? 0 : clamp((2-roll.incoming)*9 + Math.abs(roll.turn)*0.43,6.9,8.7);
}

function entryLegs(pose: Pose, r: RigInstance, roll: Roll, jog?: Pose) {
  const u = clock(roll);
  const { lead, takeoff, retain, incoming, last } = roll;
  const still = ease(2.1,0.35,roll.travelling.speed);
  const lift = 39*DEG*ease(retain ? 3 : 8,14,u);
  const touch = plantTime(roll) + roll.gather*0.78;
  const w = retain ? 1 : ease(0,touch,roll.age);
  const base = at(last,`foot.${lead}`);
  const ahead = at(roll.next,`foot.${lead}`);
  // Carry the current swing velocity into the new landing arc.
  const start = blendTarget(base,ahead,retain ? 0 : roll.age/(1+2*roll.age/touch));
  const sole = shoe(r,takeoff,lift);
  const target = blendTarget(start,sole,w);
  // A turn out of a pivot can sweep more than half a turn. Interpolate
  // the remaining ankle bend in the turning frame of the body.
  if (roll.brake && roll.unwind) {
    const sweep = 0.82*roll.turn;
    const finish = quatMultiply(yaw(-sweep),sole.rotation);
    target.rotation = quatMultiply(yaw(sweep*w),quatSlerp(start.rotation,finish,w));
  }
  if (!retain) {
    const arc = Math.sin(Math.PI*w);
    target.position[1] += 0.076*still*ease(0.06,-0.05,roll.swingRise)*ease(0,3.8,u)*ease(10,4.7,u);
    const rise = takeoff.position[1] - base.position[1] + 0.09;
    target.position[1] += scaleOf(r)*arc*(0.065 + 0.063*ease(-0.15,0.09,rise));
    // A redirect onto higher ground needs a fresh swing arc so the
    // heel cannot scrape along the new tread on the way up.
    target.position[1] += 0.042*arc*ease(0.06,0.135,roll.goalRise);
    // On a reversal keep the toe clear until the boot has come
    // around. Its far edge travels through a wider arc than the ankle.
    const swivel = ease(1.45,2.95,Math.abs(roll.turn));
    target.position[1] += 0.029*swivel*ease(4,9,roll.age)*ease(touch+1.7,touch-1.6,roll.age);
    // The departing toe must leave the tread before the opposite
    // heel brakes. The cutting arc stays low for a late press.
    const toe = roll.brakeLoad*ease(0.78,0.67,incoming);
    target.position[1] += 0.064*toe*ease(0,4,roll.age)*ease(10,5,roll.age);
    if (roll.brake && roll.nearRiser) {
      const drop = -roll.swingRise;
      target.position[1] += 0.17*ease(0.055,0.135,drop)*ease(0,4,roll.age)*ease(1,0.32,w);
    }
    target.rotation = quatMultiply(target.rotation,pitch(-0.11*arc));
  }
  target.position[1] += 0.126*ease(11.5,17,u);
  plantLeg(pose,r,lead,target,-lift,ease(19,12,u));
  if (!retain && jog && u < 12) {
    const other = lead === 'r' ? 'l' : 'r';
    const contact = !roll.brake && incoming < 1.64;
    const flex = 38*DEG*ease(0.32,0.64,incoming-1+u/16);
    const walk = at(forward(jog,r),`foot.${other}`);
    const hold = contact ? blendTarget(walk,shoe(r,roll.entry.feet[other],flex),ease(0,4,u)) : walk;
    // When the runner is already turning, let the pushing boot
    // unwind on the ball before the hips pass a half turn.
    if (contact && roll.unwind) {
      hold.rotation = quatMultiply(yaw(roll.unwind*ease(1.5,8,roll.age)),hold.rotation);
    }
    const fall = ease(0.055,0.135,roll.entry.feet[other].position[1]-takeoff.position[1]);
    const release = contact ? clamp((1.53-incoming)*14,0,4-2*fall)/(1+0.12*roll.gather) : 0;
    const free = ease(release,release+6,u);
    // Lift through the last part of toe-off as well as stance. A
    // braking step needs more clearance on a fast cut than a slow one.
    if (roll.brake) {
      const height = mix(0.18,0.252,ease(2.6,4.35,roll.travelling.speed));
      // Finish the braking step under load before sweeping the
      // supporting boot back up through the turn.
      const load = 0.033*ease(0.96,0.82,incoming)*ease(0,3,u)*ease(6,3,u);
      hold.position[1] += height*ease(3,8,u)-load;
    } else {
      hold.position[1] += free * scaleOf(r)*(0.15+0.13*fall)*ease(1.81,1.64,incoming);
    }
    const weight = roll.brake ? ease(11,3,u) : ease(12,release+1,u);
    plantLeg(pose,r,other,hold,contact ? -flex : roll.brake ? 0 : -38*DEG*ease(2,0,u),weight);
  }
}

function catchLegs(pose: Pose, r: RigInstance, roll: Roll, g: Ground) {
  const u = clock(roll);
  const { landing, lead } = roll;
  const a = DEG * (-12*ease(51,46,u) + 38*ease(52,59,u));
  const target = shoe(r,landing,a);
  target.position[1] += ease(44.5,36,u)*0.64*scaleOf(r);
  const flex = -Math.max(0,a);
  // Match the heel release to the outgoing stride. A sprint reaches
  // toe-off sooner. Lock the ball longer as the step slows down.
  const sprint = ease(3.55,4.24,roll.travelling.speed);
  const release = ease(60-sprint,56-2*sprint,u);
  plantLeg(pose,r,lead,target,flex,ease(35,44.5,u)*release);
  // Leave enough room to swing the trailing leg under the rising hip.
  const up = ease(41,49,u)*ease(60,54,u);
  if (up > 0) {
    const other = lead === 'r' ? 'l' : 'r';
    const joint: JointName = `foot.${other}`;
    setLocal(pose,joint,quatMultiply(local(pose,joint),pitch(-0.41*up)));
    const world = forward(pose,r);
    const goal = at(world,joint);
    const [x,,z] = goal.position;
    const rise = clamp(g.envelope(x,z,0.6)-landing.position[1],0,0.15);
    if (rise > 0) {
      goal.position[1] += rise * ease(41,46,u)*ease(59,51,u);
      projectLimb(pose,r,world,`leg.${other}`,goal);
    }
  }
}

export function rolling(
  action: ReturnType<typeof playback>, r: RigInstance, world: Ground, t: Travel, roll: Roll,
) {
  const u = clock(roll);
  const g = world.near(t.x,t.z,4);
  if (roll.spin && roll.age<11.5) {
    t = { ...t, yaw:t.yaw+roll.spin*roll.age*(1-roll.age/11.5)**2 };
  }
  const pose = tumble(action,r,g,t,roll);
  if (u < 19) {
    const start = roll.travelling;
    start.x += Math.sin(start.yaw)*start.speed/60;
    start.z += Math.cos(start.yaw)*start.speed/60;
    // The filter can still need the old anchors while looking ahead.
    // Once the last toe has left, only the takeoff leg needs solving.
    const patch = world.near(start.x,start.z,4);
    advanceStride(r,patch,start,roll.entry);
    if (u >= 12) {
      entryLegs(pose,r,roll);
      return pose;
    }
    const jog = jogging(r,patch,start,roll.entry);
    const blend = ease(0,11,u);
    const p = blendPoses(jog,pose,blend);
    p.root.rotation = pose.root.rotation;
    const original = minus(jog.root.position,[start.x,0,start.z]);
    const placed = plus([t.x,0,t.z],quatRotate(yaw(t.yaw-start.yaw),original));
    p.root.position = plus(times(placed,1-blend),times(pose.root.position,blend));
    entryLegs(p,r,roll,jog);
    return p;
  }
  if (u > 35) {
    if (roll.age > 48+roll.gather) advanceStride(r,g,t,roll.recovery);
    // The filter plans the end of the roll in advance. Keep the two
    // anchors and goals at handover for the live input stream.
    if (u === resume) roll.live = strideCopy(roll.recovery);
    const jog = u < 48 ? undefined : jogging(r,g,t,roll.recovery);
    if (u > resume && jog) roll.straight[u-resume-1] = jog;
    const p = !jog ? pose : blendPoses(pose,jog,ease(48,duration,u));
    catchLegs(p,r,roll,g);
    return p;
  }
  return pose;
}

/** Keep the residual of the roll over the new jog. Blending towards a
 * turning jog from scratch would delay the first acceleration, then
 * sweep the extremities through the remaining angle in a single tick. */
export function redirect(result: Pose, straight: Pose, live: Pose) {
  result.root.position = plus(result.root.position,minus(live.root.position,straight.root.position));
  result.root.rotation = live.root.rotation;
  for (const joint of JOINT_NAMES) {
    const residual = quatMultiply(quatConjugate(local(straight,joint)),local(result,joint));
    setLocal(result,joint,quatMultiply(local(live,joint),residual));
  }
}
