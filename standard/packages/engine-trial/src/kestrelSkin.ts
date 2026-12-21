import {
  affineCompose, affineMultiply, affineTransformPoint, jointPosition, jointRotation,
  quatConjugate, quatMultiply, quatRotate, quatSlerp,
  type JointName, type Pose, type Quat, type RigInstance, type Vec3,
} from '@pof-std/engine-motion';
import { flatMaterial, type MeshCommand, type TextureCommand } from '@pof-std/engine-render3d';
import { outsole } from './liveSole.ts';
import { REGIONS, type Body } from './liveContract.ts';
import { forward, workspace } from './liveFK.ts';
import { bank, clamp, local, pitch, plus, yaw } from './liveLimb.ts';
import type { Character } from './liveRowan.ts';
import { surface } from './liveSkin.ts';
import type { Bone } from './kestrelImport.ts';
import { accessories } from './kestrelLag.ts';
import { kestrelRig } from './kestrelRig.ts';
import { bend, kneeRings, elbowRings } from './kestrelRings.ts';

const mul = quatMultiply, identity: Quat = [0,0,0,1];
const deg = Math.PI/180;
const folds = [
  ['Seat',0.08,0.002,0.025], ['Rise',0.35,0.007,0.255], ['Crease',0.69,0.043,0.337],
] as const;
const shift = (p: Vec3,q: Quat,y: number,z: number) => plus(p,quatRotate(q,[0,y,z]));

// Read pitch, outward swing and twist in the order used to build the
// hip folds. Only the corrective needs this decomposition. The main limb
// always receives the projected joint's full orientation.
function socket(q: Quat) {
  const [x,y,z,w] = q;
  const forward = -2*(y*z+w*x), down = 1-2*(x*x+z*z);
  const inward = 2*(z*w-x*y);
  return {
    swing:Math.atan2(forward,down), spread:Math.asin(clamp(inward,-1,1)),
    twist:Math.atan2(2*(x*z+w*y),1-2*(y*y+z*z)),
  };
}

function finger(name: string) {
  const match = /^(Index|Middle|Ring|Little|Thumb)\.([123])\.([LR])$/.exec(name);
  if (!match) return;
  const prefix = match[1]==='Little' ? 'pinky' : match[1].toLowerCase();
  return (prefix+match[2]+'.'+match[3].toLowerCase()) as JointName;
}

