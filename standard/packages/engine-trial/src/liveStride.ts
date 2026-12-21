import type { Footwear } from './liveSole.ts';
import { forward } from './liveFK.ts';
import {
  JOINT_INDEX, quatFromTo, quatMultiply, quatRotate, sampleCurve, type Curve, type Pose, type Quat,
  type RigInstance, type Vec3,
} from '@pof-std/engine-motion';
import { type Ground } from './liveGround.ts';
import { DEG, poseAt, score, SIDES, type Side } from './rollScore.ts';
import { blendTarget, clamp, ease, local, minus, pitch, plus, projectLimb, yaw, type Target } from './liveLimb.ts';

export interface Travel {
  x: number;
  z: number;
  yaw: number;
  speed: number;
}

export interface Stride {
  phase: number;
  speed: number;
  rest: number;
  support?: Side;
  landing?: Target;
  /** Phase at the start of a revised approach to the upper tread. */
  adjusted?: number;
  plantedYaw: Record<Side, number>;
  feet: Record<Side, Target>;
  goal: Record<Side, Target>;
}

export const hand = (s: Side) => s === 'l' ? 1 : -1;
export const footPhase = (phase: number, s: Side) => (phase + (s === 'l' ? 1 : 0)) % 2;
export const strideTime = (speed: number) => 0.303 * Math.pow(3.5 / Math.max(2.5, speed), 0.42);
export const scaleOf = (r: RigInstance) => r.measurements.legLength / 0.93;
export const stance = 0.64;

export function offset(travel: Travel, x: number, z: number): Vec3 {
  const c = Math.cos(travel.yaw), s = Math.sin(travel.yaw);
  return [travel.x + x*c + z*s, 0, travel.z - x*s + z*c];
}

/** Toe and heel turn about different pivots, fixed on the tread. */
export function shoe(r: Footwear, anchor: Target, angle: number): Target {
  const k = r.measurements.footLength / 0.286;
  const h = r.restWorld[JOINT_INDEX['foot.l'] * 12 + 10];
  const pivot: Vec3 = angle < 0 ? [0, 0, -0.045*k] : [0, 0.023*k, 0.146*k];
  const sole = r.outsole?.(angle) ?? plus(pivot, quatRotate(pitch(angle), minus([0,h,0], pivot)));
  return {
    position: plus(anchor.position, quatRotate(anchor.rotation, sole)),
    rotation: quatMultiply(anchor.rotation, pitch(angle)),
  };
}

export function foothold(r: RigInstance, g: Ground, x: number, z: number, heading: number, choose = false): Target {
  const k = r.measurements.footLength / 0.286;
  if (choose) [x,z] = onTread(g,x,z,heading,k);
  const n = g.normal(x + Math.sin(heading)*0.07, z + Math.cos(heading)*0.07, 0.055*k);
  const rotation = quatMultiply(quatFromTo([0,1,0], n), yaw(heading));
  let floor = -Infinity;
  for (const a of [-0.052, 0, 0.052]) for (const b of [-0.06, 0.02, 0.12, 0.175, 0.224]) {
    const v = quatRotate(rotation, [a*k, 0, b*k]);
    floor = Math.max(floor, g.height(x + v[0], z + v[2]) - v[1]);
  }
  return { position: [x, floor + 0.002, z], rotation };
}

/** Locate a vertical face. A box adjoining a ramp has no step at that end. */
export function riser(g: Ground, x: number, z: number, radius: number) {
  for (const p of g.features) {
    if (p.type !== 'box') continue;
    for (let axis=0;axis<2;axis++) {
      const along = axis ? x : z;
      if (along < p.min[1-axis] || along > p.max[1-axis]) continue;
      for (let sign=-1;sign<=1;sign+=2) {
        const a = sign < 0 ? p.min[axis] : p.max[axis];
        const d = sign*((axis ? z : x)-a);
        if (Math.abs(d)>=radius) continue;
        const test = a+0.001*sign;
        const base = axis ? g.height(x,test) : g.height(test,z);
        if (p.height-base>=0.07) return { axis, sign, d, base, height:p.height };
      }
    }
  }
}

