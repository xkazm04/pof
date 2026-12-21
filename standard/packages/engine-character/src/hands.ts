import type { JointName, Vec3 } from '@pof-std/engine-motion';
import { cheek, olive, shade } from './dyes.ts';
import { blend, type Ink, type Pattern, type Skin, type Stitch } from './dressMesh.ts';
import { add, cross, mix, ramp, round, scale, sides, sub, TAU, unit, type Side } from './dressRig.ts';

const digits = ['index','middle','ring','pinky'] as const;
const rose: Ink = [218,121,86];
const nail: Ink = [229,149,118];
const knuckle: Ink = [185,88,68];
const length = (a: Vec3,b: Vec3) => Math.hypot(...sub(a,b));
const around = 12;
export const wristSamples = 36;

/** Inner edge shared by the leather lining and the heel of the hand. */
export function wristEdge(pattern: Pattern, side: Side, i: number): Pick<Stitch,'p'|'w'> {
  const phi = TAU*(i%wristSamples)/wristSamples;
  const p = pattern.rig.at(`hand.${side}`,0.023*Math.sin(phi),0.022,0.034*Math.cos(phi));
  return { p,w:`forearm.twist.${side}` };
}

/** Traverse the positive-X wall first, then come back on the negative-X wall.
 * An internal web is shared by adjacent fingers. There is no buried front
 * plate that can stick through the palm when the knuckles bend. */
