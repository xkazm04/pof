import type { JointName, Vec3 } from '@pof-std/engine-motion';
import { chestnut, hide, lagoon, oxblood, pool, saddle, straw, tide } from './dyes.ts';
import { blend, type Ink, type Pattern, type Skin, type Stitch } from './dressMesh.ts';
import { armhole } from './shoulder.ts';
import { add, mix, rad, ramp, round, scale, TAU } from './dressRig.ts';

/** Each bend spans the gap to the adjacent vertebra. The belt lies over a
 * nearly rigid patch above the pelvis. */
export function spineSkin(y: number): Skin {
  if (y < 1.16) return blend('pelvis','spine1',ramp(0.963,1.16,y));
  // Share the forward bend over the full length of this panel.
  // A steep transition here gathers too much leather below the laces.
  if (y < 1.278) return blend('spine1','spine2',0.38*ramp(1.16,1.278,y)+0.62*(y-1.16)/0.118);
  return blend('spine2','chest',ramp(1.278,1.402,y));
}

const N = 48;
type Rib = [h: number, x: number, f: number, b: number, tint: Ink, open: number, tilt: number];
const body: Rib[] = [
  [0.993,0.175,0.122,0.123,lagoon,15,0.004],
  [1.008,0.165,0.126,0.107,pool,15,0.005],
  [1.027,0.152,0.122,0.099,lagoon,15,0.006],
  [1.047,0.142,0.115,0.092,tide,15,0.006],
  [1.083,0.138,0.117,0.084,tide,15,0.005],
  [1.105,0.148,0.129,0.090,pool,15,0.004],
  [1.133,0.143,0.127,0.085,lagoon,15,0.002],
  [1.158,0.153,0.132,0.094,tide,11,0.002],
  [1.169,0.158,0.142,0.103,oxblood,10,0.003],
  [1.175,0.162,0.143,0.104,hide,10,0.003],
  [1.185,0.163,0.144,0.107,chestnut,10,0.003],
  [1.212,0.164,0.145,0.112,chestnut,11,0.005],
  [1.259,0.175,0.146,0.126,saddle,12,0.005],
  [1.296,0.178,0.148,0.134,saddle,14,0.006],
  [1.338,0.18,0.145,0.136,chestnut,18,0.008],
  [1.380,0.189,0.129,0.132,chestnut,24,0.009],
  [1.411,0.194,0.108,0.124,saddle,28,0.012],
  [1.435,0.187,0.091,0.108,hide,32,0.014],
  [1.457,0.161,0.078,0.092,saddle,34,0.015],
  [1.468,0.119,0.069,0.087,chestnut,34,0.014],
  [1.474,0.072,0.060,0.073,oxblood,34,0.012],
];

/** Sculpted section of the jerkin. A central inset exposes linen. The last
 * rows slope up to the back of the collar and extend over each deltoid. */
function rib(j: number, index: number): Stitch {
  const [height,rx,front,back,inkAt,gap,tilt] = body[j];
  const a = Math.abs(index);
  const slit = a <= 2 ? a*gap/2 : a <= 4 ? gap+(a-2)*2.1 : gap+4.2 + (a-4)*(175.8-gap)/20;
  const angle = rad*Math.sign(index)*(7.5*a + (slit-7.5*a)*ramp(3,8,j));
  const s = a===N/2 ? 0 : Math.sin(angle), c = Math.cos(angle);
  const linen = ramp(7,8,j);
  const extra = (a<=2 ? -0.011 : a===3 ? 0.003 : a===4 ? 0.002 : 0)*linen;
  const flute = (Math.cos(15*angle+0.6)+0.4*Math.cos(21*angle-0.8))*ramp(1.159,1.091,height)*0.0025;
  const ease = extra+flute;
  // Cut in below the deltoid. The inner fold of the short sleeve and
  // the edge of the sling need room as the arm passes the ribs.
  const inset = 0.011*ramp(0.61,0.985,Math.abs(s))*ramp(1.165,1.27,height)*ramp(1.41,1.322,height);
  const y = height-tilt*c + 0.005*ramp(7,10,j)*Math.sin(2*angle)*ramp(20,13,j);
  const p: Vec3 = [
    (rx+ease-inset)*round(s,0.915), y, (c>=0 ? front+ease : back+ease)*round(c,0.90),
  ];
  const clavicle: JointName = index > 0 ? 'clavicle.l' : 'clavicle.r';
  const mobile = ramp(1.266,1.424,y) * ramp(0.06,0.19,Math.abs(p[0]));
  const w = blend(spineSkin(y),clavicle,0.78*mobile);
  const edging = a===2 ? tide : a===3 ? hide : a===4 ? saddle : a===5 ? chestnut : inkAt;
  const dye = mix(inkAt,a<2 ? lagoon : edging,linen);
  const shade = 0.93+0.085*c + flute*13 - 0.15*mobile;
  return { p,c:scale(dye,shade),w,uv:[index/N+0.5,(height-0.95)/0.53] };
}

/** Follow a meridian of the vest at a fractional angular column and height row. */
export function panelAt(column: number, row: number, sample = rib): Stitch {
  const join = (a: Stitch,b: Stitch,t: number): Stitch => ({
    p: mix(a.p,b.p,t), c:mix(a.c,b.c,t), w:blend(a.w,b.w,t),
  });
  const a = Math.floor(column), b = Math.floor(row);
  const line = (j: number) => join(sample(j,a),sample(j,Math.min(N/2,a+1)),column-a);
  return join(line(b),line(Math.min(body.length-1,b+1)),row-b);
}