/** Let the ball of the foot press the upper tread. An isolated lug at
 * the edge can support the sole at rest and slip off as the heel turns. */
export function pushOff(r: RigInstance, g: Ground, x: number, z: number, heading: number, advance?: Travel): Target {
  const spot = foothold(r,g,x,z,heading);
  const k = r.measurements.footLength/0.286;
  const ball = 0.15*k;
  const bx = x+Math.sin(heading)*ball, bz = z+Math.cos(heading)*ball;
  const face = riser(g,bx,bz,0.3*k);
  if (!face) return spot;
  // A pivot that will bring the hips back over the high tread can
  // drag the toe along the corner as the pushing leg straightens.
  // If the ball is within reach of the tread, use it for the push.
  const back = advance && face.d<0.118*k && face.d>0 &&
    face.sign*(face.axis ? advance.z-bz : advance.x-bx)+face.d<0;
  if (!back && spot.position[1]<face.base+0.03) {
    const near = riser(g,x,z,0.12*k);
    return near ? foothold(r,g,x,z,heading,true) : spot;
  }
  const distance = clamp(face.d+0.026*k,0,0.23*k);
  if (distance===0) return foothold(r,g,x,z,heading,true);
  const travel = -face.sign*distance;
  return {
    position:[x+(face.axis ? 0 : travel),face.height+0.002,z+(face.axis ? travel : 0)],
    rotation:yaw(heading),
  };
}

/** Choose a tread that can hold the boot. A landing below a riser needs
 * room behind the heel as it descends. Measure along the face normal so
 * that even a path almost parallel to the step can move out of trouble. */
function onTread(g: Ground, x: number, z: number, heading: number, k: number) {
  const sx = Math.sin(heading), sz = Math.cos(heading);
  const c = [x+sx*0.08*k,z+sz*0.08*k];
  const face = riser(g,c[0],c[1],0.42);
  if (face) {
    const { axis, sign, d } = face;
    const forward = sign*(axis ? sz : sx);
    const along = Math.abs(forward);
    const extent = k*(0.059*Math.abs(axis ? sx : sz)+0.15*along);
    const high = -extent + 0.035*k*along;
    // Leave room for the heel sweep below the step. Favour the lower
    // tread when staying up would force a long reach behind the hip.
    const low = extent + k*(0.022+(forward<0 ? 0.102 : 0.186)*along);
    if (d > high && d < low) c[axis] += sign*((d-high < (low-d)*0.68 ? high : low)-d);
  }
  return [c[0]-sx*0.08*k,c[1]-sz*0.08*k];
}

function plant(r: RigInstance, g: Ground, t: Travel, s: Side, ahead: number) {
  const lead = t.speed * strideTime(t.speed);
  const [px,,pz] = offset(t, hand(s) * r.measurements.hipWidth * 0.45, (ahead + 0.22) * lead);
  const heading = t.yaw + hand(s)*0.053;
  const k = r.measurements.footLength/0.286;
  const [x,z] = onTread(g,px,pz,heading,k);
  function quality(anchor: Target) {
    let gap = 0;
    for (const z of [-0.025,0.154,0.191]) {
      const [x,y,w] = plus(anchor.position, quatRotate(anchor.rotation,[0,0,z*k]));
      gap = Math.max(gap, (y - g.height(x,w)) * (z < 0 ? 0.4 : 1));
    }
    return gap;
  }
  // A heel hanging over the lip is usable. A toe hanging over it leaves
  // nothing to push off against. Search the neighbouring strip of tread.
  let best = foothold(r,g,x,z,heading);
  let cost = quality(best);
  if (cost > 0.025) {
    for (const d of [-0.04,0.04,-0.08,0.08,-0.12,0.12,-0.16,0.16,-0.2,0.2]) {
      const spot = foothold(r,g,x + Math.sin(heading)*d,z + Math.cos(heading)*d,heading);
      const price = quality(spot) + 0.15*Math.abs(d);
      if (price < cost) { cost = price; best = spot; }
    }
  }
  return best;
}

