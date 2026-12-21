import type { RigInstance, Vec3 } from '@pof-std/engine-motion';
import { clamp, mix } from './liveLimb.ts';

export type Footwear = RigInstance & {
  outsole?: (angle: number) => Vec3;
  solePoints?: readonly Vec3[];
};

/** A rigid boot rolls along the lower hull of its sole. Project the
 * actual vertices into the plane of ankle flexion. At any pitch the
 * lowest vertex gives the height of the axle. Its forward motion per
 * radian is that height because the point of contact is at rest. */
export function outsole(points: readonly Vec3[]) {
  if (!points.length) throw new RangeError('Missing sole');
  const resolution = 128;
  const h: number[] = [], z: number[] = [0];
  for (let i=0;i<=2*resolution;i++) {
    const pitch = i/resolution-1;
    const c = Math.cos(pitch), s = Math.sin(pitch);
    let height = 0;
    for (const p of points) height = Math.max(height,p[2]*s-p[1]*c);
    h.push(height);
    if (i) z[i] = z[i-1]+(h[i-1]+h[i])/(2*resolution);
  }
  return (angle: number): Vec3 => {
    const f = (clamp(angle,-1,1)+1)*resolution;
    const i = Math.min(2*resolution-1,Math.floor(f));
    return [0,mix(h[i],h[i+1],f-i),mix(z[i],z[i+1],f-i)-z[resolution]];
  };
}
