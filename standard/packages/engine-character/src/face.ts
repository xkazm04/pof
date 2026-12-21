import { jointPosition, jointRotation, quatRotate, type Vec3 } from '@pof-std/engine-motion';
import { blend, type Ink, type Pattern, type Skin } from './dressMesh.ts';
import { add, mix, ramp, scale, TAU, unit } from './dressRig.ts';

/** Face sculpt in millimetres. Y zero passes through the eye pivots. The jaw
 * retreats to the nape, the temples narrow above the cheekbones. */
export const eyeLine = 1.627;
export const mm = (x: number,y: number,z: number): Vec3 => [x/1000,eyeLine+y/1000,z/1000];
type Section = [y:number,width:number,front:number,ear:number,back:number];
const shape: Section[] = [
  [-122,8,83,78,73],
  [-120,18,91,74,59],
  [-116,28,97,67,46],
  [-109,38,100,55,26],
  [-101,48,100,40,5],
  [-91,58,98,26,-18],
  [-81,65,99,15,-42],
  [-70,69,101,8,-61],
  [-58,72,102,4,-78],
  [-42,77,102,1,-90],
  [-27,81,101,0,-98],
  [-15,82,99,-1,-102],
  [0,80,98,-2,-104],
  [12,81,100,-3,-104],
  [25,83,102,-5,-104],
  [42,84,100,-6,-102],
  [58,82,94,-8,-98],
  [73,77,84,-10,-92],
  [87,70,71,-11,-83],
  [100,58,56,-12,-71],
  [110,44,40,-12,-57],
  [117,31,24,-12,-45],
  [121,18,8,-12,-32],
  [123,5,-6,-12,-18],
];

const g = (x: number) => Math.exp(-x*x);
const mound = (x: number,y: number,sx: number,sy: number) => g(x/sx)*g(y/sy);

function interpolate(curve: number[][],y: number,k: number) {
  let i = 0;
  while (i+2<curve.length && y>curve[i+1][0]) i++;
  const a = curve[Math.max(i-1,0)], b = curve[i], c = curve[i+1], d = curve[Math.min(i+2,curve.length-1)];
  const span = c[0]-b[0], t = Math.max(0,Math.min(1,(y-b[0])/span));
  const m = span*(c[k]-a[k])/(c[0]-a[0]), n = span*(d[k]-b[k])/(d[0]-b[0]);
  return b[k]+(c[k]-b[k])*t*t*(3-2*t)+t*(1-t)*((1-t)*m-t*n);
}

const bridge = [
  [-56,0,9],[-52,1,7],[-49,5,6],[-46,12,7],[-42,20,9],[-39,24,10.8],
  [-35,25,11],[-32,24,10.5],[-26,20,9.3],[-17,16,8],[-8,12,8],[2,8,8],
  [12,6,9],[22,3,11],[32,0,14],
];

const smile = (x: number) => -73 + 3.7*(x/27)**2 + 1.45*Math.sin(x/17) + 0.85*g(x/5);

function relief(x: number,y: number) {
  const a = Math.abs(x), d = y-smile(x);
  const nose = interpolate(bridge,y,1)*g(a/interpolate(bridge,y,2)) +
    10*mound(a-11,y+42,5,5) - 3.6*mound(a-8,y+46,3.8,2.4);
  const orbit = 4.7*mound(a-30,y-18,24,7.5) - 4.0*mound(a-34,y-1,20,13)+1.4*mound(a-13,y,8,14);
  const cheek = 6.5*mound(a-44,y+25,20,16) - 2*mound(a-46,y+51,19,15);
  const mouth = (4*g((d-3.8)/4) + 4.8*g((d+4.4)/4.3)-2.4*g(d/1.6))*g((x/21)**2)
    - 3.18*mound(a-26,d-0.8,5,5) + 1.55*mound(a-4,y+59,3.8,6.8);
  return nose+orbit+cheek+mouth;
}

