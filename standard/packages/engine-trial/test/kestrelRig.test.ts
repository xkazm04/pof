import { expect, it } from 'vitest';
import {
  JOINT_INDEX, affineMultiply, jointPosition, worldJoints,
  type Vec3,
} from '@pof-std/engine-motion';
import { kneeRings, elbowRings } from '../src/kestrelRings.ts';
import { kestrelRig } from '../src/kestrelRig.ts';
import { driveKestrel } from '../src/kestrelSkin.ts';
import { poseAt, score } from '../src/rollScore.ts';
import type { Bone } from '../src/kestrelImport.ts';

it('turns the apex through half the hinge angle and keeps the cross section continuous', () => {
  for (const tall of [false,true]) for (const arm of [false,true]) {
    const rings = arm ? elbowRings : kneeRings;
    for (const { profile,name } of rings) {
      expect(profile((arm?13:4)*Math.PI/180,tall).scale).toBeCloseTo(1,9);
      let last = profile(0,tall), distance = 0, min = 1;
      for (let i=1;i<=156;i++) {
        const a = i*Math.PI/180;
        const p = profile(a,tall);
        if (name==='Knee.08' || name==='Elbow.06') expect(p.rotation).toBeCloseTo(a*(arm?-0.5:0.5),9);
        min = Math.min(min,p.scale);
        distance = Math.max(distance,Math.hypot(p.y-last.y,p.z-last.z));
        last = p;
      }
      expect(distance).toBeLessThan(0.007);
      expect(min).toBeGreaterThan(0.2);
    }
  }
});

// Identity inverse binds make the palette return world frames directly.
function skeleton() {
  const values: Record<string,Vec3> = {
    Pelvis:[0,0.934,0], Spine:[0,0.16,0], Ribs:[0,0.166,0], Chest:[0,0.174,0],
    Neck:[0,0.056,0.004], Head:[0,0.114,0.025], 'Upper.L':[0.178,0,0],
    'Fore.L':[0,-0.307,0], 'Hand.L':[0,-0.264,0], 'Thigh.L':[0.089,0,0],
    'Calf.L':[0,-0.428,0], 'Boot.L':[0,-0.423,0],
  };
  const names = ['Pelvis','Lumbar','Spine','Ribs','Chest','Neck','Head','Girdle'];
  for (const end of ['.L','.R']) {
    for (const name of ['Upper','Fore','Hand','Thigh','Calf','Boot','Instep','Radius','Wrist','Twist',
      'Scapula','Seat','Rise','Crease',...[...kneeRings,...elbowRings].map(r=>r.name)]) names.push(name+end);
  }
  return names.map((name,i): Bone=>({
    name,parent:i?0:-1,p:values[name] ?? [0,0,0],q:[0,0,0,1],inverse:[1,0,0,0,1,0,0,0,1,0,0,0],
  }));
}

it('uses the projected ankle and wrist positions in the skin and preserves the bind inverses', () => {
  const bones = skeleton(), r = kestrelRig('A',bones);
  const matrix = new Float64Array(12);
  for (const i of Object.values(JOINT_INDEX)) {
    affineMultiply(matrix,0,r.restWorld,i*12,r.inverseBind,i*12);
    for (let j=0;j<12;j++) expect(matrix[j]).toBeCloseTo(j%4===0 ? 1 : 0,9);
  }
  const skin = driveKestrel(r,bones,'A');
  for (const t of [0,27,42,52,68,82]) {
    const pose = poseAt(t,score(t));
    pose.root.position = [0,0,0];
    const fk = worldJoints(pose,r), output = skin(pose);
    expect(output.every(Number.isFinite)).toBe(true);
    for (const [name,joint] of [['Hand.L','hand.l'],['Boot.R','foot.r'],['Fore.R','forearm.r'],['Calf.L','shin.l']] as const) {
      const o = 12*bones.findIndex(b=>b.name===name);
      const p = jointPosition(fk,joint);
      for (let k=0;k<3;k++) expect(output[o+9+k]).toBeCloseTo(p[k],6);
    }
  }
});

it('shares a shoulder tuck between the two neck segments without stretching either one', () => {
  const bones = skeleton(), r = kestrelRig('A',bones);
  const skin = driveKestrel(r,bones,'A');
  const pose = poseAt(46,score(46));
  const output = skin(pose);
  const centre = (name: string) => {
    const o = 12*bones.findIndex(b=>b.name===name);
    return [...output.subarray(o+9,o+12)];
  };
  const distance = (a: string,b: string) => {
    const p = centre(b);
    return Math.hypot(...centre(a).map((v,i)=>v-p[i]));
  };
  expect(distance('Neck','Chest')).toBeCloseTo(Math.hypot(0.004,0.056),6);
  expect(distance('Head','Neck')).toBeCloseTo(Math.hypot(0.025,0.114),6);
  pose.root.position = [0,0,0];
  const straight = jointPosition(worldJoints(pose,r),'head');
  expect(Math.hypot(...centre('Head').map((v,i)=>v-straight[i]))).toBeGreaterThan(0.02);
});
