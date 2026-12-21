import { DEFORMING_JOINTS, quatFromAxisAngle, quatMultiply, type Vec3 } from '@pof-std/engine-motion';
import { blend, type Ink, type Pattern, type Skin } from './dressMesh.ts';
import { add, cross, dot, inFrame, rad, mix, ramp, round, scale, sub, TAU, unit } from './dressRig.ts';
import { gold, lagoon } from './dyes.ts';
import { mm, profile, surface } from './face.ts';

const bark: Ink = [59,29,30], auburn: Ink = [120,52,32];
const copper: Ink = [181,86,44];
type Knot = [x:number, y:number, z:number, breadth:number, depth:number];
const pc = (k: Knot): Vec3 => mm(k[0],k[1],k[2]);
const bump = (x: number) => Math.exp(-x*x);

/** A clump has a broad face, dark roots and tapered ends. Fair the spine
 * first, then carry its flattened profile along the tangent. */
function lock(p: Pattern, knots: Knot[], tone = 1, n = 10,
  weight: (v: number) => Skin = () => 'head', guide?: Vec3) {
  n += n>=10 ? 6 : 2;
  const count = (knots.length-1)*3;
  const curve = Array.from({ length:count+1 },(_,i) => {
    const k = Math.min(Math.floor(i/3),knots.length-2), t = i/3-k;
    const a = knots[Math.max(0,k-1)], b = knots[k], c = knots[k+1], d = knots[Math.min(knots.length-1,k+2)];
    return b.map((x,j) => x+(c[j]-x)*t*t*(3-2*t)+
      0.46*t*(1-t)*((1-t)*(c[j]-a[j])-t*(d[j]-b[j]))) as Knot;
  });
  const point = (i: number) => pc(curve[Math.max(0,Math.min(count,i))]);
  let up = guide ?? unit(sub(point(0),mm(0,20,-8)));
  const sweep = curve.map((k,i) => {
    // The ponytail turns through a tight arc at the tie. Average its
    // tangent over two knots so the inner rings clear each other.
    const reach = guide ? 6 : 1;
    const axis = unit(sub(point(i+reach),point(i-reach)));
    const ray = guide ?? unit(sub(point(i),mm(0,20,-8)));
    const tilt = dot(ray,up)>0 ? 0.45 : 0;
    const side = unit(cross(axis,mix(up,ray,tilt)));
    up = cross(side,axis);
    return { p:point(i), w:weight(i/count), side, up, width:k[3]/1000, depth:k[4]/1000 };
  });
  const start = p.grid(n,count,(u,v,i,j) => {
    const a = TAU*u, section = sweep[j];
    const side = round(Math.sin(a),0.90), plane = round(Math.cos(a),1.25);
    const d = add(scale(section.side,side*section.width),scale(section.up,plane*section.depth));
    const light = bump((v-0.42)/0.31);
    const crest = ramp(-0.56,0.87,plane);
    const groove = 0.62+0.38*Math.cos(4*a+Math.sin(4*v+0.5));
    const base = mix(bark,auburn,0.12+0.75*crest+0.12*light);
    const wash = mix(base,copper,(0.17+light*0.68)*bump((side-0.2)/0.65)*crest);
    const core = 1-0.15*groove+0.24*bump((side+0.16-0.22*Math.sin(v*4))/0.18)*light;
    const c = scale(wash,tone*(0.89+0.13*ramp(0,0.27,v))*(i===n-1 ? 0.85 : core));
    return { p:add(section.p,d),w:section.w,c,uv:[u,v] };
  },{loop:true});
  const end = start+(n+1)*count;
  const root = p.vertex({p:point(0),w:weight(0),c:bark});
  const tip = p.vertex({p:point(count),w:weight(1),c:auburn});
  for (let i=0; i<n; i++) p.indices.push(root,start+i+1,start+i, tip,end+i,end+i+1);
}

function hairline(a: number) {
  const phi = Math.abs(a);
  return 60+7*Math.sin(a*4+0.9)-21*ramp(0.44,0.98,phi)-26*ramp(0.88,1.3,phi)-
    63*ramp(1.62,2.1,phi)-24*ramp(2.0,2.96,phi)+14*bump((phi-1.6)/0.38);
}

