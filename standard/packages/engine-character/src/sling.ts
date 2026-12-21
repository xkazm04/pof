import type { Vec3 } from '@pof-std/engine-motion';
import { chestnut, gold, hide, ink, oxblood, shine } from './dyes.ts';
import { blend, type Ink, type Pattern } from './dressMesh.ts';
import { add, cross, ramp, scale, sub, unit } from './dressRig.ts';
import { spineSkin } from './tunic.ts';

// Centre line and face direction from the inside keeper over the left
// shoulder, diagonally down the back and around to the outside keeper.
const path: [number,number,number,number,number,number][] = [
  [-92,1208,145,-0.32,0,1],[-69,1232,154,-0.26,0,1],[-47,1253,162,-0.14,0,1],
  [-19,1273,163,-0.09,0,1],[9,1291,162,0,0,1],[36,1310,157,0.12,0.12,1],
  [63,1330,151,0.3,0.25,1],[87,1351,138,0.45,0.42,1],[108,1374,120,0.6,0.54,1],
  [123,1396,100,0.6,0.64,1],[137,1422,78,0.55,0.71,1],[144,1441,59,0.5,0.95,0.76],
  [147,1458,34,0.34,1,0.4],[148,1466,10,0.26,1,0.1],[148,1468,-16,0.30,1,-0.16],
  [145,1467,-42,0.36,1,-0.45],[137,1460,-69,0.48,1,-0.95],[124,1445,-90,0.56,0.69,-1],
  [104,1429,-107,0.49,0.5,-1],[79,1409,-122,0.38,0.36,-1],[48,1390,-134,0.24,0.33,-1],
  [13,1370,-141,0.10,0.2,-1],[-20,1350,-142,-0.06,0.05,-1],[-54,1329,-137,-0.25,0,-1],
  [-89,1309,-125,-0.43,0,-1],[-116,1291,-112,-0.6,-0.1,-1],[-140,1273,-93,-0.9,-0.1,-1],
  [-159,1254,-69,-1,-0.1,-0.7],[-172,1240,-41,-1,-0.1,-0.4],[-177,1232,-12,-1,-0.1,-0.1],
  [-176,1226,21,-1,-0.1,0.2],[-169,1221,53,-1,-0.1,0.5],[-156,1215,86,-1,0,0.78],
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
      0.78*ramp(1.266,1.424,pt[1])*ramp(0.06,0.19,Math.abs(pt[0])));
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