export function startStride(r: RigInstance, g: Ground, t: Travel, phase = 0): Stride {
  const init = (s: Side) => plant(r, g, t, s, -footPhase(phase, s));
  const goal = (s: Side) => plant(r,g,t,s,2-footPhase(phase,s));
  return {
    phase, speed:t.speed, rest:t.speed===0 ? 4 : 0, plantedYaw:{ l:t.yaw,r:t.yaw },
    feet: { l: init('l'), r: init('r') }, goal:{ l:goal('l'),r:goal('r') },
  };
}

function twist(q: Quat, facing: number) {
  const [x,,z] = quatRotate(q,[1,0,0]);
  const d = facing-Math.atan2(-z,x);
  return Math.atan2(Math.sin(d),Math.cos(d));
}

// Near a tread edge the reachable landing can change by a whole
// boot length. Limit the correction increasingly as the foot descends.
function retarget(g: Ground, t: Travel, goal: Target, next: Target, blend: number, u: number) {
  const rise = Math.abs(next.position[1]-goal.position[1]);
  const distance = Math.hypot(...minus(goal.position,next.position));
  const stone = (rise>0.055 || (u>1.05 && distance>0.04)) && g.near(t.x,t.z,2).features.some(f=>f.type==='ellipsoid');
  const slow = rise>0.055 && (stone || riser(g,t.x,t.z,2))
    ? ease(0.055,0.14,rise)*ease(1.05,1.32,u) : 0;
  const amount = blend*(1-0.64*slow);
  const limit = 0.112+0.15*ease(1.5,1.1,u)+1.55*ease(1.13,0.87,u);
  // A change of speed can move the best landing across a rock in
  // one tick. Leave room for the knee to follow the new ankle path.
  const bound = stone ? limit*(1-0.58*ease(1.05,1.32,u)) :
    rise>0.066 && u>1 ? Math.min(limit,0.154) : limit;
  const bounded = smoothMin(distance*amount,bound,Math.min(0.07,bound*0.68));
  return blendTarget(goal,next,distance>1e-6 ? bounded/distance : amount);
}

// Pick one tread for the last part of the swing. A turn that would
// leave the hip above the step needs a support on top of it as well.
function landingOnStep(
  r: Footwear, g: Ground, t: Travel, side: Side, goal: Target, turn: number, toLoad: number, gain: number,
) {
  const [x,,z] = goal.position;
  const face = riser(g,x,z,0.47);
  if (!face) return;
  // A braking runner can already be at a stop before this heel lands.
  // Place the last step within reach of the non-travelling hip.
  if (gain < -0.07 && Math.abs(turn)<0.1 && t.speed>=1.6 && t.speed<2.8) {
    // At the present rate of braking, the next contact can be
    // the final one. Aim for the resting hip on either tread.
    const ticks = Math.min(toLoad,-t.speed/gain);
    const reach = ticks*(t.speed+0.5*gain*(ticks+1))/60;
    return plant(r,g,t,side,reach/(t.speed*strideTime(t.speed))-0.22);
  }
  if (t.speed<1.6) return plant(r,g,t,side,0.65);
  const heading = t.yaw+hand(side)*0.053+clamp(turn,-1.12,1.12);
  const target = foothold(r,g,x,z,heading,true);
  if ((Math.abs(turn)<=0.21 && gain<=0.01) || target.position[1]>=face.base+0.03) return target;
  const { axis,sign,d } = face;
  const yaw = t.yaw+clamp(turn*0.76,-0.75,0.75);
  // During a start, the hip can cross the riser even on a straight
  // approach. Project to mid-stance with bounded acceleration.
  const speed = t.speed+Math.min(1.05,0.5*toLoad*Math.max(0,gain));
  const hip = offset({ ...t,yaw },hand(side)*r.measurements.hipWidth*0.45,toLoad*speed/60);
  const level = d+sign*(axis ? hip[2]-z : hip[0]-x);
  // A turn shortens the forward stride. Keep up to a boot length
  // of extra room on the high side as the direction changes.
  if (level>=-0.01+0.23*ease(0.12,0.62,Math.abs(turn))) return target;
  const shift = -sign*(d+0.1);
  return foothold(r,g,x+(axis ? 0 : shift),z+(axis ? shift : 0),heading,true);
}

