import type { Vec3 } from '@pof-std/engine-motion';
import type { Slab } from './liveGround.ts';
import type { Surface } from './liveSkin.ts';

export interface Crossing {
  time: number;
  floor: number;
}

type Tread = Extract<Slab,{type:'box'}>;

/** Clip the whole path of one skin point to the closed footprint.
 * Inside that interval the minimum of the linear height is at one end. */
export function crossing(tread: Tread, a: Vec3, b: Vec3) {
  let enter = 0, leave = 1;
  for (let k=0;k<2;k++) {
    const start = a[2*k], delta = b[2*k]-start;
    const min = tread.min[k], max = tread.max[k];
    if (delta===0) {
      if (start<min || start>max) return;
      continue;
    }
    const t = (min-start)/delta, u = (max-start)/delta;
    enter = Math.max(enter,Math.min(t,u));
    leave = Math.min(leave,Math.max(t,u));
    if (enter>leave) return;
  }
  const time = a[1]<b[1] ? enter : leave;
  const lift = tread.height+0.002-a[1]-time*(b[1]-a[1]);
  if (lift>0) return { time,lift };
}

interface Patch {
  pose: { root: { position: Vec3 } };
  matrices: Float32Array;
  support: { cy: number; rim: number[] };
}

function point(surface: Surface, patch: Patch, height: number, v: number, out: Vec3) {
  const { bind,joints,weights } = surface;
  const m = patch.matrices;
  const x = bind[v*3], y = bind[v*3+1], z = bind[v*3+2];
  const p = patch.pose.root.position;
  out[0] = p[0];
  out[1] = height-patch.support.cy;
  out[2] = p[2];
  for (let j=v*4;j<v*4+4;j++) if (weights[j]) {
    const i = joints[j]*12, w = weights[j]/255;
    out[0] += w*(x*m[i]+y*m[i+3]+z*m[i+6]+m[i+9]);
    out[1] += w*(x*m[i+1]+y*m[i+4]+z*m[i+7]+m[i+10]);
    out[2] += w*(x*m[i+2]+y*m[i+5]+z*m[i+8]+m[i+11]);
  }
}

/** At a lip, satisfying the two endpoints alone can cut the corner.
 * Constrain the height at the intersection with the tread boundary. */
export function clearTread(
  surface: Surface, tread: Tread, a: Patch, b: Patch, left: { floor: number }, right: { floor: number; crossings?: Crossing[] },
) {
  const p: Vec3 = [0,0,0], q: Vec3 = [0,0,0];
  for (const list of [a.support.rim,b.support.rim]) for (let j=0;j<list.length;j++) {
    const v = list[j];
    point(surface,a,left.floor,v,p);
    point(surface,b,right.floor,v,q);
    const hit = crossing(tread,p,q);
    if (!hit) continue;
    const floor = left.floor+(right.floor-left.floor)*hit.time+hit.lift;
    (right.crossings ??= []).push({ time:hit.time,floor });
  }
}
