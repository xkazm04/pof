import {
  jointRotation, quatConjugate, quatFromAxisAngle, quatMultiply, quatRotate, quatSlerp,
  type Pose, type Vec3, type WorldJoints,
} from '@pof-std/engine-motion';
import { type playback } from './rollScore.ts';
import { type ActorFrame, type Input, type Start } from './liveContract.ts';
import { type Ground, type XZ } from './liveGround.ts';
import { type Character } from './liveRowan.ts';
import { clearCrests, clearRock, clearTread, type Crossing } from './liveCrossing.ts';
import { skinBounds } from './liveBounds.ts';
import { orient, worldRows, type Skin } from './liveSkin.ts';
import { advanceStride, jogging, startStride, trackHeight, type Travel } from './liveStride.ts';
import { forward } from './liveFK.ts';
import { at, blendTarget, projectLimb, bank, clamp, ease, local, mix, pitch, plus, setLocal, yaw } from './liveLimb.ts';
import { rollFilter } from './liveFilter.ts';
import { angle, clock, duration, launch, redirect, resume, rollPhase, type Roll } from './liveRoll.ts';

function recoil(p: Pose, from: XZ, heading: number, age: number, phase: number, before?: WorldJoints, lead?: Roll['lead']) {
  const impulse = ease(0, 5, age) * ease(23, 5, age);
  const x = from[0]*Math.cos(heading) - from[1]*Math.sin(heading);
  const z = from[0]*Math.sin(heading) + from[1]*Math.cos(heading);
  // Hold the cervical tuck while weight passes from palm to shoulder.
  // Transfer the impulse to each free leg as it clears the floor.
  const brace = ease(18.5,24,phase)*ease(39,30,phase);
  const shoulder = impulse*(1-brace);
  const lean = quatMultiply(bank(x*0.15*shoulder),pitch(-z*0.17*shoulder));
  setLocal(p, 'chest', quatMultiply(local(p,'chest'), lean));
  if (phase>15 && before) {
    const pelvis = jointRotation(before,'pelvis');
    // World up crossed with the direction away from the blow,
    // expressed in the hip frame of the inverted runner.
    const axis = quatRotate(quatConjugate(pelvis),[-from[1],0,from[0]]);
    for (const side of ['l','r'] as const) {
      const clear = side===lead ? ease(18,24,phase) : ease(15,21,phase);
      const tip = quatFromAxisAngle(axis,0.2*impulse*clear*ease(39,30,phase));
      const joint = `thigh.${side}` as const;
      setLocal(p,joint,quatMultiply(tip,local(p,joint)));
    }
  }
  const neck = local(p,'neck');
  setLocal(p,'neck',quatSlerp(quatMultiply(neck,lean),quatMultiply(quatConjugate(lean),neck),brace));
}

// Follow a change of heading with the eyes before the chest. While
// stopped, leave the hips and the settled boots alone. The arm sockets
// follow the rib cage and the forearms lag behind its breathing cycle.
function poise(pose: Pose, speed: number, turn: number, time: number) {
  const quiet = ease(1.7,0.08,speed);
  if (!turn && !quiet) return;
  const phase = time*2*Math.PI/146;
  const breath = quiet*(Math.sin(phase)+0.16*Math.sin(2*phase));
  const sway = quiet*Math.sin(phase*0.49);
  const twist = 0.042*sway;
  const spine = quatMultiply(yaw(twist+0.38*turn),bank(0.017*sway-0.58*turn));
  setLocal(pose,'spine2',quatMultiply(local(pose,'spine2'),quatMultiply(spine,pitch(-0.035*breath))));
  const look = 1.95*turn+0.095*quiet*Math.sin(0.49*phase+0.62);
  setLocal(pose,'neck',quatMultiply(local(pose,'neck'),quatMultiply(yaw(0.6*look),pitch(0.018*breath))));
  setLocal(pose,'head',quatMultiply(local(pose,'head'),yaw(0.4*look)));
  if (quiet) for (const side of ['l','r'] as const) {
    const elbow = `forearm.${side}` as const;
    const lag = -0.052*quiet*Math.sin(phase-0.71)+(side==='l' ? -1 : 1)*0.043*sway;
    setLocal(pose,elbow,quatMultiply(local(pose,elbow),pitch(lag)));
  }
}