// Recompute the normal after a late change of direction. On a rock
// the corner of the rectangular planning footprint can miss the boot.
// Check the actual sole in its landing attitude on those last ticks.
function settleOnSurface(r: Footwear, g: Ground, current: Target, side: Side, u: number) {
  const [x,,z] = current.position;
  const goal = foothold(r,g,x,z,-twist(current.rotation,0));
  const patch = g.near(x,z,0.31);
  if (r.solePoints && r.outsole && patch.features.some(f=>f.type==='ellipsoid')) {
    const height = r.outsole(0)[1];
    let floor = -Infinity;
    for (const [px,py,pz] of r.solePoints) {
      const v = quatRotate(goal.rotation,[-hand(side)*px,py+height,pz]);
      floor = Math.max(floor,patch.height(x+v[0],z+v[2])-v[1]);
    }
    goal.position[1] = floor+0.002;
  }
  return blendTarget(current,goal,ease(1.68,1.96,u));
}

export function advanceStride(r: Footwear, g: Ground, t: Travel, stride: Stride, turn = 0, rate = 0) {
  const gain = t.speed-stride.speed;
  stride.speed = t.speed;
  const delta = (1+1.85*Math.abs(rate)) / (60 * strideTime(t.speed));
  // A standing runner can push off either foot. Step into the
  // turn while the outside boot stays planted through the transfer.
  if (stride.rest>=4) {
    if (t.speed===0) return;
    stride.landing = undefined;
    stride.phase = turn+rate>0 ? 1.65 : 0.65;
    stride.support = turn+rate>0 ? 'r' : 'l';
  }
  stride.rest = t.speed===0 ? stride.rest+delta : 0;
  stride.phase = (stride.phase + delta) % 2;
  for (const side of SIDES) {
    const u = footPhase(stride.phase, side);
    if (stride.support===side) {
      if (u>1 || u<0.24) continue;
      stride.support = undefined;
    }
    if (u < delta) {
      stride.landing = undefined;
      stride.feet[side] = stride.goal[side];
      stride.plantedYaw[side] = t.yaw;
    }
    if (u < stance) continue;
    const blend = (0.32+0.30*ease(2.1,3.2,t.speed))*ease(1.94,1.1,u);
    // Aim into the bend, reducing the prediction horizon as the foot
    // approaches contact. Bound the lead when a new turn starts.
    const ahead = (2-u+0.22)/delta;
    const turnLimit = Math.abs(rate)*Math.min(5,ahead*0.58);
    const facing = t.yaw + Math.max(-turnLimit,Math.min(turnLimit,turn*0.8));
    if (blend>0) {
      const next = plant(r,g,{ ...t,yaw:facing },side,2-u);
      // Keep a useful stance when stopping. A tiny shuffle cannot
      // clear the ground and only destabilizes the loaded boot.
      const foot = stride.feet[side];
      if (t.speed===0 && stride.goal[side]===foot && Math.hypot(...minus(next.position,foot.position))<0.042) continue;
      stride.goal[side] = retarget(g,t,stride.goal[side],next,blend,u);
    }
    const descend = 1.46;
    if (u>=descend) {
      if (u-delta<descend) {
        stride.adjusted = undefined;
        stride.landing = landingOnStep(r,g,t,side,stride.goal[side],turn,(2.28-u)/delta,gain);
      }
      // A sharp bend can start after choosing a lower tread. If
      // the foot is still high, reconsider a landing out of reach.
      if (stride.landing && u-delta>=descend && u<1.665 && Math.abs(turn)>0.42) {
        const [px,,pz] = offset(t,0,t.speed*0.12);
        const high = Math.max(g.envelope(t.x,t.z,1.8),g.envelope(px,pz,1.8));
        const late = landingOnStep(r,g,t,side,stride.landing,turn,(2.28-u)/delta,gain);
        if (late && Math.min(high,late.position[1])>stride.landing.position[1]+0.08) {
          stride.landing = late;
          // Ease over the remaining swing. Starting midway through
          // the old curve would move the foot sideways in one tick.
          stride.adjusted = Math.max(descend,u-1.69*delta);
        }
      }
      if (stride.landing) {
        const from = stride.adjusted ?? descend;
        const until = stride.adjusted ? 1.98 : 1.94;
        const a = ease(from,until,u-delta);
        const b = ease(from,until,u);
        const weight = b>=1 ? 1 : (b-a)/(1-a);
        stride.goal[side] = blendTarget(stride.goal[side],stride.landing,weight);
        continue;
      }
    }
    // A boot can still turn to face the bend on the way down.
    if (Math.abs(rate)>0.001) {
      const q = stride.goal[side].rotation;
      const aim = t.yaw + hand(side)*0.053 + clamp(turn,-0.53,0.53);
      const change = clamp(0.44*twist(q,aim),-0.145,0.145)*ease(1.15,1.55,u)*ease(2.08,1.7,u);
      stride.goal[side].rotation = quatMultiply(q,yaw(change));
    }
    if (u>1.68 && !riser(g,t.x,t.z,2)) stride.goal[side] = settleOnSurface(r,g,stride.goal[side],side,u);
  }
}