// Sweep the hairline to the band on the ellipsoid, then project the
// directions back onto the sculpted head. The grooves follow these lines.
function roots(pattern: Pattern) {
  const end = unit([0.42,0.70,-0.87]);
  const n = 112, m = 24;
  const start = pattern.grid(n,m,(u,v,i,j) => {
    const a = i===n ? -Math.PI : (u-0.5)*TAU;
    const rise = Math.asin((hairline(a)-0.2)/123.4);
    const ray: Vec3 = [Math.sin(a)*Math.cos(rise),Math.sin(rise),Math.cos(a)*Math.cos(rise)];
    const arc = Math.acos(dot(ray,end));
    const t = j===1 ? 0.021 : 0.967*v;
    const h = Math.sin(arc);
    const dir = add(scale(ray,Math.sin((1-t)*arc)/h),scale(end,Math.sin(t*arc)/h));
    const y = 0.2+123.4*dir[1], phi = Math.atan2(dir[0],dir[2]);
    const { width, ear, back } = profile(y);
    const close = Math.sqrt(Math.min(1,(123.60-y)/0.60));
    const x = width*Math.sin(phi);
    const z = dir[2]>0 ? surface(x,y) : ear+(ear-back)*Math.cos(phi);
    const strand = 16*a + 1.65*Math.sin(3*a) + 1.2*Math.sin(5.2*t+2*a);
    const flute = 0.50-0.42*Math.cos(strand)-0.08*Math.sin(2*strand);
    const contour = 9+6*flute+3.5*dir[2]+2.5*dir[1];
    const off = j===0 ? -1.8 : contour*ramp(0,0.063,v);
    const q = mm(x*close,y,ear+(z-ear)*close);
    const point = add(q,scale(dir,off/1000));
    const dye = mix(bark,auburn,0.30+0.68*flute);
    const c = mix(dye,copper,ramp(0.64,1,flute)*ramp(0,0.48,t)*ramp(1,0.68,t)*0.60);
    return { p:point,w:'head',c,uv:[u,v] };
  },{loop:true});
  const knot = pattern.vertex({p:mm(37,80,-92),w:'head',c:bark});
  for (let i=0; i<n; i++) pattern.indices.push(knot,start+m*(n+1)+i,start+m*(n+1)+i+1);
}

function fringe(pattern: Pattern) {
  // Off-centre part and a long rolled wave above the right eye.
  lock(pattern,[
    [34,77,66,8,7],[20,85,91,24,14],[-7,77,105,29,17],
    [-41,61,94,27,14],[-68,46,74,20,11],[-83,33,45,11,7],[-88,34,19,0.9,1],
  ],1.12,14);
  lock(pattern,[
    [26,76,88,5,4],[12,64,108,10,7],[-19,55,111,12,8],
    [-45,42,99,10,6],[-63,30,82,5,4],[-68,13,71,0.37,0.4],
  ],1.13,10);
  lock(pattern,[
    [32,75,66,9,7],[51,72,76,21,14],[71,51,70,19,13],
    [83,34,48,14,10],[85,32,14,7,5],[79,31,-12,1,1],
  ],1.08,12);
  lock(pattern,[
    [33,69,76,5,5],[46,61,88,8,6],[66,44,74,8,6],[83,30,35,3,3],[89,16,24,0.8,0.8],
  ],1.24,8);
  lock(pattern,[
    [22,67,81,5,6],[22,92,95,24,16],[5,118,64,35,17],
    [-2,132,21,33,16],[8,127,-30,29,13],[29,107,-83,18,11],[37,96,-110,5,5],
  ],1.04,14);
  lock(pattern,[
    [32,64,74,7,5],[50,87,70,23,13],[55,102,35,27,11],[51,110,-18,24,13],
    [52,103,-63,20,12],[39,92,-94,8,6],
  ],1.04,12);
  lock(pattern,[
    [-7,58,87,7,5],[-38,88,83,25,13],[-54,104,43,29,13],[-47,114,-10,28,14],
    [-21,112,-63,21,12],[20,99,-91,14,9],[41,98,-98,4,3],
  ],1.10,12);
  lock(pattern,[
    [12,103,71,4,3],[32,99,77,6,5],[42,78,94,5,4],[56,60,92,4.4,3.3],[71,44,82,2.4,2],[76,32,74,0.6,0.6],
  ],1.23,8);
  lock(pattern,[
    [25,80,85,5,4],[14,86,109,7,4],[-9,79,122,6,3],[-37,67,111,5,3],[-54,53,102,3,2],[-63,39,94,0.6,0.8],
  ],1.19,8);
  lock(pattern,[
    [15,74,95,4,3],[-1,56,110,6,4],[-11,46,109,4,3],[-14,33,102,0.6,0.55],
  ],1.06,8);
  for (const s of [-1,1]) {
    lock(pattern,[
      [62*s,50,53,8,7],[80*s,42,47,15,12],[86*s,19,34,14,10],
      [85*s,-5,35,9,8],[81*s,-30,46,5.5,4],[82*s,s<0 ? -51 : -42,51,0.31,0.42],
    ],s<0 ? 1.03 : 0.96);
    lock(pattern,[
      [72*s,33,38,5,4],[86*s,11,26,9,6],[88*s,-8,28,7,5],[85*s,-28,36,0.8,0.8],
    ],0.84,8);
    lock(pattern,[
      [71*s,24,33,6,6],[91*s,29,4,10,7],[92*s,33,-29,11,7],
      [79*s+2,43,-67,12,8],[54*s+7,62,-88,13,7],[26*s+16,82,-97,10,6],[38,88,-95,2,2],
    ],1.08);
  }
}

