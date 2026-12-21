import { jointPosition, jointRotation, quatConjugate, quatRotate, quatSlerp, type Vec3 } from '@pof-std/engine-motion';
import { blend, type Ink, type Pattern } from './dressMesh.ts';
import { add, mix, ramp, scale, TAU, unit } from './dressRig.ts';
import { oxblood, straw } from './dyes.ts';
import { panelAt } from './tunic.ts';

const saffron: Ink = [226,82,25];
const red: Ink = [157,40,27];
const sun: Ink = [244,137,37];

// Relative climb, folded cloth above the underlying cone (mm), dye.
const folds: [number,number,Ink][] = [
  [0.038,-4,oxblood], [0.008,-1,red], [0,4,saffron], [0.033,7,sun],
  [0.084,8,saffron], [0.096,8,straw], [0.128,9,straw], [0.14,9,saffron],
  [0.24,9,saffron], [0.35,6,red], [0.39,5,red], [0.41,9,saffron],
  [0.46,14,saffron], [0.54,16,sun], [0.65,13,saffron], [0.72,8,red],
  [0.75,7,red], [0.76,13,saffron], [0.83,16,saffron], [0.91,15,sun],
  [0.98,12,saffron], [1,8,saffron], [1,2,red], [1,-3,oxblood],
];

// A bias-cut bottom edge, stretched across the central linen inset.
function hem(a: number) {
  const phi = Math.abs(a), side = Math.sign(a), c = Math.cos(a);
  const front = Math.max(0,Math.cos(a+0.12));
  const row = 18.80 - 4.12*front**2.5 - 1.52*Math.min(0,c)**2 + 0.21*Math.sin(3*a);
  const along = (i: number) => {
    const k = i*side;
    if (i>=4) return panelAt(k,row);
    const mid = panelAt(0,row), end = panelAt(4*side,row);
    const t = i/4;
    const p = mix(mid.p,end.p,t);
    p[2] += 0.013*(1-t*t)+0.012*t*(1-t);
    return { p,w:blend(mid.w,end.w,t) };
  };
  let l = 0, r = 24;
  for (let k=0; k<14; k++) {
    const i = (l+r)/2;
    const { p } = along(i);
    if (Math.atan2(Math.abs(p[0]),p[2])<phi) l = i;
    else r = i;
  }
  return along(phi===Math.PI ? 24 : phi<1e-5 ? 0 : (l+r)/2);
}

/** The outer edge rides the shoulders, the inside rides the throat.
 * Stagger the folds so each crosses the chest on a different bias. */
export function scarf(pattern: Pattern) {
  const collar = pattern.rig.bend('scarf','chest','neck',0.49);
  const pressed = pattern.rig.helper('chin fold',w=>{
    const a = jointRotation(w,'chest'), b = jointRotation(w,'neck');
    const gaze = quatRotate(quatConjugate(a),quatRotate(jointRotation(w,'head'),[0,0,1]));
    const pressure = ramp(0.42,0.735,-gaze[1]);
    return {
      p: add(jointPosition(w,'neck'),quatRotate(a,[0,-0.016*pressure,0])),
      q: quatSlerp(a,b,0.49),
    };
  });
  const n = 64;
  const edge = Array.from({ length:n+1 },(_,i)=>hem((i/n-0.5)*TAU));
  pattern.part('scarf', () => {
    pattern.grid(n,folds.length-1, (u,v,i,j) => {
      const [h,r,dye] = folds[j];
      const a = (u-0.5)*TAU;
      const s = Math.sin(a), c = Math.cos(a), front = Math.max(0,c);
      const b = edge[i], x = Math.hypot(b.p[0],b.p[2]);
      const high = 1.491 - 0.019*c - 0.006*s + 0.003*Math.sin(3*a+0.3);
      const top: Vec3 = [0.055*s,high,0.006+0.057*c];
      const up = unit([s*(high-b.p[1]),x-0.058,c*(high-b.p[1])]);
      const t = h + Math.sin(Math.PI*h)*(0.035*Math.sin(2*a+6*h)-0.115*s);
      const lift = r + (7-6*front)*Math.sin(Math.PI*t)+3*front;
      const point = mix(b.p,top,t);
      const normal = mix(up,[s,0,c],ramp(0.48,1,t)*0.3);
      const outer = add(point,scale(normal,lift/1000));
      const d = high - 1.4525;
      const seam = ramp(0.01,0.06,d);
      const inner: Vec3 = [(0.061-0.014*seam)*s,high-0.005,0.001+0.009*seam+(0.060-0.010*seam)*c];
      const last = ramp(folds.length-4,folds.length-1,j);
      const p = mix(outer,inner,last);
      const support = blend(blend(collar,pressed,ramp(0.34,0.93,c)),'neck',last*ramp(0.018,0.08,d));
      p[0] *= 1-ramp(0.66,0.96,Math.abs(s))*ramp(0.96,0,t)*(s>0 ? 0.18 : 0.11);
      const w = blend(b.w,support,ramp(0,1.02,t));
      const wash = 0.88+0.10*c+0.09*Math.sin(4*a+5*h)+0.04*Math.sin(12*a-3*h);
      return { p,c:scale(dye,wash),w,uv:[u,v] };
    },{loop:true});
  });
}