export function profile(y: number) {
  const width = interpolate(shape,y,1), front = interpolate(shape,y,2);
  const ear = interpolate(shape,y,3), back = interpolate(shape,y,4);
  return { width,front,ear,back };
}

export function surface(x: number,y: number): number {
  const { width,front,ear } = profile(y);
  const t = Math.min(1,Math.abs(x)/width);
  const n = 2.04+0.38*ramp(-95,-48,y)*ramp(80,30,y);
  const z = ear+(front-ear)*(1-t**n)**(1/n);
  return z + relief(x,y)*ramp(1,0.82,t);
}

export function skinNormal(x: number,y: number): Vec3 {
  return unit([surface(x-0.5,y)-surface(x+0.5,y),surface(x,y-0.5)-surface(x,y+0.5),1]);
}

const base: Ink = [207,130,89];
const honey: Ink = [224,145,99];
const blush: Ink = [207,98,74];
const cocoa: Ink = [143,72,54];
const rouge: Ink = [178,74,63];
const brown: Ink = [75,36,35];

export function skinTone(x: number,y: number): Ink {
  const a = Math.abs(x), d = y-smile(x);
  let c = mix(base,honey,0.6*g(x/71));
  c = mix(c,blush,0.74*mound(a-46,y+31,22,16)+0.75*mound(x,y+38,14,9));
  c = mix(c,cocoa,0.75*mound(a-35,y-3,26,13)+0.39*mound(x,y+47,14,4));
  c = mix(c,brown,0.93*mound(a-9,y+45,4.7,1.9));
  c = mix(c,rouge,0.85*mound(x,d,26,6)+0.22*mound(a-27,d-2,4,4));
  c = mix(c,cocoa,0.36*mound(x,y+85,17,5));
  return c;
}

export type Expression = (x: number,y: number) => Skin;

function expression(pattern: Pattern): Expression {
  const shift = (name: string,key: 'furrow'|'pressLips',delta: Vec3) =>
    pattern.rig.helper(name,(w,state)=>{
      const q = jointRotation(w,'head');
      const p = add(jointPosition(w,'head'),quatRotate(q,scale(delta,state[key]??0)));
      return { p,q };
    });
  const tense = shift('brow','furrow',[0,-0.0058,0.0007]);
  const corners = shift('corners','pressLips',[0,-0.0038,-0.0006]);
  const close = shift('lips','pressLips',[0,0.0013,0.0006]);
  // Use one field across features and their surrounding skin. The
  // coloured lip border and brows stay embedded in the moving face.
  return (x,y) => {
    const a = Math.abs(x), d = y-smile(x);
    if (y>7 && y<44) {
      const inner = ramp(53,16,a)*ramp(7,15,y)*ramp(44,23,y);
      return blend('head',tense,inner);
    }
    if (a>51 || Math.abs(d)>24) return 'head';
    const pull = ramp(3,27,a)*ramp(51,29,a)*ramp(24,7,Math.abs(d));
    const press = ramp(26,12,a)*ramp(-17,-5,d)*ramp(2,-4,d);
    return blend(blend('head',corners,pull),close,press);
  };
}

