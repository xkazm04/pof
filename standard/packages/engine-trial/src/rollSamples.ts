/** Deterministic offline sampling for the Poof capture path. All samples
 * use the same pose and camera. Each sees a fraction of a detector pixel
 * and a different point on the sun. No frame history or motion blur. */
import { normalizeOr, UP } from '@pof-std/engine-materials';
import { toByte } from './rollTexture.ts';

export interface Sample {
  dx: number;
  dy: number;
  sun: readonly [number,number,number];
}

export const central: Sample = {dx:0,dy:0,sun:normalizeOr([-0.58,0.98,0.66], UP)};

export function exposures(n: number, radius = .014): Sample[] {
  if (n===1) return [central];
  if (!Number.isInteger(n) || n<2 || n>64) throw new RangeError('Use 1 to 64 samples');
  const [x,y,z] = central.sun;
  const length = Math.hypot(x,z);
  const a = z/length, b = -x/length;
  // Latin hypercube on the detector. Search for a stride near
  // a golden rotation that samples each row of the square exactly once.
  const gcd = (a:number,b:number):number => b===0 ? a : gcd(b,a%b);
  let stride = Math.round(n*.61803398875);
  while (gcd(n,stride)!==1) stride++;
  return Array.from({length:n},(_,i) => {
    const theta = 2.39996323*i;
    const r = radius*Math.sqrt((i+.5)/n);
    const u = Math.cos(theta)*r, v = Math.sin(theta)*r;
    const sun = normalizeOr([x+u*a+v*b*y,y+v*length,z+u*b-v*a*y],UP);
    return { dx:(i+.5)/n-.5, dy:((i*stride)%n+.5)/n-.5, sun };
  });
}

// Readback is opaque sRGB. Accumulate in 14 bit linear light.
const levels = 16384;
const linear = Uint16Array.from({length:256},(_,i)=>{
  const c = i/255;
  return Math.round(levels*(c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4));
});
const srgb = Uint8Array.from({length:levels+1},(_,i)=>toByte(i/levels));

export function detector(width:number,height:number) {
  const sums = new Uint32Array(width*height*4);
  let count = 0;
  return {
    add(color: Uint8Array) {
      if (color.length!==sums.length) throw new RangeError('Sample dimensions do not match');
      for (let i=0;i<color.length;i++) sums[i] += linear[color[i]];
      count++;
    },
    read() {
      if (!count) throw new RangeError('No samples');
      const color = new Uint8Array(sums.length);
      const scale = 1/count;
      for (let i=0;i<color.length;i++) color[i] = srgb[Math.round(sums[i]*scale)];
      return color;
    },
  };
}