export interface Animated {
  skin: Skin;
  root: Vec3;
  collider: ActorFrame['collider'];
  state: string;
}

export function record(frame: Animated, level = 0): ActorFrame {
  return { palette: worldRows(frame.skin), collider: frame.collider, state: frame.state, lod: 'lod'+level };
}

// Limit flight through the gather, then let the runner open the stride
// again as the catch turns into the first jog step.
function clearanceLimit(age: number, entry = 0, brake = 0) {
  const approach = 0.062-0.037*ease(6,10,age) + entry*ease(6,0,age);
  const press = brake*0.058*ease(0,3.2,age)*ease(7.5,4.2,age);
  return mix(mix(approach-press,0.008,ease(13,20,age)),0.062,ease(48,54,age));
}

interface Support {
  desired: number;
  floor: number;
  fixed?: boolean;
  crossings?: Crossing[];
}

// Minimise the sum of height deviations and squared vertical accelerations.
// Each projected update enforces the exact lower bound of the skinned body.
function balance(path: Support[], t: number) {
  const r = 4;
  const h: number[] = [];
  for (let i=t-r;i<=t+r;i++) h.push(path[i].desired);
  // Moderate the hand to shoulder transition on every surface, even
  // a plane. Too much smoothing lifts both contacts above the ground.
  const penalty = mix(7,3.5,ease(13,23,t)*ease(45,34,t));
  for (let k=0;k<32;k++) {
    for (let j=0;j<=2*r;j++) {
      const i = k%2 ? 2*r-j : j;
      if (path[t-r+i].fixed) continue;
      let d = 0, w = 0;
      if (i>=2) { d += 2*h[i-1]-h[i-2]; w++; }
      if (i>0 && i<2*r) { d += 2*(h[i-1]+h[i+1]); w+=4; }
      if (i+2<=2*r) { d += 2*h[i+1]-h[i+2]; w++; }
      const a = path[t-r+i];
      h[i] = Math.max(a.floor,(a.desired+penalty*d)/(1+penalty*w));
    }
    for (let b=1;b<=2*r;b++) {
      const constraints = path[t-r+b].crossings;
      if (!constraints) continue;
      for (const { time,floor } of constraints) {
        const s = 1-time;
        const low = floor-s*h[b-1]-time*h[b];
        if (low<=0) continue;
        const x = path[t-r+b-1].fixed ? 0 : s;
        const y = path[t-r+b].fixed ? 0 : time;
        if (x+y===0) continue;
        const delta = low/(x*x+y*y);
        h[b-1] += x*delta;
        h[b] += y*delta;
      }
    }
  }
  return h[r];
}