export function face(pattern: Pattern) {
  const expressionAt = expression(pattern);
  const half = [0];
  const arc = (n: number,end: number) => {
    const v = half.at(-1)!;
    for (let i=1; i<=n; i++) half.push(v+(end-v)*i/n);
  };
  arc(14,20);
  arc(12,50);
  arc(7,90);
  arc(12,180);
  const angles = half.slice(1).reverse().map(v => -v).concat(half);
  const rows = [-122,-120,-116,-111,-105,-99,-94,-89,-85,-82,-80,-78,-76,-74,-72,-70,-68,-66,-63,
    -59,-55,-52,-50,-48,-46,-44,-42,-40,-38,-36,-33,-30,-26,-21,-16,-11,-7,-3,1,5,9,13,17,21,26,32,40,49,
    58,67,76,85,93,100,106,111,115,119,121,123];
  pattern.part('face', () => {
    const n = angles.length-1;
    const first = pattern.grid(n,rows.length-1,(_u,_v,i,j) => {
      const y = rows[j], theta = angles[i], a = theta*TAU/360;
      const { width,ear,back } = profile(y);
      const x = Math.abs(theta)===180 ? 0 : width*Math.sin(a);
      const z = Math.abs(theta)<90 ? surface(x,y) : ear+(ear-back)*Math.cos(a);
      const lit = 0.79+0.21*ramp(-0.2,0.8,Math.cos(a));
      const c = mix(skinTone(x,y),base,ramp(52,88,Math.abs(theta)));
      return { p:mm(x,y,z), w:Math.abs(theta)<90 ? expressionAt(x,y) : 'head', c:scale(c,lit), uv:[i/n,(y+122)/245] };
    }, { loop:true });
    const chin = pattern.vertex({ p:mm(0,-122.6,78),w:'head',c:base });
    const crown = pattern.vertex({ p:mm(0,123.4,-12),w:'head',c:base });
    const top = first+(rows.length-1)*(n+1);
    for (let i=0; i<n; i++) {
      pattern.indices.push(chin,first+i+1,first+i,crown,top+i,top+i+1);
    }
  });
  mouth(pattern,expressionAt);
  freckles(pattern);
  return expressionAt;
}

function mouth(pattern: Pattern,expressionAt: Expression) {
  // Cupid's bow, the shadow under the upper lip and the highlight on the lower.
  pattern.part('mouth', () => {
    pattern.grid(36,9,(u,v,_i,j) => {
      const t = 2*u-1, x = t*27.5;
      const weight = Math.max(0,1-t*t);
      const top = 2.15+(4.25+2.55*g((Math.abs(x)-7)/5))*weight;
      const depth = 2+6*weight;
      const h = [-depth,-0.77*depth,-0.55*depth,-0.37*depth,-0.54,0.57,0.37*top,0.60*top,0.81*top,top][j];
      const y = smile(x)+h;
      const colors: Ink[] = [
        skinTone(x,y),[191,91,67],[222,121,94],[199,88,67],brown,[59,24,27],
        [146,56,48],[164,66,54],[174,75,60],skinTone(x,y),
      ];
      const offset = [-0.5,0.8,1.3,1.2,0.66,1.1,1.3,1.3,0.8,-0.6][j];
      const z = surface(x,y)+offset*(0.45+0.6*weight);
      return { p:mm(x,y,z),c:colors[j],w:expressionAt(x,y),uv:[u,v] };
    });
  });
}

function freckles(pattern: Pattern) {
  // Irregular sun freckles concentrated on the ridge of each cheek.
  const marks = [
    [-13,-26,0.74],[-20,-21,0.76],[-27,-25,1.13],[-31,-29,0.61],[-36,-23,1.42],
    [-40,-31,0.79],[-42,-22,0.86],[-45,-19,0.67],[-48,-25,1.61],[-58,-21,0.84],
    [-53,-29,0.53],[-46,-48,1.01],
    [6,-27,0.73],[13,-24,0.95],[16,-26,0.57],[21,-21,0.83],[26,-26,0.71],
    [31,-23,1.40],[36,-30,0.59],[39,-27,1.22],[43,-20,0.70],[47,-21,1.01],
    [55,-18,0.62],[50,-36,0.76],
  ];
  pattern.part('freckles', () => {
    for (const [x,y,r] of marks) {
      const c = mix(skinTone(x,y),[119,52,33],r*0.52);
      const n = skinNormal(x,y);
      const first = pattern.vertex({ p:mm(x,y,surface(x,y)+0.4),n,w:'head',c });
      for (let i=0; i<7; i++) {
        const a = i*TAU/7;
        const u = x+r*Math.cos(a), v = y+0.88*r*Math.sin(a);
        const p = mm(u,v,surface(u,v)+0.4);
        pattern.vertex({ p,n,w:'head',c:mix(c,skinTone(u,v),0.46) });
        pattern.indices.push(first,first+1+i,first+1+(i+1)%7);
      }
    }
  });
}