export function driveKestrel(rig: RigInstance, bones: Bone[], body: Body) {
  const tall = body==='B';
  const anterior = tall ? 1.1 : 1, vertical = tall ? 1.08 : 1;
  const ids = new Map(bones.map((b,i)=>[b.name,i]));
  const fingers = bones.map(b=>finger(b.name));
  const bind = new Float64Array(bones.flatMap(b=>b.inverse));
  const world = new Float64Array(bind.length);
  const set = new Uint8Array(bones.length);
  const fk = workspace();
  const collar = bones[ids.get('Neck')!].p;
  const skull = bones[ids.get('Head')!].p;
  const position = (j: JointName) => jointPosition(fk,j);
  const rotation = (j: JointName) => jointRotation(fk,j);

  function index(name: string) {
    const i = ids.get(name);
    if (i===undefined) throw new Error('Unbound Kestrel joint '+name);
    set[i] = 1;
    return i;
  }

  // Resolve the target palette and both sides of the motion rig once.
  const trunk = {
    Pelvis:index('Pelvis'), Lumbar:index('Lumbar'), Spine:index('Spine'), Ribs:index('Ribs'),
    Chest:index('Chest'), Neck:index('Neck'), Head:index('Head'), Girdle:index('Girdle'),
  };
  function chain(s: 'l' | 'r') {
    const side = s==='l' ? '.L' : '.R';
    const target = (name: string) => index(name+side);
    const bind = ({name,profile}: typeof kneeRings[number]) => ({ id:index(name+side), profile });
    return {
      thigh:`thigh.${s}`, shin:`shin.${s}`, foot:`foot.${s}`, upper:`upperarm.${s}`, armTwist:`upperarm.twist.${s}`,
      fore:`forearm.${s}`, foreTwist:`forearm.twist.${s}`, hand:`hand.${s}`,
      Thigh:target('Thigh'), Calf:target('Calf'), Boot:target('Boot'), Instep:target('Instep'),
      Upper:target('Upper'), Fore:target('Fore'), Hand:target('Hand'), Radius:target('Radius'),
      Wrist:target('Wrist'), Twist:target('Twist'), Scapula:target('Scapula'),
      folds:folds.map(([name,k,d,c]) => ({ id:target(name),k,d,c })),
      leg:kneeRings.map(bind), arm:elbowRings.map(bind),
    } as const;
  }
  const sides = [chain('l'),chain('r')];

  function place(i: number, p: Vec3, q: Quat, scale = 1) {
    const o = 12*i;
    affineCompose(world,o,q,p);
    // Compression along the front axis of the profile.
    for (let k=o+6;k<o+9;k++) world[k] *= scale;
    return o;
  }

  return function skin(pose: Pose) {
    forward({ root:{ position:[0,0,0], rotation:identity }, local:pose.local },rig,fk);
    const origin = shift(position('pelvis'),rotation('pelvis'),-0.001,0);
    const pelvis = rotation('pelvis'), chest = rotation('chest');
    place(trunk.Pelvis,origin,pelvis);
    place(trunk.Lumbar,origin,pelvis);
    place(trunk.Spine,position('spine1'),rotation('spine1'));
    place(trunk.Ribs,position('spine2'),rotation('spine2'));
    place(trunk.Chest,position('chest'),chest);
    // Carry the bend along the cervical chain. Part of the turn
    // starts below the collar and part reaches the skull base. Keep
    // both segment lengths while tucking over the shoulder.
    const neck = rotation('neck'), head = rotation('head');
    const base = quatSlerp(chest,neck,0.65);
    const top = quatSlerp(neck,head,0.55);
    const hinge = plus(position('chest'),quatRotate(base,collar));
    const joint = plus(hinge,quatRotate(top,skull));
    place(trunk.Neck,hinge,neck);
    place(trunk.Head,joint,head);
    let pressure = 0;
    for (const side of sides) {
      const hip = position(side.thigh), thigh = rotation(side.thigh);
      const knee = position(side.shin), calf = rotation(side.shin);
      const foot = position(side.foot);
      const thighFrame = place(side.Thigh,hip,thigh);
      place(side.Calf,knee,calf);
      place(side.Boot,foot,rotation(side.foot));
      place(side.Instep,foot,mul(calf,quatSlerp(identity,local(pose,side.foot),0.5)));

      const { swing,spread,twist } = socket(local(pose,side.thigh));
      pressure += clamp((swing/deg-50)/72,0,1)**8;
      const flex = clamp((swing/deg-12)/110,0,1.3)**2;
      for (const { id,k,d,c } of side.folds) {
        const q = mul(pitch(-swing*k),mul(bank(spread*k),yaw(twist*k)));
        const point = shift(hip,pelvis,-0.012*vertical*flex,d*anterior*flex);
        place(id,point,mul(pelvis,q),1-c*flex);
      }

      // Split twist joints in Poof share their axes with the long
      // bones. The upper arm sleeve follows the complete humeral turn.
      const upper = rotation(side.armTwist), fore = rotation(side.fore);
      const elbow = position(side.fore), wrist = position(side.hand);
      const radius = rotation(side.foreTwist), hand = rotation(side.hand);
      const armFrame = place(side.Upper,position(side.upper),upper);
      place(side.Fore,elbow,fore);
      place(side.Hand,wrist,hand);
      place(side.Radius,wrist,radius);
      place(side.Wrist,wrist,quatSlerp(radius,hand,0.5));
      const split = shift(elbow,fore,-0.157*anterior,0);
      place(side.Twist,split,quatSlerp(fore,radius,0.49));
      const hub = plus(position('chest'),quatRotate(chest,bones[side.Scapula].p));
      // A hand passing overhead can carry flexion past 180 degrees.
      // Resolve the branch behind the back, outside shoulder extension,
      // before applying the fractional turn to the sleeve.
      const armSwing = socket(mul(quatConjugate(chest),upper)).swing;
      const reach = armSwing < -120*deg ? armSwing+2*Math.PI : armSwing;
      place(side.Scapula,hub,mul(chest,pitch(-0.896*reach)));

      for (const arm of [false,true]) {
        const hinge = local(pose,arm ? side.fore : side.shin);
        const turn = bend(2*Math.atan2(Math.abs(hinge[0]),Math.abs(hinge[3])));
        const chain = arm ? side.arm : side.leg;
        const axis = arm ? armFrame : thighFrame;
        for (let i=0;i<chain.length;i++) {
          const { id,profile } = chain[i];
          const ring = profile(turn,tall);
          let p = arm ? elbow : knee;
          let scale = ring.scale;
          if (!arm && i<2) {
            const amount = i===0 ? 0.078 : 0.031;
            p = shift(p,pelvis,-0.022*vertical*flex,anterior*amount*flex);
            scale *= 1-3*amount*flex;
          }
          // The hinge rotates only in the parent's YZ plane. Copy its
          // lateral axis and form the other columns from the profile.
          const o = 12*id;
          for (let k=0;k<3;k++) {
            const y = world[axis+3+k], z = world[axis+6+k];
            world[o+k] = world[axis+k];
            world[o+3+k] = ring.c*y+ring.s*z;
            world[o+6+k] = scale*(ring.c*z-ring.s*y);
            world[o+9+k] = p[k]+ring.y*y+ring.z*z;
          }
        }
      }
    }
    const push = pressure**(1.25/8);
    place(trunk.Girdle,shift(origin,pelvis,(0.124+0.009*push)*vertical,-0.033*push*anterior),pelvis);

    // Children of the head and the asymmetrical pouch keep their
    // authored attachment offsets, even when the roll is mirrored.
    const out = new Float32Array(world.length);
    for (let i=0;i<bones.length;i++) {
      const o = 12*i;
      if (!set[i]) {
        const { p,q,parent } = bones[i];
        const digit = fingers[i];
        const turn = digit ? mul(local(pose,digit),q) : q;
        affineCompose(world,o,turn,p);
        affineMultiply(world,o,world,12*parent,world,o);
      }
      affineMultiply(out,o,world,o,bind,o);
    }
    return out;
  };
}

export function kestrel(body: Body, bones: Bone[], mesh: MeshCommand, region: Uint8Array, textures: TextureCommand[]): Character {
  const material = flatMaterial(10,[255,255,255,255]);
  material.textures = [11,12,13,0,0];
  material.normalSpace = 'tangent';
  material.wrap = 'clamp';
  material.family = 'fabric';
  const data = surface({ mesh,region,materials:[material],textures });
  const boot = bones.find(b=>b.name==='Boot.R')!;
  const heel = REGIONS.indexOf('heelR'), toe = REGIONS.indexOf('toeR');
  const sole: Vec3[] = [];
  for (let i=0;i<region.length;i++) if (region[i]===heel || region[i]===toe) {
    const p = data.bind.subarray(3*i,3*i+3);
    sole.push(affineTransformPoint(boot.inverse,0,[p[0],p[1],p[2]]));
  }
  const rig = { ...kestrelRig(body,bones),outsole:outsole(sole),solePoints:sole };
  return { rig,surface:data,skin:driveKestrel(rig,bones,body),accessories:()=>accessories(bones,body==='B') };
}
