import type { Vec3 } from '@pof-std/engine-motion';
import { chestnut, gold, hide, ink, oxblood, shine } from './dyes.ts';
import { blend, type Ink, type Pattern } from './dressMesh.ts';
import { add, cross, ramp, scale, sub, unit } from './dressRig.ts';
import { spineSkin } from './tunic.ts';

// Centre line and face direction from the inside keeper over the left
// shoulder, diagonally down the back and around to the outside keeper.
const path: [number,number,number,number,number,number][] = [
  [-92,1208,145,-0.32,0,1],[-69,1232,154,-0.26,0,1],[-47,1253,159,-0.14,0,1],
  [-19,1273,161,-0.09,0,1],[9,1291,161,0,0,1],[36,1310,156,0.12,0.12,1],
  [63,1330,145,0.3,0.25,1],[87,1351,128,0.45,0.35,1],[106,1374,107,0.6,0.5,1],
  [118,1396,88,0.36,0.42,1],[125,1418,76,0.18,0.58,1],[129,1441,63,0.05,0.90,0.86],
  [131,1460,41,0.01,1,0.50],[132,1469,15,0,1,0.20],[132,1470,-12,0.03,1,-0.13],
  [131,1463,-37,0.17,1,-0.45],[126,1451,-59,0.24,1,-0.79],[115,1436,-79,0.47,0.76,-1],
  [99,1421,-103,0.49,0.5,-1],[79,1407,-121,0.38,0.36,-1],[48,1390,-134,0.24,0.33,-1],
  [13,1370,-141,0.10,0.2,-1],[-20,1350,-142,-0.06,0.05,-1],[-54,1329,-137,-0.25,0,-1],
  [-88,1309,-122,-0.43,0,-1],[-112,1291,-106,-0.6,-0.1,-1],[-133,1273,-84,-0.9,-0.1,-1],
  [-151,1254,-61,-1,-0.1,-0.7],[-163,1240,-37,-1,-0.1,-0.4],[-169,1232,-10,-1,-0.1,-0.1],
  [-170,1226,21,-1,-0.1,0.2],[-167,1221,53,-1,-0.1,0.5],[-156,1215,86,-1,0,0.78],
  [-145,1205,107,-1,0,1],
];

const section: [number,number,Ink][] = [
  [-20,-5,ink],[-21,-3,oxblood],[-21,1,chestnut],[-20,2,hide],
  [-17,3,oxblood],[-16,3,chestnut],[-14,3,oxblood],[-8,4,oxblood],
  [9,4,ink],[14,3,oxblood],[16,3,chestnut],[17,3,oxblood],
  [20,2,hide],[21,1,chestnut],[21,-4,oxblood],[20,-5,ink],[0,-4,ink],
];

export function sling(pattern: Pattern) {
  const centre = (i: number) => scale(path[i].slice(0,3) as Vec3,0.001);
  const frames = path.map((_,i) => {
    const p = centre(i), direction = path[i].slice(3) as Vec3;
    const y = unit(sub(centre(Math.min(path.length-1,i+1)),centre(Math.max(0,i-1))));
    const x = unit(cross(y,direction)), z = cross(x,y);
    const at = (u: number,v: number,h: number) =>
      add(p,scale(add(add(scale(x,u),scale(y,v)),scale(z,h)),0.001));
    const skin = (pt: Vec3) => blend(spineSkin(pt[1]),pt[0]>0 ? 'clavicle.l' : 'clavicle.r',
      Math.max(0.78*ramp(1.266,1.424,pt[1])*ramp(0.06,0.19,Math.abs(pt[0])),
        ramp(0.031,0.116,pt[0])*ramp(1.292,1.415,pt[1])));
    return { at,skin,x,y,z };
  });
  pattern.part('sling', () => {
    pattern.grid(section.length,path.length-1,(u,v,i,j) => {
      const [x,h,c] = section[i%section.length], f = frames[j];
      const p = f.at(x,0,h);
      return { p,c,w:j<=1 || j>=path.length-3 ? 'spine2' : f.skin(p),uv:[u,v] };
    },{loop:true});
    const {at,skin,x,y,z} = frames[6];
    for (const sign of [-1,1]) {
      const p = at(0,15*sign,6);
      pattern.oval(p,[0.024,0.004,0.004],sign<0 ? gold : shine,skin(p),12,5,[x,y,z]);
      const q = at(22*sign,0,4);
      pattern.oval(q,[0.0038,0.019,0.004],gold,skin(q),12,5,[x,y,z]);
    }
    const p = at(0,-2,5);
    pattern.oval(p,[0.006,0.006,0.004],gold,skin(p),12,5,[x,y,z]);
  });
}
