import type { Vec3 } from '@pof-std/engine-motion';
import { type Ink, type Pattern, blend } from './dressMesh.ts';
import { ramp, scale, TAU } from './dressRig.ts';

export function neck(pattern: Pattern) {
  const { rig } = pattern;
  const at = rig.at('neck');
  const throat = rig.bend('throat','chest','neck',0.5);
  const rows = [
    [-0.034,0.071,0.066,-0.002],
    [-0.010,0.067,0.065,-0.001],
    [0.010,0.062,0.062,0],
    [0.032,0.055,0.058,0.004],
    [0.052,0.050,0.054,0.009],
    [0.075,0.047,0.052,0.011],
    [0.098,0.052,0.058,0.011],
    [0.122,0.058,0.065,0.011],
  ];
  pattern.part('neck', () => {
    pattern.grid(28,rows.length-1, (u,v,_i,j) => {
      const [d,rx,rz,z] = rows[j], phi = TAU*u, sine = Math.sin(phi), c = Math.cos(phi);
      const p: Vec3 = [rx*sine,at[1]+d,z+rz*c];
      const w = d<0.015 ? blend('chest',throat,ramp(-0.051,0.015,d)) :
        d<0.075 ? blend(throat,'neck',ramp(0.015,0.075,d)) :
        blend('neck','head',ramp(0.078,0.15,d));
      const dye: Ink = [198,118,77];
      return { p,c:scale(dye,0.91+0.07*c-0.18*ramp(0.018,0.069,d)*ramp(0,0.78,c)),w,uv:[u,v] };
    },{loop:true});
  });
}