export function player(c: Character, world: Ground, action: ReturnType<typeof playback>, start: Start) {
  const { rig, surface } = c;
  const t: Travel = {
    x: start.position[0], z: start.position[2],
    yaw: Math.atan2(...start.facing), speed: start.speed,
  };
  let stride = startStride(rig, world, t);
  let roll: Roll | undefined;
  let previous: Pose | undefined, last: Pose | undefined;
  let predict: ReturnType<typeof rollFilter>;
  let queue: { heading: number } | undefined;
  let dipAge = 17, turnRate = 0;
  let time = 0, glance = 0;
  let hit: { from: XZ; age: number } | undefined;
  const measure = skinBounds(surface);
  const follow = c.accessories?.();

  type Frame = { ground: Ground; pose: Pose; matrices: Float32Array; support: ReturnType<typeof measure> };
  let previousGap = 0, airborne = 0, entry = 0;
  const heights: number[] = [];
  let previousSkin: Skin | undefined;
  let path: Support[] = [];
  let planned: (Frame | undefined)[] = [];
  let load: number[] = [];
  let probed = 0, obstacle = false;

  // Plan the next four ticks of vertical support. If an obstacle might
  // carry the crown before the shoulder lands, probe four ticks farther
  // for hand placement. Keep the sampled palette unless contact or an
  // input changes the pose.
  function preview(roll: Roll) {
    const t = roll.age;
    const phase = clock(roll);
    const probe = obstacle && phase>7 && phase<30 ? 8 : 4;
    const side = roll.lead==='l' ? 'r' : 'l';
    for (let i=probed+1;i<=t+probe;i++) {
      probed = roll.age = i;
      const pose = predict(), age = clock(roll);
      const root = roll.along(i);
      const g = world.near(root.x,root.z,3.6);
      const matrices = orient(c.skin(pose,rollPhase(age)),pose.root.rotation);
      const watch = obstacle && age>=17 && age<=29 && g.features.length>0;
      const support = measure(g,pose.root.position,matrices,true,watch ? side : undefined);
      // Spread the extra reach across the neighbouring forecasts so
      // the elbow opens before the knot reaches the high point.
      if (watch && support.head-support.gap<0.022) {
        const reach = clamp(support.hand-support.head+0.022,0,0.118);
        const pressure = reach*ease(0.022,0.008,support.head-support.gap);
        for (let j=i-4;j<=i+4;j++) load[j] = Math.max(load[j]??0,pressure*ease(5,0,Math.abs(j-i)));
      }
      planned[i] = { ground:g, pose, matrices, support };
    }
    for (let i=t;i<=t+4;i++) {
      if (path[i+3]) continue;
      roll.age = i;
      const age = clock(roll);
      const frame = planned[i]!;
      const { pose,ground:g } = frame;
      const extend = (load[i]??0)*ease(15,20,age)*ease(31,26,age);
      if (extend>0) {
        const arm = forward(pose,rig);
        const target = at(arm,`hand.${side}`);
        target.position[1] -= extend;
        projectLimb(pose,rig,arm,`arm.${side}`,target);
        frame.matrices = orient(c.skin(pose,rollPhase(age)),pose.root.rotation);
        frame.support = measure(g,pose.root.position,frame.matrices,true);
      }
      const { support } = frame;
      const floor = pose.root.position[1]+support.cy-support.gap;
      const cushion = Math.min(0.007,support.gap-support.lip);
      const weight = 0.056*roll.pivotLoad*ease(0,2.1,age)*ease(5.7+1.15*ease(1.41,1.18,roll.incoming),3.8,age);
      const cap = clearanceLimit(age,entry,roll.brakeLoad)-weight;
      if (i===1) for (let j=0;j<4;j++) {
        const y = heights[j+heights.length-4] ?? heights[0] ?? floor;
        path[j] = { desired:y, floor:y, fixed:true };
      }
      path[i+3] = { floor:floor+0.003+cushion, desired:floor+clamp(support.gap,0.003,cap)+cushion };
      if (i>1) for (const feature of g.features) if (feature.type==='box') {
        clearTread(surface,feature,planned[i-1]!,planned[i]!,path[i+2],path[i+3]);
      }
    }
    roll.age = t;
    const frame = planned[t];
    planned[t] = undefined;
    return frame;
  }

  function tick(input: Input): Animated {
    const target = Math.hypot(...input.stick);
    const heading = target > 0.01 ? Math.atan2(...input.stick) : t.yaw;
    if (roll && roll.age === duration+roll.gather) {
      roll = undefined;
    }
    if (input.roll) {
      queue = { heading };
      if (roll) dipAge = 0;
    }
    if (queue && !roll) {
      roll = launch(rig,world,t,stride,queue.heading);
      entry = Math.max(0,previousGap-0.062);
      airborne = ease(0.015,0.055,previousGap);
      path = [];
      planned = [];
      load = [];
      probed = 0;
      obstacle = world.near(t.x,t.z,6).features.some(f=>f.type!=='ramp');
      predict = rollFilter(action,rig,world,roll,previous,last);
      queue = undefined;
      turnRate = 0;
    }
    if (input.hit) hit = { from: input.hit.from, age: 0 };
    if (roll) roll.age++;
    const age = roll ? clock(roll) : 0;
    let ground: Ground;
    if (roll && age <= resume) {
      Object.assign(t,roll.along(roll.age));
      ground = world.near(t.x,t.z,3.6);
    } else {
      if (roll) stride = roll.live;
      // Brake before reaching the desired direction. The swing foot can
      // follow a changing goal, but an instantaneous turn changes its
      // landing position discontinuously.
      // A queued roll already has the new direction. Starting a jog
      // turn first would swing a free leg across the next take-off.
      const error = queue && turnRate === 0 ? 0 : angle(heading-t.yaw);
      const accel = 0.032;
      // Finish with a partial tick. Solving for a continuous stop
      // can overshoot and reverse the turn repeatedly at small angles.
      const ticks = Math.max(1,Math.ceil(Math.sqrt(2*Math.abs(error)/accel+0.25)-0.5));
      const speed = Math.min(0.163,Math.abs(error)/ticks+0.5*accel*(ticks-1));
      turnRate += clamp(Math.sign(error)*speed-turnRate,-accel,accel);
      t.yaw += turnRate;
      // Shorten the stride on a tight bend. Otherwise the supporting
      // leg reaches full extension before the trailing heel can lift.
      const bendSpeed = Math.max(Math.min(target,2.4),target*(1-2.05*Math.abs(turnRate)));
      t.speed += clamp(bendSpeed-t.speed,-0.18,0.18);
      t.x += Math.sin(t.yaw)*t.speed/60;
      t.z += Math.cos(t.yaw)*t.speed/60;
      ground = world.near(t.x,t.z,3.6);
      advanceStride(rig,ground,t,stride,error-turnRate,turnRate);
    }
    const blend = ease(0,10,age)*ease(60,49,age);
    const ahead = roll && age<=52 ? preview(roll) : undefined;
    const pose = ahead?.pose ?? (roll ? predict() : jogging(rig, ground, t, stride));
    if (roll && age > resume) {
      redirect(pose,roll.straight[age-resume-1],jogging(rig,ground,t,stride));
    }
    time++;
    glance += 0.54*(turnRate-glance);
    if (!roll || age > resume) poise(pose,t.speed,glance,time);
    previous = last;
    last = { root: { rotation:pose.root.rotation, position: [...pose.root.position] }, local:pose.local.slice() };
    const reuse = !hit && dipAge>=16 ? ahead : undefined;
    if (dipAge < 16) {
      // Let the impulse decay across the transition into the next gather.
      const dip = 0.2 * ease(0,6.6,++dipAge) * ease(16,6.6,dipAge);
      setLocal(pose,'chest',quatMultiply(local(pose,'chest'),pitch(dip)));
      const lag = pitch(-0.78*dip);
      setLocal(pose,'neck',quatMultiply(pitch(0.35*dip),local(pose,'neck')));
      for (const joint of ['clavicle.l','clavicle.r'] as const) {
        setLocal(pose,joint,quatMultiply(lag,local(pose,joint)));
      }
    }
    if (hit) {
      // Absorb the blow with the shoulder and elbow while the hand
      // bears weight. Release the leading side first.
      const before = roll && age>3 && age<39 ? forward(pose,rig) : undefined;
      recoil(pose,hit.from,t.yaw,++hit.age,age,before,roll?.lead);
      if (before && roll && age<24) {
        const after = forward(pose,rig);
        for (const side of ['l','r'] as const) {
          const first = roll.lead===side;
          const amount = first ? ease(3,8,age)*ease(27,21,age) : ease(4,9,age)*ease(31,26,age);
          const target = blendTarget(at(after,`hand.${side}`),at(before,`hand.${side}`),amount);
          projectLimb(pose,rig,after,`arm.${side}`,target);
        }
      }
      if (hit.age >= 23) hit = undefined;
    }
    const matrices = reuse?.matrices ?? orient(c.skin(pose, roll ? rollPhase(age) : 0), pose.root.rotation);
    const origin = pose.root.position;
    // Hold loose attachments against the body in the tuck, where the
    // knot and pouch can carry weight. Keep the oscillator running.
    const free = 1-ease(12,19,age)*ease(54,46,age);
    follow?.(matrices,origin,free);
    // In the flight between toe-off and the next heel strike the feet
    // can both be high, especially going uphill. Avoid pulling the hips
    // down for a single tick when the nearest boot switches.
    const u = stride.phase%1;
    const flight = 0.075*ease(0.53,0.79,u)*ease(1,0.82,u);
    const outgoing = !roll ? flight : flight*ease(resume,59,age);
    let cap = clearanceLimit(age,roll ? entry : 0,roll?.brakeLoad) + outgoing;
    const over = ease(11,19,age)*ease(48,40,age);
    const step = !roll && u>0.26 && u<0.98 && ground.features.some(f=>f.type==='box');
    const support = ((!follow || !free) && reuse?.support) || measure(ground,origin,matrices,step || over>0);
    if (step) cap += ease(0.26,0.5,u)*ease(0.98,0.76,u)*(support.gap-support.lip);
    const gap = mix(support.gap,support.lip,over);
    // Ease into the flight limit as the outgoing boot lifts away.
    // Leave the entire contact band unaffected.
    const width = 0.042;
    const round = roll ? 0 : Math.max(0,width-Math.abs(cap-gap));
    let offset = clamp(gap, 0.002, cap)-gap-round*round/(4*width);
    if (ahead && roll) {
      const height = balance(path,roll.age+3);
      // The preview models an uninterrupted turn. Apply its clearance
      // to the current contact patch, including recoil or a second dip.
      const rise = height-ahead.support.cy-origin[1]+ahead.support.gap;
      const shift = Math.max(0.002,rise)-support.gap;
      // During push-off, preserve the rising toe. An airborne entry
      // or a sudden change in support needs the full preview at once.
      let rough = 0;
      for (let i=roll.age;i<=roll.age+6;i++) {
        const a = Math.abs(path[i-1].desired+path[i+1].desired-2*path[i].desired);
        rough = Math.max(rough,a*(1-0.18*Math.abs(i-roll.age-3)));
      }
      const start = shift > offset ? 1 : Math.max(roll.pivotLoad,airborne,ease(5,10,roll.age),ease(0.032,0.074,rough));
      offset = mix(offset,shift,start*ease(52,47,age));
    }
    origin[1] += offset;
    const skin = { origin, matrices };
    let lift = 0;
    if (previousSkin && support.stones.length) for (const f of ground.features) {
      if (f.type==='ellipsoid') lift = Math.max(lift,clearRock(surface,f,previousSkin,skin,support.stones));
    }
    if (previousSkin && support.nearEdge.length) {
      lift = Math.max(lift,clearCrests(surface,support.edges,previousSkin,skin,support.nearEdge));
    }
    // Allow for rounding at the grazing angle. A nearly vertical
    // tangent cannot justify a discontinuous jump of the whole body.
    lift = Math.min(0.018,lift*1.03);
    origin[1] += lift;
    previousSkin = skin;
    previousGap = support.gap+offset+lift;
    heights.push(origin[1]+support.cy);
    if (heights.length>4) heights.shift();
    const { cx, cz, lowest, highest } = support;
    const center = plus(origin, [cx, (lowest+highest)*0.5, cz]);
    return {
      skin, root: [t.x, trackHeight(ground,t), t.z],
      collider: { center, height: highest-lowest, radius: mix(0.27,0.38,blend) },
      state: hit ? 'hit' : roll ? 'roll.' + roll.lead : t.speed > 0.1 ? 'jog' : 'idle',
    };
  }
  return { tick };
}
