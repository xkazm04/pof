import {
  centreOfMass, GRAVITY, JOINT_NAMES, jointPosition, jointRotation, quatConjugate, quatMultiply,
  worldJoints, type JointName, type Pose, type Quat, type Vec3,
} from '@pof-std/engine-motion';
import { bagDeflection } from '@pof-std/engine-character';
import { course, DEG, horizontalAcceleration, LAST, playback, rig } from './rollScore.ts';
import { overlap } from './rollOverlap.ts';

const mag = (v:Vec3)=>Math.hypot(...v);
const dot = (a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub = (a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const minus = (path:Vec3[])=>path.slice(1).map((b,j)=>sub(b,path[j]));
const peak = (values:number[])=>{
  const value = Math.max(...values);
  return {value,tick:values.indexOf(value)};
};
function local(p:Pose,j:number):Quat {
  return [p.local[j*4],p.local[j*4+1],p.local[j*4+2],p.local[j*4+3]];
}

/** Parent-relative shortest rotation vector, in degrees. Using atan2
 * avoids amplifying Float32 roundoff near identical orientations. */
export function angularStep(a:Quat,b:Quat):Vec3 {
  const [x,y,z,w] = quatMultiply(quatConjugate(a),b);
  const sine = Math.hypot(x,y,z);
  if (!sine) return [0,0,0];
  const k = 2*Math.atan2(sine,Math.abs(w))*(w<0?-1:1)/(DEG*sine);
  return [x*k,y*k,z*k];
}

/** Backwards for just one frame, then immediately forwards again.
 * A single extremum in a swing is a normal change of direction. */
export function oneTickReversals(steps:Vec3[]) {
  const ticks:number[] = [];
  for (let i=1;i<steps.length-1;i++) {
    if (dot(steps[i-1],steps[i])<0 && dot(steps[i],steps[i+1])<0) ticks.push(i+1);
  }
  return ticks;
}

function articulation(poses:Pose[]) {
  const worlds = poses.map(p=>worldJoints(p,rig));
  const results = JOINT_NAMES.map((name,i)=>{
    const step = poses.slice(1).map((b,t)=>angularStep(local(poses[t],i),local(b,i)));
    const positions = worlds.map(w=>jointPosition(w,name));
    const global = worlds.map(w=>jointRotation(w,name));
    const turns = global.slice(1).map((b,t)=>angularStep(global[t],b));
    const max = peak([0,...step.map(mag)]);
    const combined = peak([0,...turns.map(mag)]);
    return {
      name, peakDegrees:max.value, tick:max.tick, rotationReversals:oneTickReversals(step),
      positionReversals:oneTickReversals(minus(positions)),
      worldRotationReversals:oneTickReversals(turns),
      worldPeakDegrees:combined.value, worldPeakTick:combined.tick,
    };
  });
  const reversals = results.reduce((s,j)=>s+j.rotationReversals.length+j.positionReversals.length+j.worldRotationReversals.length,0);
  const spin = results.reduce((a,b)=>a.worldPeakDegrees>b.worldPeakDegrees?a:b);
  const cumulative = worlds.map(w=>jointRotation(w,spin.name));
  const spinTrace = cumulative.slice(1).map((b,t)=>mag(angularStep(cumulative[t],b)));
  const worst = results.reduce((a,b)=>a.peakDegrees>b.peakDegrees?a:b);
  return {
    rotation: {
      boundDegreesPerTick:12, maxDegreesPerTick:worst.peakDegrees, joint:worst.name, tick:worst.tick,
      pass:worst.peakDegrees<=12,
      combined:{
        joint:spin.name,tick:spin.worldPeakTick,degrees:spin.worldPeakDegrees,
        stepsFromTick1:spinTrace,
        method:'World orientation includes the sum of parent motions. The 12 degree check applies to each local joint. See the trace for the fastest combined turn.',
      },
      method:'Geodesic angle between consecutive parent-relative quaternions at 60 Hz. Pelvis includes the full roll.',
    },
    reversals: {
      boundMax:0, count:reversals, pass:reversals===0, measurements:results,
      method:'One local rotation step, combined world rotation step or world displacement points against both adjacent steps. No magnitude cutoff.',
    },
  };
}

function range(data:number[]) {
  const steps = data.slice(1).map((v,i)=>v-data[i]);
  const fastest = peak([0,...steps.map(Math.abs)]);
  const change = peak([0,...steps.slice(1).map((v,i)=>Math.abs(v-steps[i]))]);
  const reversals = oneTickReversals(steps.map(v=>[v,0,0]));
  return {
    min:Math.min(...data), max:Math.max(...data), peakStep:fastest.value, peakTick:fastest.tick,
    peakAcceleration:change.value, accelerationTick:change.tick, reversals,
  };
}

/** Treat the odd frames of the slow cut as full-fledged poses. Repeat
 * at successively shorter intervals to catch small interpolation loops
 * in near-stationary joint centres, orientations and accessory hinges. */
export function betweenKeys(rows:number[][]) {
  const action = playback(rows);
  const lag = overlap(rows);
  const rates = [2,4,8,16].map(n=>{
    const poses = Array.from({length:LAST*n+1},(_,i)=>action.pose(i/n));
    const {rotation,reversals} = articulation(poses);
    const swings = poses.map((pose,i)=>{
      const {hair,hairTip,bag} = lag(i/n);
      return [hair,hairTip,bagDeflection(worldJoints(pose,rig),bag)];
    });
    const hinges = ['hair','hairTip','bag'].map((name,k)=>({
      name, samples:range(swings.map(v=>v[k])).reversals,
    }));
    const count = reversals.count+hinges.reduce((s,h)=>s+h.samples.length,0);
    const joints = reversals.measurements.filter(r=>
      r.rotationReversals.length || r.positionReversals.length || r.worldRotationReversals.length);
    return {
      hz:60*n, samples:poses.length, count, joints, hinges,
      stepDegrees:rotation.maxDegreesPerTick, joint:rotation.joint, tick:rotation.tick/n,
    };
  });
  const count = rates.reduce((s,r)=>s+r.count,0);
  return {
    boundMax:0, count, rates, pass:count===0,
    method:'Repeat the 60 Hz one-step reversal tests at each rate. Include all joints and all three hinges. Reversal indices count samples at that rate. Peak local step tick is in film frames.',
  };
}

function form(poses:Pose[],rows:number[][]) {
  const worlds = poses.map(p=>worldJoints(p,rig));
  const sw = overlap(rows);
  const hair = range(worlds.map((_,t)=>sw(t).hair));
  const hairTip = range(worlds.map((_,t)=>sw(t).hairTip));
  const bag = range(worlds.map((w,t)=>bagDeflection(w,sw(t).bag)));
  const maxStep = Math.max(hair.peakStep,hairTip.peakStep,bag.peakStep);
  const reversals = hair.reversals.length+hairTip.reversals.length+bag.reversals.length;
  const span = (k:number)=>peak(rows.map(v=>v[k]));
  const knees = {right:span(13),left:span(20)};
  const hips = {right:span(10),left:span(17)};
  const deepest = rows.map(r=>r[10]+r[13]+r[17]+r[20]+r[4]+r[7]);
  const curl = span(4), neck = span(7);
  const close = peak(deepest.slice(46,57)).tick+46;
  const distance = (t:number,a:JointName,b:JointName)=>
    1000*mag(sub(jointPosition(worlds[t],a),jointPosition(worlds[t],b)));
  const kneeMax = Math.max(knees.left.value,knees.right.value);
  const hipMax = Math.max(hips.left.value,hips.right.value);
  return {
    flexion: {
      boundKneeExclusiveMinDegrees:140,boundHipExclusiveMinDegrees:120,
      kneeMax,hipMax,knees,hips,totalSpineCurl:curl,neckAndHeadNod:neck,
      method:'Anatomical flexion controls in degrees, excluding hip abduction and twist. Peak on either side.',
      pass:kneeMax>140 && hipMax>120 && curl.value>0 && neck.value>0,
    },
    tuck: {
      tick:close,method:'Maximum summed bilateral hip, knee, spine and neck flexion during the shoulder-to-hip transfer.',
      leftKneeToChestMm:distance(close,'shin.l','chest'),rightKneeToChestMm:distance(close,'shin.r','chest'),
      leftAnkleToPelvisMm:distance(close,'foot.l','pelvis'),rightAnkleToPelvisMm:distance(close,'foot.r','pelvis'),
    },
    overlap: {
      boundMaxStepDegrees:12,maxStep,boundReversals:0,reversals,hair,hairTip,bag,
      pass:maxStep<=12 && reversals===0,
      method:'Hinge degrees at 60 Hz including belt lift. Peak acceleration in degrees per tick squared. Count a step opposed to both neighbours as a reversal.',
      columns:['tick','hair','hairTip','bag'],
      traceDegrees:worlds.map((w,t)=>[t,sw(t).hair,sw(t).hairTip,bagDeflection(w,sw(t).bag)]),
    },
  };
}

// Compare left and right derivatives at every internal knot, with
// independent second-order one-sided stencils. Check the actual FK mass
// centre against this continuous path separately at quarter ticks.
function continuity(point:(t:number)=>Vec3) {
  const h = 0.0005;
  const discrepancies = [0];
  for (let t=1;t<LAST;t++) {
    const centre = point(t);
    const before = point(t-h), before2 = point(t-2*h);
    const after = point(t+h), after2 = point(t+2*h);
    const miss = centre.map((v,k)=>
      (6*v-4*(before[k]+after[k])+before2[k]+after2[k])*60/(2*h));
    discrepancies.push(Math.hypot(...miss));
  }
  return peak(discrepancies);
}

// Compare the resultant horizontal acceleration to the vertical force
// per kg. A ratio above unity would need more tangential than normal
// force. This checks feasibility of the total force only.
function traction(loads:number[]) {
  let peakRatio = 0, tick = 0, free = 0, maxFreeAcceleration = 0;
  const rate = 16;
  for (let k=0;k<=LAST*rate;k++) {
    const t = k/rate, i = Math.min(LAST-1,Math.floor(t)), b = t-i;
    const support = GRAVITY*((1-b)*loads[i]+b*loads[i+1]);
    const planar = mag(horizontalAcceleration(t));
    if (support<=1e-7) {
      free++;
      maxFreeAcceleration = Math.max(maxFreeAcceleration,planar);
    } else if (planar>peakRatio*support) {
      peakRatio = planar/support;
      tick = t;
    }
  }
  return {
    boundHorizontalToVertical:1,peakHorizontalToVertical:peakRatio,tick,
    boundFreeAccelerationMps2:1e-7,maxFreeAccelerationMps2:maxFreeAcceleration,
    rateHz:60*rate,samples:LAST*rate+1,unloadedSamples:free,
    method:'Resultant horizontal force divided by vertical ground reaction inferred from the COM path. Local plausibility check. Measure planar acceleration directly below 1e-7 N/kg vertical support.',
    pass:peakRatio<=1 && maxFreeAcceleration<=1e-7,
  };
}

export function kinematics(rows:number[][]) {
  if (rows.length!==LAST+1 || rows.some(r=>r.length!==42 || !r.every(Number.isFinite))) {
    throw new Error('Expected 101 fitted poses with 42 controls each');
  }
  const action = playback(rows);
  const target = (t:number):Vec3=>{
    const [x,,z] = course(t);
    return [x,action.controls(t)[0]/100,z];
  };
  const poses = rows.map((_,t)=>action.pose(t));
  const centres = Array.from({length:LAST*4+1},(_,i)=>centreOfMass(action.pose(i/4),rig));
  const pathErrorMm = 1000*Math.max(...centres.map((p,i)=>mag(sub(p,target(i/4)))));
  const speeds = minus(centres);
  const forward = speeds.map(v=>v[2]*240);
  const heading = peak(speeds.map(v=>Math.atan2(Math.abs(v[0]),v[2])/DEG));
  const trace = centres.filter((_,i)=>!(i%4));
  const steps = minus(trace);
  const discreteLoads = minus(steps).map(v=>1+v[1]*3600/GRAVITY);
  const loads = action.loads;
  const minLoad = Math.min(...loads);
  const maxLoad = peak(loads);
  const roll = trace.slice(25,76);
  const lowest = Math.min(...roll.map(p=>p[1]));
  const speedMiss = continuity(target);
  const meanSpeed = (a:number,b:number)=>(trace[b][2]-trace[a][2])*60/(b-a);
  const approach = meanSpeed(0,25), recovery = meanSpeed(75,LAST);
  const travel = trace[75][2]-trace[25][2];
  const duration = 50/60, full = LAST/60;
  const minSpeed = Math.min(...forward), maxSpeed = Math.max(...forward);
  const drift = Math.max(...trace.map(v=>Math.abs(v[0])));
  const accel = forward.slice(1).map((v,i)=>(v-forward[i])*240);
  const wrongWay = accel.filter((a,i)=>{
    const t = (i+1)/4;
    if (t>=27 && t<=39) return a<-.001;
    if (t>=47 && t<=75) return a>.001;
    return Math.abs(a)>.001;
  }).length;
  return {
    timing: {
      approachSeconds:25/60,rollSeconds:duration,recoverySeconds:(LAST-75)/60,seconds:full,
      boundRollSeconds:[.65,.85],boundSeconds:[1.6,1.8],samples:rows.length,
      pass:duration>=.65 && duration<=.85 && full>=1.6 && full<=1.8,
    },
    travel: {
      boundMetres:[3,3.5],rollMetres:travel,fullMetres:trace[LAST][2]-trace[0][2],
      boundDegrees:5,maxHeadingDegrees:heading.value,intervalFrom:heading.tick/4,lateralMaxMm:1000*drift,
      pass:travel>=3 && travel<=3.5 && heading.value<=5,
    },
    continuity: {
      boundJumpMps:.00001,maxVelocityJumpMps:speedMiss.value,tick:speedMiss.tick,
      boundPathErrorMm:.01,maxMassCentreErrorMm:pathErrorMm,
      method:'C2 cubic heights, integrated smoothstep forward and lateral travel. One-sided derivatives at all 99 internal knots. FK mass centre compared at 240 Hz.',
      pass:speedMiss.value<=.00001 && pathErrorMm<=.01,
    },
    momentum: {
      approachMps:approach,recoveryMps:recovery,minMps:minSpeed,maxMps:maxSpeed,
      boundsJogMps:[3.4,3.6],boundUnplannedSpeedChanges:0,unplannedSpeedChanges:wrongWay,
      pushPeakMps2:Math.max(...accel),brakePeakMps2:Math.min(...accel),
      minHeightM:lowest,lowTick:roll.findIndex(v=>v[1]===lowest)+25,
      minApparentLoad:minLoad,maxApparentLoad:maxLoad.value,peakLoadTick:maxLoad.tick,
      boundMinApparentLoad:-1e-8,loadsAtKnots:loads,
      sampledMinLoad:Math.min(...discreteLoads),sampledMaxLoad:Math.max(...discreteLoads),
      method:'Forward push at 27 to 39, coasting to 47, gradual braking to 75. Count acceleration outside that pattern above 0.001 m/s². Apparent vertical load in body weights is 1 plus spline acceleration divided by gravity. Linear between knots, with 1e-8 numerical tolerance. Also compare centred 60 Hz differences of the FK mass centre.',
      pass:Math.abs(approach-3.5)<=.1 && Math.abs(recovery-3.5)<=.1 && minSpeed>0 && wrongWay===0 && minLoad>=-1e-8,
    },
    traction:traction(loads),
    centreTraceMetres:trace,
    ...articulation(poses),...form(poses,rows),
  };
}