/** The folded kerchief covers the upper part of the vest. Replace the
 * covered leather by one shared, biased seam. Stations run in mm from
 * centre front around to the back, matching the shoulder opening. */
const neckline: Vec3[] = [
  [0,1376,119], [26,1380,117], [49,1388,112], [67,1396,103], [82,1404,92], [93,1414,81],
  [99,1424,70], [103,1435,60], [106,1445,49], [107,1453,37], [108,1459,25], [108,1462,13],
  [108,1464,0], [108,1464,-13], [108,1463,-25], [107,1461,-37], [105,1458,-48], [101,1456,-59],
  [95,1453,-69], [86,1453,-78], [73,1454,-86], [58,1455,-92], [40,1456,-97], [21,1457,-100],
  [0,1458,-101],
];
function edge(k: number): Stitch {
  const i = Math.abs(k);
  const [x,y,z] = neckline[i];
  const bias = i===24 ? 0 : Math.sin(k*Math.PI/12);
  const p: Vec3 = [Math.sign(k)*x/1000,(y+8*bias)/1000,(z-4*bias)/1000];
  const shoulder = k>0 ? 'clavicle.l' : 'clavicle.r';
  const w = blend(spineSkin(p[1]),shoulder,0.51*ramp(0.030,0.11,Math.abs(p[0])));
  return { p,w,c:i<=2 ? tide : chestnut,uv:[k/N+0.5,1] };
}

export function tunic(pattern: Pattern) {
  // Start with the common seam. The underside of the turned hem uses exactly
  // the same weights as the seat. A gap here is most visible in the tuck.
  const phi = (p: Vec3) => Math.atan2(p[0],p[2]);
  const border = pattern.vertices.filter(({ p }) => p[1]>0.951 && p[1]<0.966 && Math.abs(p[0])<0.20)
    .sort((a,b) => phi(a.p)-phi(b.p));
  if (border.length !== N) throw new RangeError('Unexpected waistline');
  const zero = border.findIndex(({ p }) => Math.abs(p[0])<1e-6 && p[2]>0);
  if (zero<0) throw new RangeError('Missing centre seam');
  const waist = (i: number) => border[(i-N/2+zero+N)%N];
  const hem: [number,number,Ink][] = [
    [0,0,tide],[0.009,-0.009,tide],[0.018,-0.010,lagoon],[0.021,-0.004,pool],
    [0.020,0.002,straw],[0.019,0.007,straw],[0.019,0.011,tide],
  ];
  const cut = (i: number,j: number): Stitch => {
    const { p,w } = waist(i), a = (i/N-0.5)*TAU;
    const [flare,h,tint] = hem[j];
    const scallop = 0.006*Math.sin(5*a+0.4)+0.009*Math.cos(2*a)-0.007*Math.cos(a);
    const f = flare*(1+0.09*Math.sin(17*a));
    const offset: Vec3 = [i%N===0 ? 0 : Math.sin(a)*f,h-scallop*0.70*ramp(0,3,j), Math.cos(a)*f];
    return { p:add(p,offset),c:tint,w,uv:[i/N,j*0.018] };
  };
  pattern.part('hem', () => {
    pattern.grid(N,hem.length-1,(_u,_v,i,j) => cut(i,j),{ loop:true });
  });
  // Keep the actual relaxed stitches so eyelets can sit flush.
  const front: number[] = [];
  pattern.part('jerkin', () => {
    const patch: number[] = [];
    pattern.grid(N,body.length,(_u,_v,i,j) => {
      if (j===0) return cut(i,hem.length-1);
      const k = i-N/2, row = j-1;
      front[row*(N+1)+i] = pattern.vertices.length;
      const col = Math.abs(k);
      const side = k>0 ? 'l' : 'r';
      if (col>=6 && col<=18 && row>=13 && row<=19) {
        const index = col===6 ? row-16 : col===18 ? 34-row : row===19 ? col-3 : 39-col;
        return { ...armhole(pattern.rig,side,Math.sign(k)*index), c:oxblood, uv:[k/N+0.5,(body[row][0]-0.95)/0.53] };
      }
      if (row===20) return edge(k);
      if (row>14) {
        const hem = edge(k), below = rib(14,k);
        const t = (row-14)/6;
        const p = mix(below.p,hem.p,t);
        p[2] += (col<6 ? 0.003 : -0.003)*Math.sin(Math.PI*t);
        const mobile = 0.75*ramp(0.054,0.124,Math.abs(p[0]))*ramp(20,15,row);
        const w = blend(blend(below.w,hem.w,t),`clavicle.${side}`,mobile);
        patch.push(pattern.vertices.length);
        return { p,w,c:below.c,uv:[i/N,0.73+t*0.27] };
      }
      const stitch = rib(row,k);
      stitch.w = blend(waist(i).w,stitch.w,ramp(0.953,1.047,stitch.p[1]));
      const across = Math.max(0,6-col,col-18);
      const closeness = ramp(4.5,0,across)*ramp(11,15,row);
      if (closeness>0 || (col<4 && row>=13)) {
        patch.push(pattern.vertices.length);
        stitch.w = blend(stitch.w,`clavicle.${side}`,0.86*closeness);
      }
      return stitch;
    }, { loop:true,omit:(i,j)=>Math.abs(i-N/2)>6 && Math.abs(i-N/2)<18 && j>14 && j<20 });
    pattern.relax(patch,7,0.44);
  });
  const sample = (j: number,k: number) => pattern.vertices[front[j*(N+1)+k+N/2]];
  return (column: number,row: number) => panelAt(column,row,sample);
}
