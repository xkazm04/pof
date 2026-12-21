import type { Vec3 } from '@pof-std/engine-motion';
import { type Ink, type Pattern, type Stitch, blend } from './dressMesh.ts';
import { mix, ramp, scale } from './dressRig.ts';

export function neck(pattern: Pattern,seam: Stitch[]) {
  const { rig } = pattern;
  const n = seam.length-1;
  const y = rig.at('neck')[1]+0.12;
  pattern.part('neck', () => {
    pattern.grid(n,7, (u,t,i) => {
      const base = seam[i];
      const phi = Math.atan2(base.p[0],base.p[2]-0.008);
      const s = Math.sin(phi), c = Math.cos(phi);
      const under = ramp(0.33,1,t);
      const top: Vec3 = [(0.048+0.009*under)*s, y,0.011+(0.053+0.012*under)*c];
      const p = mix(base.p,top,t);
      const hollow = 0.006*Math.sin(Math.PI*t);
      p[0] -= hollow*s;
      p[2] -= hollow*c;
      const w = blend(blend(base.w,'neck',ramp(0,0.68,t)),'head',0.68*ramp(0.4,1,t));
      const dye: Ink = [198,118,77];
      return { p,c:scale(dye,0.80+0.08*c-0.21*t*ramp(0,0.78,c)+0.085*Math.sin(Math.PI*t)),w,uv:[u,t] };
    },{loop:true});
  });
}
