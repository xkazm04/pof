import { jointPosition, jointRotation, quatFromAxisAngle, quatMultiply, quatRotate } from '@pof-std/engine-motion';
import { blend, type Skin, type Ink, type Pattern } from './dressMesh.ts';
import { add, clamp, mix, ramp, scale, sides, TAU, unit, type Side } from './dressRig.ts';
import { mm, skinNormal, skinTone, surface, type Expression } from './face.ts';

const lid: Ink = [139,66,51], lash: Ink = [38,20,27];
const dark: Ink = [49,27,27], white: Ink = [255,249,221];
const radius = 27;

function orbit(u: number) {
  const x = 13+42*u;
  const wide = Math.sin(Math.PI*u)**0.78 * ramp(0.034,0.235,u);
  const y = -2.0+3.8*u;
  const z = 99.0-0.30*(x-32)-0.029*(x-32)**2;
  const top = Math.asin((0.55+7.7*wide)/radius);
  const low = Math.asin((-0.44-6.1*wide)/radius);
  return { x,y,z,wide,top,low };
}

function eye(pattern: Pattern, side: Side, expressionAt: Expression) {
  const sign = side==='l' ? 1 : -1;
  const along = (u: number) => orbit(side==='l' ? u : 1-u);
  const n = 20;
  const pupilX = 34.8*sign, pupilY = 0.95;
  // A convex almond under the lashes. The iris, limbal ring and glints
  // follow the curvature of this surface.
  const sphere = (x: number,y: number,height: number) => {
    const o = orbit((Math.abs(x)-13)/42);
    return mm(x,y,o.z+height+Math.sqrt(radius**2-(y-o.y)**2)-radius);
  };
  // The cornea is flatter toward the temple. Slide four local axes along
  // its horizontal profile and turn the iris around each one vertically.
  // Glints travel with the pupil, behind the same moving upper lid.
  const pivots = [22,29,36,43].map(x => {
    const {rig} = pattern;
    return rig.helper('look.'+side+'.'+x,(w,state)=>{
      const [dx,dy] = state.focus ?? [0,0];
      const o = orbit((x+sign*dx-13)/42);
      const q = jointRotation(w,'head');
      const p = rig.local('head',mm(sign*o.x,o.y,o.z-radius));
      return {
        p:add(jointPosition(w,'head'),quatRotate(q,p)),
        q:quatMultiply(q,quatFromAxisAngle([1,0,0],-dy/radius)),
      };
    });
  });
  const irisSkin = (x: number): Skin => {
    const u = (Math.abs(x)-22)/7;
    const i = Math.max(0,Math.min(2,Math.floor(u)));
    return blend(pivots[i],pivots[i+1],clamp(u-i));
  };
  pattern.part('eye.'+side, () => {
    pattern.grid(n,6,(u,v) => {
      const o = along(u), angle = o.low + (o.top-o.low)*v;
      const p = sphere(sign*o.x,o.y+radius*Math.sin(angle),0);
      const c = mix([178,113,91],mix([244,224,193],[181,147,129],v**3),ramp(0,0.68,o.wide));
      return { p,c,w:'head' };
    });

    const iris: [number,Ink][] = [
      [0.8,[16,11,17]], [4.45,[19,10,18]], [4.88,[34,19,21]], [5.15,[125,58,25]],
      [5.7,[218,137,45]],[7.2,[182,103,34]],[8.5,[116,77,43]],[8.9,[74,38,34]],[9.75,[36,18,24]],
    ];
    const radial = 36;
    const start = pattern.grid(radial,iris.length-1,(u,_v,i,j) => {
      const [r,tint] = iris[j];
      const x = pupilX+r*Math.sin(TAU*u), y = pupilY+r*Math.cos(TAU*u);
      const streak = 0.128*Math.sin(13*TAU*u+0.27*j)+0.067*Math.cos(8*TAU*u+0.9);
      const fleck = j>2 && j<7 ? streak : 0;
      const c = scale(tint,1.07-0.71*ramp(-3,6,y)+fleck);
      if (j>3 && j<7) c[1] += 13*ramp(-3,-6,y)*Math.cos(3*TAU*i/radial);
      return { p:sphere(x,y,0.42),w:irisSkin(x),c };
    },{loop:true});
    const centre = pattern.vertex({ p:sphere(pupilX,pupilY,0.42),w:irisSkin(pupilX),c:iris[0][1] });
    for (let i=0; i<radial; i++) pattern.indices.push(centre,start+i+1,start+i);
    for (const [x,y,r] of [[-3.1,3.8,2.1],[-5.7,1.55,0.54],[3.9,-3.45,0.79]]) {
      const v = pattern.vertex({ p:sphere(pupilX+x,pupilY+y,0.85),w:irisSkin(pupilX+x),c:white });
      for (let i=0; i<10; i++) {
        const a = i*TAU/10;
        const p = sphere(pupilX+x+r*Math.cos(a),pupilY+y+r*Math.sin(a),0.85);
        pattern.vertex({ p,c:white,w:irisSkin(pupilX+x+r*Math.cos(a)) });
        pattern.indices.push(v,v+1+i,v+1+(i+1)%10);
      }
    }
  });

  const controls = Array.from({ length:n+1 },(_,i) => {
    const o = along(i/n);
    return pattern.rig.accessory('close.'+side+'.'+i,'head',mm(sign*o.x,o.y,o.z-radius),[1,0,0],
      state => (state.blink??0)*(o.top-o.low-0.014)*360/TAU);
  });
  pattern.part('lids.'+side, () => {
    // Each column revolves about its own centre. Extra rows start behind the
    // brow. They unroll to cover the cornea without losing radius mid-blink.
    const arcs = [-0.036,-0.010,0.076,0.082,0.16,0.24,0.32,0.40,0.48,
      0.56,0.64,0.72,0.80,0.88,0.96,1.04];
    const start = pattern.grid(n,arcs.length-1,(u,_v,i,j) => {
      const o = along(u), x = sign*o.x;
      const extent = 0.29+0.71*o.wide+0.58*ramp(40,52,o.x)+0.02*ramp(51,55,o.x);
      const a = o.top+arcs[j]*(j<4 ? extent : 1);
      const depth = j===0 ? -0.10 : (j<4 ? 2.5 : 2.15);
      const y = o.y+(radius+depth)*Math.sin(a);
      const z = o.z+(radius+depth)*Math.cos(a)-radius;
      const c: Ink = j<3 ? lash : j===3 ? lid : mix([219,124,80],[159,72,61],ramp(4,8,j));
      return { p:mm(x,y,z),c,w:controls[i] };
    });
    // Taper beyond the outer corner without pulling the lid off the eye.
    const edge = side==='l' ? n : 0;
    const o = along(edge/n);
    const a = start+edge+n+1, b = a+n+1;
    const tip = pattern.vertex({p:mm(sign*(o.x+4.2),o.y+2.82,o.z-0.18),w:controls[edge],c:lash});
    pattern.indices.push(a,side==='l' ? tip : b,side==='l' ? b : tip);
  });
  pattern.part('lower.'+side, () => {
    pattern.grid(n,7,(u,_v,_i,j) => {
      const o = along(u), x = sign*o.x;
      const a = o.low+[-0.43,-0.36,-0.29,-0.205,-0.124,-0.055,0.008,0.023][j];
      const r = radius+[0.6,0.8,1,1.2,1.34,1.45,1.35,-0.2][j];
      const y = o.y+r*Math.sin(a), z = o.z+r*Math.cos(a)-radius;
      const rim = mix([149,68,61],dark,ramp(0.35,0.9,(o.x-13)/42));
      const dye: Ink[] = [skinTone(x,y),[207,124,80],[190,100,75],[188,97,75],
        [213,124,88],[222,136,104],rim,rim];
      const base = surface(x,y);
      const fade = ramp(4.0,0.8,j);
      const p = mm(x,y,z+(base-0.44-z)*fade);
      const c = mix(dye[j],mix(skinTone(x,y),[130,58,43],0.11),ramp(5,2,j));
      const normal = unit(mix([sign*(0.30+0.058*(o.x-32)),Math.sin(a),Math.cos(a)],
        skinNormal(x,y),ramp(4.9,2.7,j)));
      return { p,c,n:normal,w:'head' };
    });
  });
  // Thick, tapered brows with a slight difference in height.
  pattern.part('brow.'+side, () => {
    pattern.grid(22,5,(u,_v,_i,j) => {
      const t = side==='l' ? u : 1-u;
      const x = sign*(10.5+51*t);
      const arch = 19.7+6.6*Math.sin(2.36*t)-7.7*ramp(0.65,1,t)+sign*(2.5-2.0*t);
      const width = (0.20+0.77*ramp(-0.04,0.14,t))*(1-0.79*ramp(0.49,1.14,t)-0.179*t);
      const y = arch+[-4.7,-4,-1,1.3,4.1,4.8][j]*width;
      const z = surface(x,y)+[-0.6,1.4,1.8,1.9,1.3,-0.6][j]*(0.10+0.9*ramp(0,0.14,t)*ramp(1.02,0.72,t));
      const c = mix([46,20,25],[102,43,32],0.14+0.68*ramp(0,5,j)+0.18*ramp(0.17,0,t));
      const comb = 0.98+0.069*Math.sin(49*t-0.64*j);
      c[0] *= comb;
      return { p:mm(x,y,z),c,w:expressionAt(x,y) };
    });
  });
}

export function eyes(pattern: Pattern, expressionAt: Expression) {
  for (const side of sides) eye(pattern,side,expressionAt);
}
