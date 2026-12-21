import type { Vec3 } from '@pof-std/engine-motion';
import { bronze, gold, hide, ink, lagoon, linen, oxblood, shine, straw, tide } from './dyes.ts';
import { blend, type Ink, type Pattern, type Skin, type Stitch } from './dressMesh.ts';
import { add, cross, mix, scale, TAU, unit } from './dressRig.ts';
import { panelAt, spineSkin } from './tunic.ts';

/** A hammer-bevelled four-point compass. The same stamp is on the bag and the buckle. */
export function compass(pattern: Pattern, p: Vec3, size: number, x: Vec3, y: Vec3, w: Skin) {
  const z = unit(cross(x,y));
  const brass: [number,number,number,Ink][] = [
    [0.20,0,0.07,tide], [0.41,0,0.08,ink], [0.43,0,0.15,bronze],
    [0.50,0,0.19,shine],[0.59,0,0.19,gold],[0.91,0.35,0.14,gold],
    [1,0.36,0.06,bronze],[1,0.36,-0.17,oxblood],
  ];
  pattern.grid(16,brass.length-1,(u,_v,i,j) => {
    const [r,cut,depth,c] = brass[j];
    const radius = r - cut*(i%4 === 0 ? 0 : i%2 === 0 ? 1 : 0.87);
    const dx = scale(x,Math.sin(TAU*u)*radius), dy = scale(y,Math.cos(TAU*u)*radius);
    const point = add(p,scale(add(add(dx,dy),scale(z,depth)),size));
    return { p:point,w,c:scale(c,0.94+0.12*Math.cos((u-0.1)*TAU)) };
  },{ loop:true });
  pattern.oval(add(p,scale(z,size*0.10)),[0.35*size,0.35*size,0.21*size],lagoon,w,12,6,[x,y,z]);
}

export function fastenings(pattern: Pattern, vest: (column: number,row: number) => Stitch) {
  const centre = 1.061;
  const edge: [number,number,Ink][] = [
    [2.78,-0.002,ink],[2.83,0.009,hide],[2.95,0.010,oxblood],
    [3.24,0.010,ink],[3.82,0.010,oxblood],[4.13,0.010,oxblood],
    [4.27,0.009,hide],[4.34,-0.002,ink],
  ];
  const band = (column: number, row: number, lift: number) => {
    const a = column/48*TAU;
    const { p } = panelAt(column,row+0.36*Math.sin(a));
    const point = add(p,[Math.sin(a)*lift,0,Math.cos(a)*lift]);
    return { p:point, w:spineSkin(p[1]) };
  };
  pattern.part('belt', () => {
    pattern.grid(48,edge.length-1,(u,v,i,j) => {
      const [row,h,c] = edge[j];
      return { ...band(i-24,row,h),c,uv:[u,v] };
    },{ loop:true });
    for (const x of [-9,-4,6,12,19,-18]) {
      pattern.grid(2,edge.length-1,(u,_v,i,j) => {
        const [row,h] = edge[j];
        const outside = j===0 || j===edge.length-1 ? 0 : i===1 ? 0.006 : 0.001;
        return { ...band(x+0.85*(u-0.5),row,h+outside),c:i===1 ? hide : bronze };
      });
    }
  });
  pattern.part('buckle', () => {
    compass(pattern, [0,centre-0.004,0.134],0.044,[1,0,0],[0,1,0],spineSkin(centre));
    for (const x of [3.25,4.35,-2.8]) {
      const { p,w } = band(x,3.54,0.010);
      pattern.oval(p,[0.005,0.005,0.004],gold,w,8,4);
    }
  });
  pattern.part('laces', () => {
    for (const j of [10.5,11.8,12.95]) {
      for (const side of [-1,1]) {
        const end = (i: number, row: number) => {
          const { p,w } = vest(3.9*i,row);
          return { p:add(p,[0,0,0.002]),w };
        };
        const a = end(side,j), b = end(-side,j+0.88);
        pattern.oval(a.p,[0.008,0.007,0.0045],gold,a.w,8,4);
        pattern.oval(b.p,[0.008,0.007,0.0045],bronze,b.w,8,4);
        pattern.cord(Array.from({ length:7 },(_,i) => {
          const t = i/6;
          const centre = vest(0,j+0.88*t);
          const edge = mix(a.p,b.p,t);
          const bow = Math.sin(t*Math.PI);
          const z = centre.p[2]+(side<0 ? 0.009 : 0.016);
          const p: Vec3 = [edge[0],edge[1]-0.002*bow,edge[2]+(z-edge[2])*bow**0.72];
          return { p,c:side<0 ? straw : linen, w:blend(blend(a.w,b.w,t),centre.w,bow), r:0.003 };
        }),5);
      }
    }
  });
}