// Fraction of swing, extra lift in metres above the two ankle positions,
// pitch beyond the rotation between take-off and strike, and toe flex.
const swingArc: Curve = { keys: [
  [0,0,0,38], [0.07,0.056,13,35], [0.17,0.145,34,19], [0.31,0.225,55,7],
  [0.45,0.232,58,1], [0.66,0.17,34,0], [0.83,0.089,3,0], [0.93,0.028,-3,0], [1,0,0,0],
].map(([t,...value]) => ({ t, value, kind:'through' })) };

function boot(r: RigInstance, g: Ground, t: Travel, stride: Stride, s: Side) {
  const u = footPhase(stride.phase, s);
  const run = ease(0, 2.5, t.speed);
  let anchor = stride.feet[s];
  if (stride.support===s) return { ...shoe(r,anchor,0),bend:0 };
  if (u > 0.33) {
    // Roll onto the ball, then pivot in the local tangent plane.
    // Resolve the angle on the branch that contained the planted
    // boot. A reversal can take the pelvis just past half a turn.
    const facing = stride.plantedYaw[s];
    const delta = t.yaw-facing+twist(anchor.rotation,facing+hand(s)*0.053);
    const turn = delta*ease(0.04,0.48,Math.abs(delta))*ease(0.33,1.16,u);
    const pivot: Vec3 = [0,0,0.174*r.measurements.footLength/0.286];
    const rotation = quatMultiply(anchor.rotation,yaw(turn));
    const shift = minus(quatRotate(anchor.rotation,pivot),quatRotate(rotation,pivot));
    anchor = { rotation,position:plus(anchor.position,shift) };
  }
  const toe = 38 * DEG * run;
  if (u < stance) {
    const a = toe*ease(0.32, stance, u) - 7*DEG*run*ease(0.14, 0, u);
    return { ...shoe(r, anchor, a), bend: -Math.max(0, a) };
  }
  const next = stride.goal[s];
  const v = (u - stance) / (2 - stance);
  const target = blendTarget(shoe(r, anchor, toe), shoe(r, next, -7*DEG*run), ease(0, 1, v));
  const [lift, kick, flex] = sampleCurve(swingArc, v);
  target.rotation = quatMultiply(target.rotation, pitch(kick * DEG * run));
  const k = scaleOf(r);
  // A braking step must still clear the ground as speed tends to zero.
  // Once both anchors are home there is no more swing in the idle stance.
  const path = minus(next.position,anchor.position);
  const distance = Math.hypot(path[0],path[2]);
  const step = 0.063+0.052*ease(0.045,0.26,distance+2*Math.abs(path[1]));
  const settle = step*ease(0.004,0.052,distance)*Math.sin(Math.PI*v);
  target.position[1] += k * (run*lift + (1-run)*settle*(stride.support ? ease(0,0.94,t.speed) : 1));
  // On a bend the straight chord between contacts leaves the moving hip
  // to the outside. Bring the free ankle back under the runner.
  const [hx,,hz] = offset(t,hand(s)*r.measurements.hipWidth*0.5,-0.035*k);
  const dx = target.position[0]-hx, dz = target.position[2]-hz;
  const span = Math.hypot(dx,dz);
  const reach = smoothMin(span,0.48*k,0.14*k);
  const pull = ease(stance,1.0,u)*ease(1.9,1.47,u)*(span-reach)/Math.max(span,0.001);
  target.position[0] -= pull*dx;
  target.position[2] -= pull*dz;
  const [x,,z] = target.position;
  const passing = ease(0, 0.32, v) * ease(1, 0.63, v);
  const sole = r.restWorld[JOINT_INDEX['foot.l'] * 12 + 10];
  const tip = quatRotate(target.rotation,[0,-sole*0.84,0.215*r.measurements.footLength/0.286]);
  const ahead = g.envelope(x+tip[0],z+tip[2],3.5,0.68) - tip[1] + 0.032*k;
  // Match clearance to the speed at the step. The final placement
  // on the same tread needs neither a running kick nor a high knee.
  const effort = run+(1-run)*ease(0.01,0.13,Math.abs(path[1]));
  const centre = g.envelope(x,z,3.8,0.68) + k * (0.122 + 0.15 * effort * ease(0.86, 0.52, v));
  const over = -smoothMin(-centre,-ahead,0.054*k);
  const swing = run+(1-run)*(stride.support ? ease(0,1.5,t.speed) : ease(0.06,0.28,distance));
  target.position[1] -= swing * passing * smoothMin(0, target.position[1] - over, 0.035);
  // Descending from a ledge, carry the heel past the corner before
  // dropping to the next tread. Both endpoints of the tick can clear
  // while the chord of the moving boot still cuts through the lip.
  if (v>0.58 && path[1]<-0.055) {
    const face = riser(g,next.position[0],next.position[2],0.45*k);
    const near = face ? ease(0.45*k,0.31*k,Math.abs(face.d)) : 0;
    target.position[1] += 0.032*run*k*near*ease(0.055,0.15,-path[1])*ease(0.58,0.825,v)*ease(0.99,0.825,v);
  }
  return { ...target, bend: -flex*DEG*run };
}

