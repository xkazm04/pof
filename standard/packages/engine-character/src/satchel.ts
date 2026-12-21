import { jointPosition, jointRotation, quatConjugate, quatRotate, type Vec3, type WorldJoints } from '@pof-std/engine-motion';
import { type Ink, type Pattern } from './dressMesh.ts';
import { add, cross, ramp, round, scale, sub, TAU, unit } from './dressRig.ts';
import { bronze, chestnut, gold, hide, ink, oxblood, saddle, straw, tide } from './dyes.ts';
import { compass } from './fastenings.ts';

/** The belt lifts the lower edge when the spine closes. Measure the rise of
 * a point near the buckle in the frame that carries the bag. Smoothly take up
 * the slack between 77 and 12 mm below the ribs. Angles in degrees. */
export function bagDeflection(joints: WorldJoints, free: number) {
  const waist = add(jointPosition(joints,'pelvis'),quatRotate(jointRotation(joints,'pelvis'),[-0.06,0.10,0.132]));
  const offset = sub(waist,jointPosition(joints,'spine2'));
  const rise = quatRotate(quatConjugate(jointRotation(joints,'spine2')),offset)[1];
  const limit = 5-30*ramp(-0.077,-0.012,rise);
  return Math.min(free,limit) - Math.max(0,4-Math.abs(free-limit))**2/16;
}

/** A short courier bag slung high on the right so that the knees can fold
 * under it. The two loops share an axis tangent to the ribs. */
export function satchel(pattern: Pattern) {
  const centre: Vec3 = [-0.116,1.228,0.125];
  const x = unit([0.81,0,0.586]), y: Vec3 = [0,1,0], z = cross(x,y);
  const w = pattern.rig.accessory('satchel','spine2',centre,x,(state,w)=>bagDeflection(w,state.bag??0));
  // Bend the gusset around the ribs. The front has a slight bulge.
  const at = (u: number,v: number,h: number) =>
    add(centre,scale(add(add(scale(x,u),scale(y,v+u*0.046)),scale(z,h+4.4*ramp(43,12,h)-0.0024*u*u)),0.001));
  pattern.part('satchel', () => {
    const body: [number,number,number,number,Ink][] = [
      [-105,9,5,24,ink],[-104,56,19,24,oxblood],[-102,69,24,23,oxblood],
      [-98,75,27,23,saddle],[-93,77,29,23,chestnut],[-83,78,31,23,chestnut],
      [-62,77,32,23,saddle],[-45,77,32,23,oxblood],[-25,78,30,22,oxblood],
      [-8,75,25,22,chestnut],[-2,72,18,22,ink],[0,61,6,22,ink],
    ];
    const n = 36;
    const start = pattern.grid(n,body.length-1,(u,v,_i,j) => {
      const [d,rx,rz,h,c] = body[j];
      const a = u*TAU, half = round(Math.sin(a),0.38), face = round(Math.cos(a),0.41);
      const pleat = (1-0.085*Math.exp(-((face/0.4)**2)))*rx;
      const p = at(pleat*half,d+4*half*half,h+rz*face);
      const light = 0.96 + 0.06*face-0.24*(1-Math.abs(face));
      return { p,c:scale(c,light),w,uv:[u,v] };
    },{loop:true});
    const bottom = pattern.vertex({p:at(0,-105,24),c:ink,w});
    const last = start+(n+1)*(body.length-1);
    const top = pattern.vertex({p:at(0,0,22),c:ink,w});
    for (let i=0; i<n; i++) pattern.indices.push(bottom,start+i+1,start+i, top,last+i,last+i+1);

    // Turn the leather over the top, then cut a shallow point in the flap.
    const flap: [number,number,number,Ink][] = [
      [-29,-5,74,oxblood],[-11,-6,77,chestnut],[0,-3,79,saddle],[6,5,81,hide],
      [8,20,81,hide],[7,36,81,saddle],[1,49,81,hide],[-11,56,81,saddle],
      [-28,59,80,saddle],[-42,60,78,saddle],[-48,60,76,chestnut],[-50,60,74,hide],
      [-54,60,72,hide],[-56,60,70,oxblood],[-57,56,69,ink],[-54,51,68,ink],
    ];
    const point = (s: number,j: number) => {
      const [v,h,b] = flap[j];
      const dip = ramp(6,13,j)*(17-16*s*s);
      const edge = Math.pow(Math.abs(s),7);
      return at(b*s,v-dip-4*edge,h-7*edge*ramp(4,8,j)+1.4*Math.cos(3*s));
    };
    pattern.grid(22,flap.length-1,(u,v,i,j) => {
      const c = i===0 || i===22 ? oxblood : i===1 || i===21 ? hide : flap[j][3];
      return { p:point(u*2-1,j),c,w,uv:[u,v] };
    },{flip:true});
    pattern.grid(22,flap.length-1,(u,v,i,j) => {
      const o = 0.003;
      const p = add(point(u*2-1,j),add(scale(z,o*(1-2*ramp(1,7,j))),scale(y,-o*Math.sin(Math.PI*v))));
      return { p,c:oxblood,w,uv:[u,v] };
    });
    for (const sign of [-1,1]) {
      // Rolled keepers sewn through the back wall.
      const centre = 52*sign;
      const curve = [[-32,-3],[-24,-10],[-5,-10],[2,-7],[6,0],[4,7],[-8,10]];
      pattern.grid(4,curve.length-1,(u,v,i,j) => {
        const [h,d] = curve[j];
        const p = at(centre+26*(u-0.5),h,d);
        return { p,c:i===0 || i===4 ? hide : chestnut,w,uv:[u,v] };
      },{flip:true});
      const line = Array.from({length:flap.length-1},(_,j) => ({ p:point(sign,j),r:0.003,c:chestnut,w }));
      pattern.cord(line,6,x);
      const v = sign*57;
      pattern.oval(at(v,-35,58),[0.0045,0.0045,0.003],gold,w,9,5,[x,y,z]);
    }
    const tab: [number,number,Ink][] = [
      [-93,50,ink],[-92,54,bronze],[-89,56,oxblood],[-76,58,oxblood],
      [-71,62,oxblood],[-61,63,ink],[-50,63,oxblood],[-34,63,tide],
    ];
    pattern.grid(4,tab.length-1,(u,v,i,j) => {
      const [d,h,colour] = tab[j];
      return { p:at(25*(u-0.5),d+5*(2*u-1)**2,h),c:i===0 || i===4 ? hide : colour,w,uv:[u,v] };
    });
    compass(pattern,at(0,-47,64),0.028,x,y,w);
    pattern.oval(at(0,-83,57),[0.004,0.004,0.003],straw,w,10,5,[x,y,z]);
  });
}
