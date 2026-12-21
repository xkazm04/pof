import {
  jointPosition, jointRotation, quatConjugate, quatFromAxisAngle, quatFromTo, quatMultiply,
  quatRotate, quatSlerp, type JointName, type Quat, type Vec3, type WorldJoints,
} from '@pof-std/engine-motion';
import { blend, type Pattern, type Skin, type Stitch } from './dressMesh.ts';
import { add, inFrame, mix, ramp, scale, sub, TAU, type DressRig, type Side } from './dressRig.ts';
import { chestnut, lagoon, oxblood, pool, saddle, tide } from './dyes.ts';

export const armholeSamples = 36;
const N = armholeSamples;
const distance = 0.065;
const identity: Quat = [0,0,0,1];

export function armhole(rig: DressRig, side: Side, i: number): Stitch {
  const sign = side==='l' ? 1 : -1;
  const a = TAU*((i+N)%N)/N;
  const p = add(rig.at(`upperarm.${side}`),[-distance*sign,sign*0.066*Math.sin(a),0.068*Math.cos(a)]);
  return { p,c:tide,w:`clavicle.${side}` };
}

/** The sleeve crosses an arc tangent to the shoulder and upper arm. Its
 * cross sections turn through the swing and share the axial rotation. */
export function sewCap(pattern: Pattern, side: Side, edge: (a: number) => Stitch) {
  const {rig} = pattern;
  const upper: JointName = `upperarm.${side}`, clavicle: JointName = `clavicle.${side}`;
  const sign = side==='l' ? 1 : -1;
  const start = quatMultiply(quatConjugate(jointRotation(rig.rest,clavicle)),quatFromAxisAngle([0,0,1],sign*TAU/4));
  const axis: Vec3 = [0,-1,0];
  const count = 14;
  function curve(w: WorldJoints) {
    const a = quatMultiply(jointRotation(w,clavicle),start);
    const b = jointRotation(w,upper);
    const relative = quatMultiply(quatConjugate(a),b);
    const dir = quatRotate(relative,axis);
    const swing = quatFromTo(axis,dir);
    const twist = quatMultiply(quatConjugate(swing),relative);
    const half = Math.acos(Math.min(1,Math.abs(swing[3])));
    const sin = Math.sin(2*half);
    // At a high reach the radius on the inside of a rigid arc can
    // vanish. Feed cloth down the sleeve to open the bend instead.
    const radius = distance/Math.tan(half);
    const press = 0.092-radius;
    const r = radius+(press>=0.004 ? press : Math.max(0,press)**2*(0.008-press)/0.004**2);
    const p0 = jointPosition(w,upper);
    const normal = sub(dir,scale(axis,-dir[1]));
    return (t: number) => {
      const q = quatMultiply(a,quatMultiply(quatSlerp(identity,swing,t),quatSlerp(identity,twist,t)));
      const local = half<0.0001 ? scale(axis,distance*(2*t-1)) :
        add(scale(axis,r*Math.sin(t*2*half)-distance),scale(normal,r*(1-Math.cos(t*2*half))/sin));
      return { p:add(p0,quatRotate(a,local)),q };
    };
  }
  // One swing/twist decomposition per shoulder per palette, shared by
  // all cross sections. DressRig.skin gives each sample its own joints.
  let sample = rig.rest, arc = curve(sample);
  function section(w: WorldJoints,t: number) {
    if (w!==sample) {
      sample = w;
      arc = curve(w);
    }
    return arc(t);
  }
  const slide = (joint: JointName) => rig.helper('feed.'+joint,w=>{
    const f = section(w,1);
    const p = add(f.p,quatRotate(f.q,[0,distance,0]));
    return { p,q:jointRotation(w,joint) };
  });
  const twist: JointName = `upperarm.twist.${side}`;
  const base = slide(upper), roll = slide(twist);
  const feed = (w: Skin,d: number) => blend(w,blend(base,roll,ramp(0.079,0.25,d)),ramp(0.205,0.104,d));
  const sew = (stitch: Stitch) => ({ ...stitch,w:feed(stitch.w,-rig.local(upper,stitch.p)[1]) });
  const rings = Array.from({length:count},(_,i)=>{
    const t = (i+1)/count;
    return {
      t,bind:section(rig.rest,t),w:rig.helper('cap.'+side+'.'+i,w=>section(w,t)),
    };
  });
  pattern.grid(N,count+1,(u,v,i,j) => {
    const a = TAU*u, uv: [number,number] = [u,1-0.60*v];
    if (j===0) return { ...armhole(rig,side,i),uv };
    if (j===count+1) return sew(edge(a));
    const { t,bind,w } = rings[j-1];
    const radius = side==='l' ? 0.066+0.006*Math.sin(Math.PI*t)+0.002*t :
      0.066+0.011*Math.sin(Math.PI*t)+0.010*t;
    const p = inFrame(bind,[radius*Math.sin(a),0,(radius+0.002)*Math.cos(a)]);
    const c = side==='l' ? (j===1 ? tide : mix(lagoon,pool,0.35+0.3*sign*Math.sin(a))) :
      (j===1 ? oxblood : mix(chestnut,saddle,0.52+0.35*sign*Math.sin(a)));
    return { p,w,c,uv };
  },{ loop:true, flip:true });
  return { ...rings[9],feed,sew };
}