function hand(pattern: Pattern, side: Side) {
  const { rig } = pattern;
  const startOfHand = pattern.vertices.length;
  const sign = side==='l' ? 1 : -1;
  const wrist: JointName = `hand.${side}`, radius: JointName = `forearm.twist.${side}`;
  const carpal = rig.bend('wrist.'+side,radius,wrist,0.5);
  const local = (p: Vec3) => rig.at(wrist,...p);
  const axis = (p: Vec3) => sub(local(p),rig.at(wrist));
  const fingers = digits.map((name,i) => {
    const j1: JointName = `${name}1.${side}`, j2: JointName = `${name}2.${side}`, j3: JointName = `${name}3.${side}`;
    const base = rig.local(wrist,rig.at(j1));
    return {
      name,j1,j2,j3,base,
      first: length(rig.at(j1),rig.at(j2)), second:length(rig.at(j2),rig.at(j3)),
      // Same distal ratios as the rig's hand layout.
      end: rig.rig.measurements.handLength*[0.097,0.108,0.107,0.093][i],
      width:[0.0109,0.0110,0.0102,0.0091][i],
    };
  });
  const across = [0.0368,0.0123,-0.0112,-0.0333,-0.0512];
  const depth = [0.098,0.102,0.097,0.086,0.081];
  const palm: number[] = [];

  const wristSkin = (d: number) => d<0 ? blend(radius,carpal,ramp(-0.022,0,d)) : blend(carpal,wrist,ramp(0,0.038,d));
  const acrossAt = (v: number, list: number[]) => {
    const j = Math.min(3,Math.floor(v/4)), f = v/4-j;
    return list[j]+f*(list[j+1]-list[j]);
  };
  const palmAt = (i: number,j: number): Stitch => {
    if (j===0) return { ...wristEdge(pattern,side,i+1),c:shade,uv:[i/wristSamples,0] };
    const edge = i===17 || i===35;
    const k = edge ? (i===17 ? 16 : 0) : i<17 ? i : 34-i;
    const outer = (i<17 ? 1 : -1)*sign;
    const face = (k-8)/8;
    const thumb = Math.exp(-(((k-2)/4)**2)), pinky = Math.exp(-(((k-14)/4)**2));
    const scallop = Math.sin(k*Math.PI/4)**2;
    const end = acrossAt(k,depth);
    const d = [-0.022,-0.016,-0.009,0,0.017,0.032,0.049,0.50*end+0.018,end-0.017,end-0.006,end][j];
    const spread = ramp(0.001,0.073,d), last = ramp(end-0.026,end,d);
    const z0 = -face*0.031;
    const z = z0*(1-spread) + acrossAt(k,across)*spread +
      (k>14 ? (k-14)*0.0014 : 0)*Math.sin(Math.PI*spread) +
      (edge ? -face*(0.0032-0.002*spread) : 0) + thumb*0.006*Math.sin(Math.PI*spread);
    const thick = [0.023,0.022,0.0215,0.0225,0.022,0.021,0.020,0.018,0.017,0.014,0.0105][j];
    const pad = (outer>0 ? 0 : (thumb*0.009+pinky*0.005-0.0015))*Math.sin(Math.PI*spread);
    const mountain = Math.exp(-(((end-d-0.012)/0.014)**2));
    const tendon = outer>0 ? (scallop-.45)*spread*(1-last) : 0;
    const rx = thick*(1-0.47*Math.abs(face)**2.5*(1-0.47*last)) + pad +
      scallop*(0.0018*spread) + 0.0014*tendon + (outer>0 ? 0.0018*mountain*scallop : 0);
    const x = edge ? 0 : (i<17 ? rx : -rx);
    const n = Math.min(3,Math.floor(k/4));
    let w = wristSkin(d);
    if (last>0) {
      const start = fingers[n].j1;
      const bone = k%4===0 && k>0 && k<16 ? blend(fingers[n-1].j1,start,0.5) : start;
      w = blend(w,bone,0.52*last);
    }
    const blush = mix(j<2 ? shade : olive,outer<0 ? rose : cheek,0.5*spread+0.35*last);
    const c = scale(mix(blush,knuckle,mountain*(.45+.27*scallop)+.14*last),.99+.07*tendon);
    return { p:local([x,-d,z]),c,w,uv:[i/36,j/10] };
  };
  const join = (up: number[],down: number[]) => {
    for (let i=0; i<up.length; i++) {
      const k = (i+1)%up.length;
      if (up[i]<0 || up[k]<0 || down[i]<0 || down[k]<0) continue;
      pattern.indices.push(up[i],down[k],up[k], up[i],down[i],down[k]);
    }
  };
  const webs: number[] = [];
  const first = side==='l' ? 31 : 33;
  const rim: number[] = [];
  pattern.part('palm.'+side, () => {
    let ring: number[] = [];
    const rows: number[][] = [];
    for (let j=0; j<=10; j++) {
      const next = Array.from({ length:36 },(_,i) => {
        const gap = (i+36-first)%36;
        if (j>3 && j<7 && gap>0 && gap<6) return -1;
        return pattern.vertex(palmAt(i,j));
      });
      rows.push(next);
      if (j>0) join(ring,next);
      ring = next;
    }
    // Leave an opening that wraps further onto the palm than the back
    // of the hand. The first metacarpal takes this skin with it.
    for (let i=0; i<6; i++) rim.push(rows[3][(first+i)%36]);
    for (let j=3; j<7; j++) rim.push(rows[j][(first+6)%36]);
    for (let i=6; i>0; i--) rim.push(rows[7][(first+i)%36]);
    for (let j=7; j>3; j--) rim.push(rows[j][first]);
    palm.push(...ring);
    webs.push(palm[35],0,0,0,palm[17]);
    // At the three web spaces the finger rings share the two edges through
    // this midpoint. Put a small shaded scallop between the knuckles.
    for (let k=1; k<4; k++) {
      const a = palmAt(k*4,10);
      webs[k] = pattern.vertex({ ...a,p:local([0,-depth[k]+0.001,across[k]]),c:rose });
    }
  });


  // A low arched nail, rounded at the cuticle and flatter at the tip.
  // Seat the perimeter under the fingertip so neither side shows daylight.
  const plate = (origin:Vec3, normal:Vec3, along:Vec3, half:number, wide:number, w:Skin) => {
    const across = cross(normal,along);
    const at = (u:number,v:number,drop:number) => {
      const relief = .00105 + half*.145*u - wide*.34*v*v - half*.084*u*u - drop;
      return local(add(add(origin,scale(normal,relief)),add(scale(along,half*u),scale(across,wide*v))));
    };
    const centre = pattern.vertex({p:at(0,0,0),c:nail,w});
    const count = 20;
    let previous: number[] = [];
    for (const [j,r] of [.62,.9,1,1.04].entries()) {
      const ring: number[] = [];
      for (let k=0;k<count;k++) {
        const a = TAU*k/count;
        const u = r*round(Math.cos(a),.69);
        const v = r*round(Math.sin(a),.76)*(1-.065*u);
        const c = j===3 ? knuckle : u<-.59 ? mix(nail,[255,211,162],.72) :
          mix(nail,[247,191,155],.52*Math.exp(-((v-.41)**2)*13));
        ring.push(pattern.vertex({p:at(u,v,[0,.0001,.00038,.0022][j]),c,w}));
      }
      for (let k=0;k<count;k++) {
        const i = (k+1)%count;
        if (!j) pattern.indices.push(centre,ring[k],ring[i]);
        else pattern.indices.push(previous[k],ring[k],ring[i], previous[k],ring[i],previous[i]);
      }
      previous=ring;
    }
  };

  for (const [n,f] of fingers.entries()) pattern.part(f.name+'.'+side, () => {
    let up = [
      ...palm.slice(n*4,n*4+5),webs[n+1],
      ...palm.slice(30-n*4,35-n*4),webs[n],
    ];
    const a = f.first, b = a+f.second, c = b+f.end;
    const sections: [number,number,Ink][] = [
      [0.45*a,1.00,rose],[0.65*a,0.93,cheek],[a-0.008,0.92,olive],
      [a-0.003,0.98,rose],[a,1.00,knuckle],[a+0.003,0.965,rose],
      [a+0.008,0.89,olive],[(a+b)/2,0.85,cheek],
      [b-0.005,0.84,olive],[b,0.90,knuckle],[b+0.005,0.83,olive],
      [b+f.end*0.58,0.77,rose],[c-0.003,0.62,rose],[c-0.001,0.38,rose],
    ];
    for (const [j,[d,r,tint]] of sections.entries()) {
      const w = d<(a+b)/2 ? blend(f.j1,f.j2,ramp(a-0.015,a+0.015,d)) :
        blend(f.j2,f.j3,ramp(b-0.011,b+0.011,d));
      const ring: number[] = [];
      for (let i=0; i<around; i++) {
        const phi = (i+1)*TAU/around;
        const x = f.width*r*round(Math.sin(phi),0.90)-sign*0.001*ramp(b,c,d);
        const z = f.width*r*0.918*round(Math.cos(phi),0.90);
        const p = local(add(f.base,[x,-d,z]));
        const edge = Math.abs(Math.cos(phi));
        const warm = tint===knuckle ? mix(rose,tint,0.47-0.58*edge*edge) : tint;
        const color = scale(warm,0.968+0.045*Math.sin(phi)*sign);
        ring.push(pattern.vertex({ p,c:color,w,uv:[i/around,j/sections.length] }));
      }
      join(up,ring);
      up = ring;
    }
    const tip = pattern.vertex({ p:local(add(f.base,[-sign*0.001,-c,0])), w:f.j3,c:rose });
    for (let i=0; i<around; i++) pattern.indices.push(tip,up[(i+1)%around],up[i]);
    const centre = add(f.base,[sign*(f.width*0.776-.00048),-c+f.end*0.485,0]);
    plate(centre,[sign,0,0],[0,1,0],f.end*.293,f.width*.49,f.j3);
  });

  pattern.part('thumb.'+side, () => {
    const j1: JointName = `thumb1.${side}`, j2: JointName = `thumb2.${side}`, j3: JointName = `thumb3.${side}`;
    const base = rig.local(wrist,rig.at(j1));
    const ray = unit(sub(rig.local(wrist,rig.at(j2)),base));
    const ex = unit(cross([0,0,1],ray)), ey = scale(ray,-1), ez = cross(ex,ey);
    const a = length(rig.at(j1),rig.at(j2)), b = a+length(rig.at(j2),rig.at(j3));
    const c = b + rig.rig.measurements.handLength*0.158;
    // The muscle pad begins inside the heel of the hand. Its cross-section
    // flattens against the palm before leaving the hand along the thumb ray.
    const sections: [number,number,number,Ink][] = [
      [a,0.0155,0.018,rose],[a+0.009,0.0128,0.0136,olive],
      [(a+b)/2,0.0125,0.012,cheek],[b-0.007,0.0114,0.0115,olive],
      [b,0.012,0.012,mix(rose,knuckle,.42)],[b+0.009,0.0115,0.0115,olive],
      [c-0.012,0.0105,0.011,cheek],[c-0.005,0.009,0.0095,rose],
      [c-0.001,0.005,0.005,rose],
    ];
    const along = (d: number) => add(base,scale(ray,d));
    const count = rim.length;
    const tube = (i: number,j: number): Stitch => {
      const [d,rx,rz,tint] = sections[j], phi = TAU*(i-3)/count;
      const delta = add(scale(ex,rx*Math.sin(phi)),scale(ez,rz*Math.cos(phi)));
      const p = local(add(along(d),delta));
      const w = d<(a+b)/2 ? blend(j1,j2,ramp(a-0.018,a+0.018,d)) : blend(j2,j3,ramp(b-0.015,b+0.015,d));
      return { p,c:tint,w,uv:[i/count,j/sections.length] };
    };
    const patch = [...rim];
    let up = rim;
    for (const t of [0.30,0.65]) {
      const ring = rim.map((v,i) => {
        const a = pattern.vertices[v], b = tube(i,0);
        const phi = TAU*(i-3)/count;
        const f = Math.sin(t*Math.PI);
        const swell = axis([0.0016*f*(Math.sin(phi)-sign),0.001*f*(3+2*Math.cos(phi)),0.002*f]);
        const p = add(mix(a.p,b.p,t),swell);
        return pattern.vertex({ p,c:mix(a.c,cheek,t),w:blend(a.w,j1,t) });
      });
      patch.push(...ring);
      join(up,ring);
      up = ring;
    }
    for (let j=0; j<sections.length; j++) {
      const ring = rim.map((_,i) => pattern.vertex(tube(i,j)));
      if (j<2) patch.push(...ring);
      join(up,ring);
      up = ring;
    }
    const tip = pattern.vertex({ p:local(along(c)),w:j3,c:rose });
    for (let i=0; i<count; i++) pattern.indices.push(tip,up[(i+1)%count],up[i]);
    pattern.relax(patch,4,0.56);
    const outward = add(scale(ex,0.6*sign),scale(ez,0.8));
    const centre = add(along(c-0.015),scale(outward,0.01072));
    plate(centre,outward,ey,.0081,.0062,j3);
  });

  // Keep the skin wash continuous from the wrist across each knuckle.
  for (let i=startOfHand;i<pattern.vertices.length;i++) {
    const v = pattern.vertices[i];
    const [,y,z] = rig.local(wrist,v.p);
    v.uv = [.41+z/.21,.88+y/.25];
  }
}

export function hands(pattern: Pattern) {
  for (const side of sides) hand(pattern,side);
}