const relaxed = score(0);

function upper(run: number, swing: number) {
  const row = relaxed.slice();
  row.splice(0, 10, 98, 3+4*run, 2.5*swing, 6*swing, 3+4*run, -2*swing, -12*swing, -5-6*run, 0, 4*swing);
  for (const s of SIDES) {
    const f = swing * hand(s);
    // Open the returning arm beside the hip. The pouch is always on
    // the right, whichever shoulder leads the next roll.
    const flare = 10+(s==='r' ? 17 : 8)*(1-f)/2;
    row.splice(s === 'r' ? 24 : 33, 9, 5*f, 1, -6+37*f, flare, -8-6*f, 22+63*run+15*f, 15, 3, 0);
  }
  return poseAt(0, row).local;
}

// The upper-body jog is a continuous one-parameter curve at cruising
// speed. Tabulate its local rotations once. Foot placement, phase,
// twist, pelvis position and terrain are evaluated for this tick.
const bins = 64;
const driveKeys = Array.from({length:bins+1},(_,i) => upper(1,i*2/bins-1));
const standing = upper(0,0);

function drive(run: number, swing: number) {
  if (run === 0) return standing.slice();
  if (run < 1) return upper(run,swing);
  const x = (1+swing)*bins/2;
  const i = Math.min(bins-1,Math.floor(x)), t = x-i;
  const a = driveKeys[i], b = driveKeys[i+1];
  const result = new Float32Array(a.length);
  for (let j=0;j<a.length;j+=4) {
    const x = a[j]+(b[j]-a[j])*t, y = a[j+1]+(b[j+1]-a[j+1])*t;
    const z = a[j+2]+(b[j+2]-a[j+2])*t, w = a[j+3]+(b[j+3]-a[j+3])*t;
    const k = 1/Math.sqrt(x*x+y*y+z*z+w*w);
    result[j] = x*k;
    result[j+1] = y*k;
    result[j+2] = z*k;
    result[j+3] = w*k;
  }
  return result;
}