// Smaller swept locks allow the temple and the hairline behind the ear
// to break silhouette without adding a solid second mass over the brow.
function flyaways(pattern: Pattern) {
  for (const sign of [-1,1]) {
    const sweep = (knots: Knot[],tone:number) =>
      lock(pattern,knots.map(([x,y,z,b,d])=>[x*sign,y,z,b,d]),tone,6);
    sweep([
      [85,39,-39,8,7],[92,21,-24,14,7],[89,2,-23,14,7],
      [86,-18,-28,13,6],[82,-36,-41,10,5],[74,-51,-53,6,3],[64,-56,-64,0.6,0.8],
    ],0.91);
    sweep([
      [83,17,-23,3,3],[87,-6,-17,6.6,3],[85,-21,-17,4.8,2.4],
      [83,-40,-27,3,2],[78,-53,-22,0.5,0.6],
    ],1.06);
    sweep([
      [75,54,57,4,4],[93,50,31,6,4],[99,50,-6,7,4.2],
      [94,55,-38,6,4],[81,65,-68,5,3],[64,78,-82,3,2],[43,86,-100,0.5,0.5],
    ],1.07);
    sweep([
      [84,25,40,3,3],[94,11,45,4,3.8],[92,-8,44,3,2.5],
      [89,-30,47,2.5,2],[89,sign>0 ? -43 : -49,53,0.23,0.25],
    ],1.19);
  }
  lock(pattern,[
    [17,75,92,4,3],[-1,63,115,5,4],[-28,53,112,5,3],[-50,40,101,4,2.6],
    [-56,26,94,2.5,2],[-55,18,91,0.48,0.5],
  ],1.10,6);
  lock(pattern,[
    [-19,96,63,2,2],[-32,119,53,6,4],[-40,129,23,5,4],
    [-42,125,-11,5,3.5],[-29,117,-47,4,3],[-13,108,-61,0.7,0.6],
  ],1.27,6);
}

function tie(pattern: Pattern) {
  const centre = mm(42,91,-106);
  const x: Vec3 = [1,0,0], y = unit([0,0.42,-0.91]), z = cross(x,y);
  const bone = pattern.rig.accessory('pony','head',centre,x,state => state.hair??0);
  pattern.part('tie', () => {
    // The band gathers the hair into a knot. Its core stays in the band
    // while the loose locks turn around it under load.
    pattern.oval(add(centre,scale(y,.007)),[.034,.031,.034],auburn,'head',20,10,[x,y,z]);
    const layers: [number,number,Ink][] = [
      [-20,25,bark],[-16,38,bark],[-14,39,gold],[-10,39,gold],[-8,37,bark],
      [-5,37,lagoon],[7,37,lagoon],[10,37,bark],[12,39,gold],[16,39,gold],[18,37,bark],[19,24,bark],
    ];
    pattern.grid(22,layers.length-1,(u,v,_i,j) => {
      const [d,r,c] = layers[j];
      const ray = add(scale(x,Math.sin(TAU*u)),scale(z,Math.cos(TAU*u)));
      const p = add(centre,add(scale(y,d/1000),scale(ray,r/1000)));
      return { p,c,w:'head',uv:[u,v] };
    },{loop:true});
  });
  const rope = pattern.rig.extra[bone-DEFORMING_JOINTS.length];
  const pivot = sub(mm(67,50,-155),centre);
  const tip = pattern.rig.helper('pony.tip',(joints,state)=>{
    const anchor = rope.frame(joints,state);
    return {
      p: inFrame(anchor,pivot),
      q: quatMultiply(anchor.q,quatFromAxisAngle(x,rad*(state.hairTip??0))),
    };
  });
  const w = (v:number) => blend(bone,tip,ramp(0.36,0.78,v));
  pattern.part('tail', () => {
    lock(pattern,[
      [42,92,-111,23,19],[45,101,-134,34,32],[56,88,-156,36,32],
      [68,48,-161,33,26],[80,11,-161,23,18],[89,-25,-151,14,10],[82,-57,-132,0.4,0.55],
    ],1.15,14,w,[1,0,0]);
    lock(pattern,[
      [32,98,-111,16,13],[24,103,-139,27,17],[27,83,-154,22,17],
      [39,51,-159,21,13],[53,25,-167,13,10],[55,-4,-169,8,6],[49,-25,-155,1,0.9],
    ],1.15,12,w,[-1,0,0]);
    lock(pattern,[
      [47,89,-118,20,14],[69,92,-140,24,18],[84,64,-155,24,18],
      [91,33,-150,22,14],[99,-4,-132,13,9],[95,-39,-117,1,1],
    ],1.04,12,w,[1,0,0]);
  });
}

export function hair(pattern: Pattern) {
  pattern.part('hair', () => {
    roots(pattern);
    fringe(pattern);
    flyaways(pattern);
  });
  tie(pattern);
}
