import type { JointName, Vec3 } from '@pof-std/engine-motion';
import { wristEdge, wristSamples } from './hands.ts';
import { hingeSkin } from './bendSkin.ts';
import { bronze, cheek, chestnut, gold, hide, ink, lagoon, olive, oxblood, pool, saddle, shade, straw, tide } from './dyes.ts';
import { compass } from './fastenings.ts';
import { blend, type Ink, type Pattern, type Skin, type Stitch } from './dressMesh.ts';
import { add, mix, ramp, scale, sides, sub, TAU, type Side } from './dressRig.ts';

const N = wristSamples;
type Row = [d: number, x: number, z: number, centre: number, dye: Ink];

function arm(pattern: Pattern, side: Side) {
  const { rig } = pattern;
  const sign = side === 'r' ? -1 : 1;
  const shoulder: JointName = `upperarm.${side}`, twist: JointName = `upperarm.twist.${side}`;
  const elbow: JointName = `forearm.${side}`, roll: JointName = `forearm.twist.${side}`;
  const hand: JointName = `hand.${side}`;
  const upper = Math.hypot(...sub(rig.at(elbow),rig.at(shoulder)));
  const lower = Math.hypot(...sub(rig.at(hand),rig.at(elbow)));
  const inside = hingeSkin(rig,twist,elbow,0.060,[0,0.056,0.113,0.188],0.067);
  const mid = rig.bend('pronate.'+side,elbow,roll,0.5);

  // The sleeve cap is sewn past the armhole. It rotates at the shoulder
  // centre and carries the short sleeve instead of drawing the axilla out
  // into a long thin triangle on a reach.
  const pad = side === 'r';
  const cap: Row[] = [
    [0.072,0.016,0.018,0,lagoon],
    [0.064,0.040,0.043,0,lagoon],
    [0.045,0.061,0.061,0,lagoon],
    [0.015,0.072,0.074,0,pool],
    [-0.020,0.074,0.075,0,lagoon],
    [-0.055,0.071,0.072,-0.002,lagoon],
    [-0.098,0.064,0.066,-0.002,lagoon],
    [-0.124,0.061,0.064,0,tide],
    [-0.141,0.065,0.067,0,pool],
    [-0.150,0.062,0.065,0,lagoon],
    [-0.159,0.059,0.061,0,tide],
    [-0.170,0.061,0.063,0,pool],
    [-0.176,0.056,0.060,0,tide],
    [-0.180,0.060,0.063,0,straw],
    [-0.191,0.060,0.062,0,straw],
    [-0.194,0.057,0.060,0,tide],
    [-0.204,0.056,0.060,0,lagoon],
    [-0.207,0.045,0.048,0,tide],
  ];
  // A shaped leather yoke identifies the rolling shoulder. Its turned edge
  // and the linen share their seam even at maximum protraction.
  if (pad) cap.splice(0,8,
    [0.079,0.017,0.019,0,hide],
    [0.072,0.043,0.046,0,hide],
    [0.052,0.066,0.067,0,saddle],
    [0.021,0.079,0.080,0,chestnut],
    [-0.017,0.082,0.082,0,saddle],
    [-0.055,0.080,0.081,-0.002,saddle],
    [-0.082,0.076,0.078,-0.002,chestnut],
    [-0.089,0.075,0.078,-0.002,oxblood],
    [-0.093,0.078,0.080,-0.002,bronze],
    [-0.099,0.078,0.080,-0.002,hide],
    [-0.102,0.078,0.080,-0.002,gold],
    [-0.106,0.077,0.079,-0.002,hide],
    [-0.109,0.066,0.069,-0.002,oxblood],
    [-0.121,0.064,0.067,0,tide],
  );
  const sleeve = (a: number,j: number): Stitch => {
    const [y,rx,rz,z,dye] = cap[j];
    const bunch = ramp(-0.02,-0.15,y)*Math.sin(2*a+18*y)*0.004;
    const edge = pad ? -0.014*sign*Math.sin(a)*ramp(0.002,-0.094,y)*ramp(-0.146,-0.115,y) : 0;
    const d = y+bunch + 0.008*sign*Math.sin(a)*ramp(0.0,-0.19,y) + edge;
    // Flatten just the inner fold at the armhole, clear of the brass rim.
    const inset = 0.010*ramp(-0.027,-0.109,y)*ramp(-0.206,-0.15,y)*ramp(0.47,0.98,-sign*Math.sin(a));
    const p = rig.at(shoulder,(rx-inset)*Math.sin(a),d,z+rz*Math.cos(a));
    const w = blend(shoulder,twist,ramp(0.079,0.25,-d));
    const c = scale(dye,0.89+0.12*sign*Math.sin(a)+0.05*Math.cos(5*a+11*y));
    return { p,w,c,uv:[a/TAU,(d+0.22)/0.31] };
  };
  const top = pad ? 12 : cap.length-1;
  pattern.part((pad ? 'guard.' : 'cap.')+side, () => {
    const start = pattern.grid(N,top,(u,_v,_i,j) => sleeve(TAU*u,j),{ loop:true, flip:true });
    const apex = pattern.vertex({ p:rig.at(shoulder,0,pad ? 0.081 : 0.074,0),w:shoulder,c:cap[0][4] });
    for (let i=0; i<N; i++) pattern.indices.push(apex,start+i,start+i+1);
    if (pad) {
      const origin = rig.at(shoulder);
      const axis = (v: Vec3) => sub(rig.at(shoulder,...v),origin);
      compass(pattern,rig.at(shoulder,sign*0.082,-0.026,0),0.033,
        axis([0,0,-sign]),axis([0,1,0]),shoulder);
      for (const dir of [-1,1]) {
        const p = rig.at(shoulder,0.066*sign,-0.068,dir*0.042);
        pattern.oval(p,[0.0065,0.0065,0.0065],gold,shoulder,8,4);
      }
    }
  });
  if (pad) pattern.part('sleeve.'+side, () => {
    pattern.grid(N,cap.length-top-1,(u,_v,_i,j) => sleeve(TAU*u,j+top),{ loop:true, flip:true });
  });

  // Positive distances run from the elbow to the shoulder. Negative distances
  // follow the forearm to the wrist. The inner crease faces local +Z.
  function weights(d: number, z: number): Skin {
    if (d>=0) return inside(d,z);
    const t = ramp(0.055,lower-0.017,-d);
    return t<0.5 ? blend(inside(d,z),mid,2*t) : blend(mid,roll,t*2-1);
  }
  function armPoint(x: number,d: number,z: number): Vec3 {
    if (d>=0.028) return rig.at(shoulder,x,d-upper,z);
    if (d<=-0.028) return rig.at(elbow,x,d,z);
    return mix(rig.at(elbow,x,d,z),rig.at(shoulder,x,d-upper,z),ramp(-0.028,0.028,d));
  }
  const muscle: Row[] = [
    [0.127,0.045,0.048,0,shade],
    [0.116,0.045,0.050,0,olive],
    [0.098,0.045,0.052,0.002,cheek],
    [0.070,0.041,0.047,0.004,olive],
    [0.045,0.037,0.041,-0.002,olive],
    [0.023,0.037,0.038,-0.004,olive],
    [0,0.039,0.038,-0.006,olive],
    [-0.021,0.039,0.039,-0.004,olive],
    [-0.042,0.041,0.040,-0.001,cheek],
    [-0.060,0.043,0.043,0.002,olive],
    [-0.075,0.043,0.045,0.003,olive],
    [-0.086,0.043,0.045,0.002,shade],
  ];
  // Interpolate the profile before evaluating the fold supports. This
  // keeps extra rings on the outside contour as the arm closes.
  function section(j: number): Row {
    const k = Math.floor(j/3), t = j/3-k;
    if (t===0) return muscle[k];
    const b = muscle[k], c = muscle[k+1];
    const a = muscle[k-1] ?? b, e = muscle[k+2] ?? c;
    function curve(i: 0|1|2|3) {
      const delta = c[i]-b[i];
      const p = (c[i]-a[i])*0.5;
      const q = (e[i]-b[i])*0.5;
      return b[i]+t*(p+t*(3*delta-2*p-q+t*(p+q-2*delta)));
    }
    return [curve(0),curve(1),curve(2),curve(3),mix(b[4],c[4],t)];
  }
  const upperCuff = (a: number) => sleeve(a,cap.length-1);
  const tilt = (a: number,d: number) => 0.012*ramp(-0.184,-0.07,d)*sign*Math.sin(a);
  // Let the two turned edges meet the skin on exactly the same curve.
  // Carry the cut of each cuff into the upper arm and forearm.
  const length = (muscle.length-1)*3;
  function surface(u: number, j: number): Stitch {
    const [y,rx,rz,cz,dye] = section(j), a = u*TAU;
    const cuff = upperCuff(a);
    const fall = ramp(0.073,0.127,y);
    const d = y + fall*(upper+rig.local(shoulder,cuff.p)[1]-0.127)
      + ramp(-0.03,-0.086,y)*tilt(a,-0.086);
    const tip = ramp(0.031,0,Math.abs(y))*ramp(-0.4,-1,Math.cos(a));
    const x = rx*Math.sin(a), z = rz*Math.cos(a)+cz-0.003*tip;
    const c = mix(scale(dye,0.97+0.05*Math.cos(a-0.4*sign)),[188,97,68],tip);
    const uv: [number,number] = [u,j/length];
    if (j===0) return { p:cuff.p, w:cuff.w, c, uv };
    const w = blend(weights(d,z),cuff.w,fall);
    return { p:armPoint(x,d,z),w,c,uv };
  }
  pattern.part('arm.'+side, () => {
    pattern.grid(N,length,(u,_v,_i,j) => surface(u,j),{ loop:true, flip:true });
  });

  // One tapered bracer with rolled rims and two external straps. The inner
  // edge stops short of the elbow to leave room for a fully folded arm.
  const brace: Row[] = [
    muscle[muscle.length-1],
    [-0.082,0.053,0.056,0.002,hide],
    [-0.086,0.054,0.057,0.002,straw],
    [-0.092,0.054,0.057,0.002,bronze],
    [-0.099,0.050,0.054,0.001,saddle],
    [-0.107,0.049,0.053,0.001,oxblood],
    [-0.109,0.052,0.056,0.001,hide],
    [-0.114,0.052,0.056,0.001,ink],
    [-0.128,0.050,0.053,0.001,oxblood],
    [-0.131,0.050,0.053,0.001,hide],
    [-0.134,0.046,0.049,0.001,chestnut],
    [-0.159,0.042,0.046,0,chestnut],
    [-0.190,0.037,0.042,0,saddle],
    [-0.199,0.035,0.041,0,oxblood],
    [-0.202,0.039,0.045,0,hide],
    [-0.205,0.039,0.045,0,ink],
    [-0.218,0.038,0.044,0,oxblood],
    [-0.221,0.038,0.044,0,hide],
    [-0.224,0.034,0.040,0,chestnut],
    [-0.232,0.033,0.039,0,saddle],
    [-0.236,0.033,0.039,0,hide],
    [-0.240,0.032,0.038,0,gold],
    [-0.241,0.028,0.036,0,oxblood],
  ];
  pattern.part('bracer.'+side, () => {
    pattern.grid(N,brace.length,(u,v,i,j) => {
      if (j===brace.length) return { ...wristEdge(pattern,side,i), c:ink, uv:[u,1] };
      if (j===0) return { ...surface(u,length), c:oxblood, uv:[u,0] };
      const [along,rx,rz,cz,dye] = brace[j], a = TAU*u;
      const x = Math.sin(a)*rx, z = Math.cos(a)*rz+cz;
      const d = along + tilt(a,along);
      const c = scale(dye,0.84+0.18*sign*Math.sin(a));
      return { p:armPoint(x,d,z),w:weights(d,z),c,uv:[u,v] };
    },{ loop:true,flip:true });
    for (const [d,r] of [[-0.118,0.052],[-0.211,0.039]]) {
      const p = armPoint(sign*r,d+0.007*ramp(-0.18,-0.11,d),0);
      pattern.oval(p,[0.007,0.007,0.007],gold,weights(d,0),8,4);
    }
  });
}

export function arms(pattern: Pattern) {
  for (const side of sides) arm(pattern,side);
}