function smoothMin(a: number, b: number, width: number) {
  const h = Math.max(0, width - Math.abs(a-b));
  return Math.min(a,b) - h*h/(4*width);
}

/** A short moving support patch carries the pelvis over a lip. */
export function trackHeight(g: Ground, t: Travel) {
  // Integrate a triangular kernel across the riser. A finite set of
  // samples along the heading can all cross at once in a shallow cut.
  const radius = 0.47;
  const face = riser(g,t.x,t.z,radius);
  if (face) {
    const { base, height, d } = face;
    const part = 0.5*(1-Math.abs(d)/radius)**2;
    return base+(height-base)*(d<0 ? 1-part : part);
  }
  let sum = 0;
  for (let i=-6; i<=6; i++) {
    const [x,,z] = offset(t,0,i*0.067);
    sum += (7-Math.abs(i))*g.height(x,z);
  }
  return sum/49;
}

/** The arm drive and opposite pelvis twist share the continuous gait phase.
 * Each ankle tracks the same point during load, including the downhill step. */
export function jogging(r: RigInstance, g: Ground, t: Travel, stride: Stride): Pose {
  const run = ease(0, 2.5, t.speed);
  // A jog needs bend in reserve at either knee. As the runner settles,
  // keep the support constraint but stand up into the available reach.
  const edge = run<1 ? riser(g,t.x,t.z,0.6) : undefined;
  const settle = (1-run)*(edge ? 0.4+0.6*ease(0,0.6,Math.abs(edge.d)) : 1);
  const swing = Math.cos(Math.PI * (stride.phase + 0.14)) * run;
  const pulse = Math.cos(Math.PI * 2 * (stride.phase - 0.25)) * run;
  const pose: Pose = {
    root:{ rotation:[0,0,0,1],position:[0,0,0] },
    local:drive(run,swing),
  };
  const heading = yaw(t.yaw);
  const k = scaleOf(r);
  const right = boot(r, g, t, stride, 'r'), left = boot(r, g, t, stride, 'l');
  const foot = { r: right, l: left };
  const floor = trackHeight(g,t);
  const pelvis = offset(t, -0.013*swing*k, -0.039*k*run);
  pelvis[1] = floor + r.measurements.pelvisHeight - k * (0.015 + 0.039*run + 0.034*pulse - 0.011*settle);
  const leg = r.measurements.legLength - r.restWorld[12*JOINT_INDEX['foot.r'] + 10];
  const hips = quatMultiply(heading, local(pose,'pelvis'));
  for (const s of SIDES) {
    const ankle = foot[s].position;
    // A boot set back from the lip must start upward sooner. Compare
    // its actual reach with the unmodified stride at this phase.
    const u = footPhase(stride.phase,s);
    const turn = twist(stride.feet[s].rotation,t.yaw+hand(s)*0.053);
    // Pivoting across the flank of a rock needs an earlier release.
    if (u>0.32 && u<0.92 && Math.abs(turn)>0.33) {
      const normal = quatRotate(stride.feet[s].rotation,[0,1,0]);
      const grade = ease(0.989,0.942,normal[1]);
      ankle[1] += 0.024*grade*ease(0.33,1.18,Math.abs(turn))*ease(0.32,0.64,u)*ease(0.92,0.64,u)*run;
    }
    if (u>0.27 && u<1.04 && Math.abs(turn)>0.08) {
      const prev = stride.feet[s];
      const ball = plus(prev.position,quatRotate(prev.rotation,[0,0,0.162*k]));
      const face = riser(g,ball[0],ball[2],0.21*k);
      if (face && prev.position[1]<face.base+0.08) {
        const d = face.d+face.sign*(face.axis ? t.z-ball[2] : t.x-ball[0]);
        const clear = ease(0.21,0.115,face.d/k)*Math.max(ease(0.24,-0.16,d),ease(0.16,0.09,face.d/k));
        ankle[1] += 0.16*clear*ease(0.06,0.69,Math.abs(turn))*ease(0.27,0.61,u)*ease(1.04,0.72,u)*run;
      }
    }
    let late = 0;
    if (u > 0.12 && u < 1.18 && t.speed > 2.65) {
      const prev = stride.feet[s].position;
      const front = offset(t,0,0.36);
      const rise = g.envelope(front[0],front[2],0.7)-prev[1];
      const leap = ease(0.06,0.15,rise)*ease(0.29,0.83,u)*ease(1.18,0.75,u);
      const back = (t.x-prev[0])*Math.sin(t.yaw)+(t.z-prev[2])*Math.cos(t.yaw);
      const lag = back-(u-0.22)*strideTime(t.speed)*t.speed;
      late = ease(0.06,0.2,lag)*ease(2.65,3.2,t.speed)*ease(0.12,0.51,u);
      // On a pivot this foot is already lifting away from the riser.
      // Its lag along the new heading disappears as the turn finishes.
      const forward = 1-0.64*ease(0.52,1.58,Math.abs(turn));
      ankle[1] += leap*forward*0.118*ease(2.65,3.8,t.speed)*ease(0,0.124,lag);
    }
    const hip = quatRotate(hips, [hand(s)*r.measurements.hipWidth/2, r.measurements.legLength-r.measurements.pelvisHeight, 0]);
    const dx = ankle[0]-pelvis[0]-hip[0], dz = ankle[2]-pelvis[2]-hip[2];
    const span = Math.hypot(dx,dz);
    // Push off early if a sharp change of direction is taking the
    // supporting leg outside its reach. Lead with the vertical motion.
    const release = ease(0.08,0.50,u)*ease(1.0,0.82,u)*Math.max(late,ease(0.06,0.68,Math.abs(turn)));
    const pull = release*(span-smoothMin(span,0.51*k,0.155*k));
    const extra = pull*pull/(pull+0.023*k);
    ankle[1] += 0.43*pull+0.003*ease(0,0.038*k,pull);
    const dist = span-extra;
    const fraction = extra/Math.max(0.001,span);
    ankle[0] -= dx*fraction;
    ankle[2] -= dz*fraction;
    const high = ankle[1] - hip[1] + Math.sqrt(Math.max(0.23*k*k, (leg-(0.022-0.014*settle)*k)**2 - dist**2));
    pelvis[1] = smoothMin(pelvis[1], high, (0.145-0.124*settle)*k);
  }
  pose.root = { rotation: heading, position: minus(pelvis, [0,r.measurements.pelvisHeight,0]) };
  const world = forward(pose, r);
  for (const s of SIDES) {
    // Let the knee share the turn. Dampen small deviations due to
    // the local surface normal when jogging across a slope.
    const d = twist(foot[s].rotation,t.yaw+hand(s)*0.053);
    const plane = t.yaw + hand(s)*0.095 - 0.58*d*d*d/(0.014+d*d);
    projectLimb(pose, r, world, `leg.${s}`, foot[s], yaw(plane));
    pose.local.set(pitch(foot[s].bend), 4*JOINT_INDEX[`toe.${s}`]);
  }
  return pose;
}
