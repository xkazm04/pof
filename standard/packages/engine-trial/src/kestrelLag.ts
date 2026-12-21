import {
  affineCompose, affineMultiply, affineTransformPoint, quatRotate, type Quat, type Vec3,
} from '@pof-std/engine-motion';
import { minus, plus } from './liveLimb.ts';
import type { Bone } from './kestrelImport.ts';

// Kestrel's overlap examples in Poof's axes. Arm from the attachment to
// the moving mass, natural frequency, damping ratio, angular stops.
const fittings = [
  ['Knot',    [0,0.031,-0.052],5.7,0.64,[18,11,10]],
  ['Forelock',[-0.013,-0.070,-0.006],5.9,0.61,[13,6,5]],
  ['Charm.R', [0,-0.025,0],6.8,0.58,[19,6,10]],
  ['Charm.L', [0,-0.025,0],6.8,0.58,[19,6,10]],
  ['Pouch',   [-0.028,-0.112,0.001],4.4,0.69,[16,6,9]],
] as const;

/** Per actor. Only the displayed pose advances a spring. The inversion
 * and its ground preview can be re-planned without replaying any inputs. */
export function accessories(bones: Bone[], tall: boolean) {
  const parts = fittings.map(([name,arm,hz,damping,limits]) => {
    const id = bones.findIndex(b=>b.name===name);
    if (id<0) throw new Error('Unbound Kestrel attachment '+name);
    const m = bones[id].inverse;
    // All five terminal joints have axis-aligned rest frames.
    const pivot: Vec3 = [-m[9],-m[10],-m[11]];
    const scale = !tall ? 1 : name==='Pouch' ? 1.1 : 1.075;
    const r: Vec3 = [arm[0]*scale,arm[1]*scale,arm[2]*scale];
    // Exact one-tick update for a damped oscillator under constant
    // torque. Store the coefficients of displacement and velocity.
    const omega = 2*Math.PI*hz, decay = omega*damping;
    const w = Math.sqrt(omega*omega-decay*decay);
    const e = Math.exp(-decay/60);
    const c = e*Math.cos(w/60), s = e*Math.sin(w/60)/w;
    return {
      o:id*12,pivot,r,tip:plus(pivot,r),inv:1/(r[0]**2+r[1]**2+r[2]**2),
      k:omega**2,xx:c+decay*s,xv:s,vx:-omega*omega*s,vv:c-decay*s,
      stop:limits.map(v=>v*Math.PI/180),
      angle:[0,0,0],speed:[0,0,0],pouch:name==='Pouch',
      last:undefined as Vec3 | undefined, previous:undefined as Vec3 | undefined,
    };
  });
  const matrix = new Float64Array(12);
  return function follow(m: Float32Array, origin: Vec3, free: number) {
    for (const b of parts) {
      const { o,r,pivot,k,inv,angle,speed,stop } = b;
      const tip = plus(origin,affineTransformPoint(m,o,b.tip));
      const first = b.previous, last = b.last;
      b.previous = last;
      b.last = tip;
      if (!first || !last) continue;
      // Inertial force plus the change in gravity relative to rest.
      const ax = (2*last[0]-first[0]-tip[0])*3600;
      const ay = (2*last[1]-first[1]-tip[1])*3600-9.81;
      const az = (2*last[2]-first[2]-tip[2])*3600;
      const x = m[o]*ax+m[o+1]*ay+m[o+2]*az;
      const y = m[o+3]*ax+m[o+4]*ay+m[o+5]*az+9.81;
      const z = m[o+6]*ax+m[o+7]*ay+m[o+8]*az;
      const a = [r[1]*z-r[2]*y,r[2]*x-r[0]*z,r[0]*y-r[1]*x];
      for (let i=0;i<3;i++) {
        const cap = 1.35*k*stop[i];
        const goal = (cap/k)*Math.tanh(a[i]*inv/cap);
        const x = angle[i]-goal;
        angle[i] = goal+b.xx*x+b.xv*speed[i];
        speed[i] = b.vx*x+b.vv*speed[i];
        if (free) a[i] = free*stop[i]*Math.tanh(angle[i]/stop[i]);
      }
      if (!free) continue;
      // The bag can swing out. The hip resists motion into the body.
      if (b.pouch && a[2]>0) a[2] *= 0.15;
      const turn = Math.sqrt(a[0]**2+a[1]**2+a[2]**2);
      if (turn<1e-8) continue;
      const scale = Math.sin(turn/2)/turn;
      const q: Quat = [a[0]*scale,a[1]*scale,a[2]*scale,Math.cos(turn/2)];
      affineCompose(matrix,0,q,minus(pivot,quatRotate(q,pivot)));
      affineMultiply(m,o,m,o,matrix,0);
    }
  };
}
