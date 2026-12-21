import type { Vec3 } from '@pof-std/engine-motion';
import type { Rock, Slab } from './liveGround.ts';
import type { Skin, Surface } from './liveSkin.ts';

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

function point(surface: Surface, m: Float32Array, p: Vec3, y0: number, v: number, out: Vec3) {
  const { bind,joints,weights } = surface;
  const x = bind[v*3], y = bind[v*3+1], z = bind[v*3+2];
  out[0] = p[0];
  out[1] = y0;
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
    point(surface,a.matrices,a.pose.root.position,left.floor-a.support.cy,v,p);
    point(surface,b.matrices,b.pose.root.position,right.floor-b.support.cy,v,q);
    const hit = crossing(tread,p,q);
    if (!hit) continue;
    const floor = left.floor+(right.floor-left.floor)*hit.time+hit.lift;
    (right.crossings ??= []).push({ time:hit.time,floor });
  }
}

/** In scaled coordinates the rock is a unit sphere. When a chord cuts
 * it, find the upper tangent in the vertical plane through the chord.
 * The first position is already on screen. Only the second can move. */
export function rockLift(rock: Rock, p: Vec3, q: Vec3) {
  const [rx,ry,rz] = rock.radii, [cx,cy,cz] = rock.center;
  const x = (p[0]-cx)/rx, y = (p[1]-cy)/ry, z = (p[2]-cz)/rz;
  const dx = (q[0]-p[0])/rx, dy = (q[1]-p[1])/ry, dz = (q[2]-p[2])/rz;
  const span = dx*dx+dz*dz;
  const dot = x*dx+z*dz;
  const d = dot+y*dy, length2 = span+dy*dy;
  if (d>=0 || d<=-length2 || span===0) return 0;
  const height = x*x+y*y+z*z-1;
  if (height*length2>=d*d) return 0;
  const length = Math.sqrt(span);
  const a = dot/length;
  const r = Math.sqrt(Math.max(0,1-x*x-z*z+a*a));
  const l = Math.sqrt(Math.max(0,height));
  const normalX = a*r+y*l, normalY = y*r-a*l;
  if (normalY<=0) return 0;
  return Math.max(0,ry*(-length*normalX/normalY-dy));
}

export function clearRock(surface: Surface, rock: Rock, a: Skin, b: Skin, vertices: number[]) {
  const p: Vec3 = [0,0,0], q: Vec3 = [0,0,0];
  let lift = 0;
  for (let i=0;i<vertices.length;i++) {
    const v = vertices[i];
    point(surface,b.matrices,b.origin,b.origin[1],v,q);
    if (q[1]>rock.center[1]+rock.radii[1]+0.08) continue;
    point(surface,a.matrices,a.origin,a.origin[1],v,p);
    lift = Math.max(lift,rockLift(rock,p,q));
  }
  return lift;
}
