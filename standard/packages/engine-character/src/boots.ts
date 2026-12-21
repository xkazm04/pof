import type { JointName, Vec3 } from '@pof-std/engine-motion';
import { blend, type Ink, type Pattern, type Skin } from './dressMesh.ts';
import { mix, ramp, round, scale, sides, sub, TAU, type Side } from './dressRig.ts';
import { bootEdge, cuffSize, type LegSkin } from './trousers.ts';

const heel: Ink = [47,32,39], sole: Ink = [73,46,46], welt: Ink = [185,112,68];
const dark: Ink = [89,47,38], tan: Ink = [153,82,46], rim: Ink = [214,147,78];
const brass: Ink = [246,181,70];

const around = cuffSize;
const angle = (u: number) => TAU*(u-0.5);

function shoe(pattern: Pattern, side: Side, legs: LegSkin) {
  const { rig } = pattern;
  const foot: JointName = `foot.${side}`, toes: JointName = `toe.${side}`;
  const at = rig.at(foot), axis = rig.at(toes)[2], top = rig.at(`shin.${side}`)[1];
  const sign = side === 'l' ? 1 : -1;
  const roll = rig.bend('roll.'+side,foot,toes,0.5);
  const ball = (z: number, y: number): Skin => {
    const d = z-axis, span = 0.047 + 0.061*ramp(0.016,0.064,y);
    return blend(blend(foot,toes,ramp(-span,span,d)),roll,
      ramp(span,0,Math.abs(d))*ramp(0.064,0.012,y));
  };
  // Last described from the back seam. The medial arch and asymmetric toe box
  // are mirrored, preserving the surface winding on both sides.
  const shape = (a: number, inset: number) => {
    const s = Math.sin(a), c = Math.cos(a);
    const bias = ramp(-0.15,0.7,c), outer = ramp(-0.4,0.4,s*sign);
    const width = 0.049+0.013*bias - (1-outer)*0.007*Math.exp(-((c+0.27)**2)*9);
    const x = round(s,0.70)*(width-inset) - sign*0.012*ramp(0.4,1,c);
    const z = 0.081 + (0.147-inset)*round(c,0.86);
    const arch = 0.009*Math.exp(-(((z-0.047)/0.045)**2))*(1-outer*0.56);
    const y = 0.011*ramp(0.174,0.232,z) + 0.004*ramp(-0.047,-0.066,z) + arch;
    return { x,y,z };
  };
  const last = (a: number, h: number, inset: number): Vec3 => {
    const { x,y,z } = shape(a,inset);
    return [at[0]+x,y+h,z];
  };

  pattern.part('sole.'+side, () => {
    const layers: [number,number,Ink][] = [
      [0,0.004,heel],[0.004,0.001,sole],[0.014,0,heel],[0.015,-0.001,welt],
      [0.019,-0.001,rim],[0.021,0.0015,welt],[0.0215,0.005,dark],
    ];
    const start = pattern.grid(around,layers.length-1, (u,v,_i,j) => {
      const [h,inset,c] = layers[j], p = last(angle(u),h,inset);
      return { p,c,w: ball(p[2],p[1]),uv:[u,v] };
    }, { loop:true });
    // Close the tread across the width of the sole at each longitudinal station.
    // The metatarsal bend runs across the same row of triangles as on the upper.
    const tip = start+around/2;
    for (let i = 0; i < around/2; i++) {
      const a = tip-i, b = tip-i-1, c = tip+i, d = tip+i+1;
      if (i !== 0) pattern.indices.push(a,b,c);
      if (i !== around/2-1) pattern.indices.push(c,b,d);
    }
  });

  // One continuous vamp from the welt into the tongue and the ankle.
  const vamp = (a: number, j: number): Vec3 => {
    const s = Math.sin(a), c = Math.cos(a);
    const outer = last(a,0.020,0.004);
    const ankle: Vec3 = [at[0]+s*0.043,0.129-0.007*c,0.004+c*0.052];
    const front = ramp(-0.15,0.8,c);
    const base: Vec3 = [outer[0],outer[1]+0.007,outer[2]];
    const aim = (width: number, y: number, toe: number, frontZ: number, backZ: number, fit: number): Vec3 => {
      const t = (outer[2]+0.062)/0.286;
      const x = (1-fit)*(outer[0]-at[0])*width+fit*s*width*0.050;
      return [at[0]+x,y + toe*front, backZ+t*(frontZ-backZ)];
    };
    const rows: Vec3[] = [
      outer,base,
      aim(1.015,0.043,0.003,0.220,-0.062,0.0),
      aim(0.985,0.056,-0.002,0.211,-0.063,0.0),
      aim(0.935,0.069,-0.008,0.191,-0.064,0.06),
      aim(0.89,0.083,-0.013,0.151,-0.063,0.28),
      aim(0.92,0.096,-0.014,0.109,-0.060,0.52),
      aim(0.91,0.108,-0.010,0.082,-0.057,0.75),
      [at[0]+s*0.045,0.119-0.006*c,0.006+c*0.058],
      ankle,
    ];
    return rows[j];
  };
  const bootSkin = (y: number,z: number): Skin => {
    const ankle = ramp(0.045,0.160,y-0.025*ramp(0,0.11,z));
    return blend(ball(z,y),legs[side](y-top,-z),ankle);
  };
  pattern.part('vamp.'+side, () => {
    const dyes = [dark,dark,tan,[151,83,50],welt,tan,[132,65,41],dark,tan,dark] as Ink[];
    pattern.grid(around,9,(u,v,_i,j) => {
      const a = angle(u), p = vamp(a,j);
      const c = scale(dyes[j],0.90+0.12*Math.cos(a*2));
      return { p,c,w:bootSkin(p[1],p[2]),uv:[u,v] };
    }, { loop:true });
  });

  // Scrunched leather, darker under the turned cuff. Back seam dips below
  // the knee. The same pressure supports deform boot and trouser together.
  type Section = [height: number, rx: number, rz: number, z: number, ink: Ink, dip: number, wrinkle: number];
  const shaft: Section[] = [
    [0.129,0.043,0.052,0.004,dark,-0.007,0],
    [0.135,0.049,0.055,0.003,welt,-0.004,0.004],
    [0.143,0.050,0.055,0.001,tan,0,0.006],
    [0.147,0.046,0.048,0,dark,0.001,0.007],
    [0.162,0.049,0.053,-0.002,tan,0.003,-0.005],
    [0.171,0.053,0.055,-0.003,welt,0.005,-0.008],
    [0.182,0.049,0.050,-0.003,dark,0.004,-0.007],
    [0.194,0.051,0.054,-0.006,tan,0.004,-0.001],
    [0.222,0.052,0.057,-0.009,tan,0.002,0.007],
    [0.258,0.057,0.061,-0.011,dark,0.003,0.004],
    [0.283,0.064,0.066,-0.013,tan,0.006,0.003],
    [0.298,0.065,0.068,-0.014,dark,0.007,0.002],
    [0.302,0.077,0.079,-0.014,dark,0.007,0.002],
    [0.307,0.077,0.079,-0.014,welt,0.007,0.002],
    [0.311,0.076,0.078,-0.014,rim,0.007,0.002],
    [0.313,0.075,0.077,-0.014,tan,0.008,0.002],
    [0.342,0.073,0.076,-0.017,[134,66,40],0.014,0.003],
    [0.349,0.072,0.075,-0.017,welt,0.016,0.003],
    [0.352,0.068,0.070,-0.017,rim,0.016,0.003],
    [0.351,0.061,0.063,-0.017,dark,0.016,0.003],
  ];
  const tube = (a: number, j: number): Vec3 => {
    const [h,rx,rz,z,,dip,wrinkle] = shaft[j];
    return [at[0]+rx*Math.sin(a), h+dip*Math.cos(a)+wrinkle*Math.sin(a*2), z+rz*Math.cos(a)];
  };
  pattern.part('shaft.'+side, () => {
    pattern.grid(around,shaft.length, (u,v,i,j) => {
      const a = angle(u), edge = j===shaft.length;
      const p = edge ? bootEdge(rig,side,i) : tube(a,j);
      return { p,c:scale(edge ? heel : shaft[j][4],0.91+0.12*Math.cos(a)),w:bootSkin(p[1],p[2]),uv:[u,v] };
    }, { loop:true });
  });

  // Trace both straps on the actual upper. Measure the strip on the surface
  // so its width stays constant as the leather turns up the instep.
  pattern.part('straps.'+side, () => {
    for (const upper of [false,true]) {
      const panel = upper ? tube : vamp;
      const strip = [[-0.015,-0.001,heel],[-0.014,0.004,welt],[-0.011,0.004,dark],
        [0.010,0.004,dark],[0.012,0.004,welt],[0.013,-0.001,heel]] as const;
      const atStrap = (a: number, offset: number, r: number): Vec3 => {
        const seam = (upper ? 9 : 6);
        const turn = upper ? 0.017 : 0.008;
        let dist = offset + turn*Math.cos(a) - 0.010*Math.sin(a)*sign;
        let p = panel(a,seam);
        const step = Math.sign(dist) || 1;
        for (let j = seam+step; j > 0 && j < (upper ? 12 : 10); j+=step) {
          const next = panel(a,j);
          const length = Math.hypot(...sub(next,p));
          if (length >= Math.abs(dist)) {
            p = mix(p,next,Math.abs(dist)/length);
            break;
          }
          p = next;
          dist -= step*length;
        }
        const front = upper ? 0 : ramp(0,0.8,Math.cos(a));
        return [p[0]+Math.sin(a)*r,p[1]+r*front*0.68,p[2]+Math.cos(a)*r*(1-front*0.23)];
      };
      pattern.grid(around,5,(u,v,_i,j) => {
        const [dy,r,c] = strip[j], p = atStrap(angle(u),dy,r);
        return { p,c,w:bootSkin(p[1],p[2]),uv:[u,v] };
      }, { loop:true });
      const p = atStrap(1.25*sign,0,0.004), w = bootSkin(p[1],p[2]);
      pattern.oval(p,[0.009,0.012,0.012],brass,w,10,5);
    }
  });
}

export function boots(pattern: Pattern, legs: LegSkin) {
  for (const side of sides) shoe(pattern, side, legs);
}
