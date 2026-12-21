/** Inertial follow-through at a hinge, pre-sampled so the film can be scrubbed in either direction. */
import {
  jointPosition, jointRotation, quatConjugate, quatRotate, sampleCurve, springStep, TICK_SECONDS, worldJoints,
  type Curve, type JointName, type SpringParams, type Vec3, type WorldJoints,
} from '@pof-std/engine-motion';
import { bagDeflection } from '@pof-std/engine-character';
import { DEG, poseAt, rig } from './rollScore.ts';

interface Load {
  parent: JointName;
  /** Centre of the load in the parent frame when hanging at rest. */
  centre: Vec3;
  /** Y and Z of that centre relative to the hinge, also in metres. */
  lever: [number, number];
  limits: [number, number];
  spring: SpringParams;
  /** Torque transmitted by a soft tie, in equivalent spring degrees. */
  drive?: number;
  /** Optional outward direction for a load slung around the ribs. */
  outward?: [number,number];
}

const pony: Load = {
  parent: 'head', centre: [0.072,0.036,-0.151], lever: [-0.104,-0.045],
  limits: [-16,31], spring: { frequency: 3.55, damping: 0.50 }, drive: 37,
};

const satchel: Load = {
  parent: 'spine2', centre: [-0.132,-0.041,0.147], lever: [-0.055,0.027],
  outward: [-0.586,0.81], limits: [-19,4], spring: { frequency: 4.1, damping: 0.47 },
};

function swing(worlds: WorldJoints[], load: Load): Curve {
  const { parent, lever: [y,z], spring, limits } = load;
  const length2 = y*y + z*z;
  const omega = 2*Math.PI*spring.frequency;
  const series = worlds.map(w => {
    const p = jointPosition(w,parent);
    const r = quatRotate(jointRotation(w,parent),load.centre);
    return p.map((a,i)=>a+r[i]);
  });
  // Torque per unit mass about X from gravity and the acceleration of
  // the *attached* centre. This includes both spin and linear acceleration.
  const force = series.map((p,t) => {
    if (!t || t===series.length-1) return 0;
    const a = (i: number) => (series[t-1][i]-2*p[i]+series[t+1][i])/(TICK_SECONDS*TICK_SECONDS);
    const q = quatConjugate(jointRotation(worlds[t],parent));
    const local = quatRotate(q,[-a(0),-9.81-a(1),-a(2)]);
    const [nx,nz] = load.outward ?? [0,1];
    return (y*(nx*local[0]+nz*local[2])-z*local[1])/(length2*omega*omega*DEG);
  });
  let state = { position: [0], velocity: [0] } as ReturnType<typeof springStep>;
  return { keys: force.map((f,t) => {
    // Smooth only the load. A stiff impulse at contact should still throw
    // the tail over the next few ticks. The tie imposes soft angular stops.
    const smoothed = ((force[t-2]??f)+4*(force[t-1]??f)+6*f+4*(force[t+1]??f)+(force[t+2]??f))/16;
    const target = load.drive ? load.drive*Math.tanh(smoothed/load.drive) : smoothed;
    state = springStep(state,[target],TICK_SECONDS,spring);
    const x = state.position[0], k = x<0 ? -limits[0] : limits[1];
    return { t, kind: 'through', value: [k*Math.tanh(x/k)] };
  }) };
}

/** The hair clump and the soft gusset both distribute torque over
 * several ticks. The centre tap keeps the peak timed to the impulse. */
function spread(values: number[], weights: number[], floor: number): Curve {
  const centre = (weights.length-1)/2;
  const total = weights.reduce((s,w)=>s+w,0);
  return { keys: values.map((_,t)=>{
    let sum = 0;
    for (let i=0;i<weights.length;i++) {
      const j = Math.max(0,Math.min(values.length-1,t+i-centre));
      sum += weights[i]*values[j];
    }
    return { t,kind:'through',value:[Math.max(floor,sum/total)] };
  }) };
}

/** A slow interval between two faster swings must keep its direction.
 * Limit the through slope with the same ease on each side of the key. */
function evenSwing({keys}: Curve): Curve {
  return { keys: keys.map((key,i)=>{
    if (!i || i===keys.length-1) return key;
    const a = key.value[0]-keys[i-1].value[0];
    const b = keys[i+1].value[0]-key.value[0];
    if (a*b<=0) return key;
    const factor = Math.min(1,5*Math.min(Math.abs(a),Math.abs(b))/Math.abs(a+b));
    return { ...key,ease:[factor,factor] as const };
  }) };
}

export function overlap(rows: number[][]) {
  const worlds = rows.map((row,t)=>worldJoints(poseAt(t,row),rig));
  const hairArc = swing(worlds,pony).keys.map(k=>k.value[0]);
  const tail = spread(hairArc,[1,4,6,4,1],pony.limits[0]);
  // The belt catches the bottom edge as the hips fold. Let the bag
  // regain its shape over a few ticks instead of snapping back to its
  // free swing on release. The hinge still enforces the belt limit at
  // every fractional tick, even below the free suspension's stop.
  const free = swing(worlds,satchel);
  const loaded = worlds.map((world,t)=>bagDeflection(world,free.keys[t].value[0]));
  const bag = evenSwing(spread(loaded,[1,2,3,4,3,2,1],satchel.limits[0]));
  return (tick: number) => {
    const hair = tick<0 ? 0 : sampleCurve(tail,tick)[0];
    const earlier = tick<0 ? 0 : sampleCurve(tail,Math.max(0,tick-2))[0];
    return {
      hair,
      // Let the loose ends follow the tie through a smaller, later arc.
      hairTip: 13*Math.tanh((earlier-hair)*0.71/13),
      bag: tick<0 ? 0 : sampleCurve(bag,tick)[0],
    };
  };
}
