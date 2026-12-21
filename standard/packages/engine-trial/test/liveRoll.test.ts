import { it, expect } from 'vitest';
import { jointPosition, jointRotation, quatConjugate, quatRotate, worldJoints, type Vec3 } from '@pof-std/engine-motion';
import { playback, rig, score } from '../src/rollScore.ts';
import { Ground } from '../src/liveGround.ts';
import { advanceStride, jogging, startStride } from '../src/liveStride.ts';
import { clock, launch, mirror, path } from '../src/liveRoll.ts';
import { rollFilter } from '../src/liveFilter.ts';

const ground = new Ground([]);
const action = playback(Array.from({ length: 101 }, (_, i) => score(i)));

it('uses entry momentum in a reversal, completing the intended distance in all directions', () => {
  for (const speed of [2.5, 3.5, 4.5]) for (let dir = -4; dir < 4; dir++) {
    const t = { x: 0.3, z: 120, yaw: Math.PI, speed };
    const aim = t.yaw + dir * Math.PI / 4;
    const at = path(t,aim);
    expect(at(1).z).toBeLessThan(t.z);
    const target = 3.25 * (0.6 + 0.4*speed/3.5);
    expect(at(50).x).toBeCloseTo(t.x + Math.sin(aim)*target, 7);
    expect(at(50).z).toBeCloseTo(t.z + Math.cos(aim)*target, 7);
    expect(at(55).yaw).toBeCloseTo(aim, 7);
  }
});

it('exchanges the leading limbs with an anatomical reflection', () => {
  const pose = action.pose(46);
  pose.root.position = [0,0,0];
  const a = jointPosition(worldJoints(pose,rig),'hand.r');
  mirror(pose);
  const b = jointPosition(worldJoints(pose,rig),'hand.l');
  expect(a[0]).toBeCloseTo(-b[0],5);
  expect(a[1]).toBeCloseTo(b[1],5);
  expect(a[2]).toBeCloseTo(b[2],5);
});

it('pivots about the chosen support at takeoff after the turn and pose filtering', () => {
  const t = { x:0, z:0, speed:3.3, yaw:0 };
  const leads = new Set<string>();
  for (const aim of [0,1.7,Math.PI]) for (const phase of [0.07,0.43,1.13,1.55]) {
    const roll = launch(rig,ground,t,startStride(rig,ground,t,phase),aim);
    leads.add(roll.lead);
    const predict = rollFilter(action,rig,ground,roll);
    const samples: Vec3[] = [];
    for (roll.age = 1; roll.age <= 18; roll.age++) {
      const pose = predict();
      const age = clock(roll);
      if (age >= 10 && age <= 12) {
        samples.push(jointPosition(worldJoints(pose,rig),`toe.${roll.lead}`));
      }
    }
    expect(samples.length).toBeGreaterThan(1);
    for (const p of samples) {
      expect(Math.hypot(p[0]-samples[0][0],p[2]-samples[0][2])).toBeLessThan(0.005);
      expect(p[1]).toBeLessThan(0.04);
    }
  }
  expect(leads.size).toBe(2);
});

it('keeps feet, knees, hands and head continuous across arbitrary entry phases', () => {
  let peak = 0;
  const joints = ['toe.r','toe.l','shin.r','shin.l','hand.r','hand.l','head'] as const;
  for (const aim of [-Math.PI, Math.PI, 1.7, -1.7, 0]) {
    for (const phase of [0.07,0.43,0.69,0.84,1.37,1.55,1.93]) {
      const t = { x:0, z:0, yaw:0, speed:4.2 };
      const stride = startStride(rig,ground,t,phase);
      const previous = jogging(rig,ground,t,stride);
      t.z += t.speed/60;
      advanceStride(rig,ground,t,stride);
      const last = jogging(rig,ground,t,stride);
      const roll = launch(rig,ground,t,stride,aim);
      const predict = rollFilter(action,rig,ground,roll,previous,last);
      let a = worldJoints(previous,rig), b = worldJoints(last,rig);
      for (roll.age=1; roll.age<=14; roll.age++) {
        const c = worldJoints(predict(),rig);
        for (const joint of joints) {
          const [p,q,r] = [a,b,c].map(frame => jointPosition(frame,joint));
          peak = Math.max(peak,Math.hypot(...q.map((v,k) => p[k]-2*v+r[k])));
        }
        a = b;
        b = c;
      }
    }
  }
  expect(peak).toBeLessThan(0.075);
});

it('places both wrists over the same contacts while the shoulders pass above them', () => {
  for (const phase of [0.2,1.2]) for (const angle of [0,Math.PI/2,-Math.PI/2,Math.PI]) {
    const t = { x:0,z:0,speed:4,yaw:0 };
    const roll = launch(rig,ground,t,startStride(rig,ground,t,phase),angle);
    const predict = rollFilter(action,rig,ground,roll);
    const wrists: { l:Vec3[]; r:Vec3[] } = { l:[],r:[] };
    for (roll.age=1; roll.age<=25+roll.gather; roll.age++) {
      const pose = predict();
      const age = clock(roll);
      if (age<19) continue;
      const frame = worldJoints(pose,rig);
      for (const s of ['l','r'] as const) {
        if (s===roll.lead && age>21) continue;
        wrists[s].push(jointPosition(frame,`hand.${s}`));
      }
    }
    for (const positions of [wrists.l,wrists.r]) {
      expect(positions.length).toBeGreaterThanOrEqual(3);
      const [x,,z] = positions[0];
      for (const [u,,v] of positions) expect(Math.hypot(u-x,v-z)).toBeLessThan(0.002);
    }
  }
});

it('lines up both palms with the terrain on an oblique incline', () => {
  const slope = new Ground([{ type:'ramp',axis:'x',min:[-4,-6],max:[4,6],h0:0,h1:2.4 }]);
  const t = { x:0,z:0,speed:3.75,yaw:0.6 };
  const n = slope.normal(0,0,0.12);
  for (const phase of [0.23,1.23]) {
    const roll = launch(rig,slope,t,startStride(rig,slope,t,phase),t.yaw);
    const predict = rollFilter(action,rig,slope,roll);
    for (roll.age=1; roll.age<=20; roll.age++) {
      const pose = predict();
      if (roll.age!==20) continue;
      const frame = worldJoints(pose,rig);
      for (const side of ['l','r'] as const) {
        const q = jointRotation(frame,`hand.${side}`);
        const up = quatRotate(q,[side==='l' ? 1 : -1,0.075,0.1]);
        const dot = up[0]*n[0]+up[1]*n[1]+up[2]*n[2];
        expect(dot/Math.hypot(...up)).toBeCloseTo(1,5);
      }
    }
  }
});

it('lets the uphill knee extend gradually as a downhill run reverses', () => {
  const slope = new Ground([{ type:'ramp',axis:'x',min:[0,-6],max:[3,6],h0:0,h1:1.092 }]);
  const t = { x:1.5,z:0,speed:3.85,yaw:-Math.PI/2 };
  for (const phase of [0.67,0.77,1.67,1.77]) {
    const roll = launch(rig,slope,t,startStride(rig,slope,t,phase),Math.PI/2);
    const predict = rollFilter(action,rig,slope,roll);
    const knee: Vec3[] = [];
    for (roll.age=1; roll.age<=20; roll.age++) {
      const joints = worldJoints(predict(),rig);
      knee.push(jointPosition(joints,`shin.${roll.lead}`));
    }
    for (let i=2;i<knee.length;i++) {
      const d = knee[i].map((v,k)=>v-2*knee[i-1][k]+knee[i-2][k]);
      expect(Math.hypot(...d)).toBeLessThan(0.068);
    }
  }
});

it('settles over a higher tread on a cut as the jog preview advances beyond it', () => {
  const box = new Ground([{ type:'box',min:[0,-6],max:[4,6],height:0.15 }]);
  const t = { x:0.12,z:0,speed:3.55,yaw:Math.PI/2 };
  for (const phase of [0.72,1.72]) {
    const stride = startStride(rig,box,t,phase);
    const roll = launch(rig,box,t,stride,t.yaw+Math.PI*0.75);
    const predict = rollFilter(action,rig,box,roll);
    const [x,,z] = roll.takeoff.position;
    for (roll.age=1;roll.age<=13;roll.age++) {
      const pose = predict();
      if (roll.age<11) continue;
      const [u,,v] = jointPosition(worldJoints(pose,rig),`foot.${roll.lead}`);
      expect(Math.hypot(u-x,v-z)).toBeLessThan(0.01);
      expect(roll.swingRise).toBeCloseTo(0.15,5);
    }
  }
});

it('finishes the incoming uphill footfall only once the ankle commits to the high side', () => {
  const box = new Ground([{ type:'box',min:[0,-6],max:[4,6],height:0.15 }]);
  for (const sign of [-1,1]) for (const phase of [0.1,0.4,0.6]) {
    const t = { x:2+sign*2.1,z:0,speed:2.84,yaw:-sign*1.12 };
    const stride = startStride(rig,box,t,phase+(sign>0 ? 1 : 0));
    const roll = launch(rig,box,t,stride,t.yaw-sign*3*Math.PI/4);
    const [x,y] = roll.takeoff.position;
    const inset = 2-sign*(x-2);
    if (phase<0.2) {
      expect(y).toBeLessThan(0.01);
      expect(inset).toBeLessThan(-0.1);
    } else {
      expect(y).toBeCloseTo(0.152,3);
      expect(inset).toBeGreaterThan(0.06);
    }
  }
});

it('draws the pushing toe above the step before the hands take the load', () => {
  const box = new Ground([{ type:'box',min:[0,-6],max:[4,6],height:0.15 }]);
  const t = { x:-0.3,z:0,speed:2.86,yaw:Math.PI/2 };
  for (const phase of [0.04,1.04]) {
    const roll = launch(rig,box,t,startStride(rig,box,t,phase),t.yaw);
    expect(roll.takeoff.position[1]).toBeLessThan(0.01);
    const predict = rollFilter(action,rig,box,roll);
    for (roll.age=1;roll.age<=16;roll.age++) {
      const pose = predict();
      if (roll.age<16) continue;
      const [x,y] = jointPosition(worldJoints(pose,rig),`toe.${roll.lead}`);
      expect(x).toBeLessThan(0);
      expect(y).toBeGreaterThan(0.2);
    }
  }
});

it('clears the uphill tread as the braking toe turns across a steep grade', () => {
  const slope = new Ground([{ type:'ramp',axis:'x',min:[0,-5],max:[3,5],h0:0,h1:1.092 }]);
  const t = { x:1.6,z:0,speed:3.64,yaw:Math.PI/2 };
  for (const phase of [0.64,0.7,1.64,1.7]) {
    const roll = launch(rig,slope,t,startStride(rig,slope,t,phase),0);
    const predict = rollFilter(action,rig,slope,roll);
    const toe: Vec3[] = [];
    for (roll.age=1;roll.age<=13;roll.age++) {
      const pose = predict();
      if (roll.age>=9) toe.push(jointPosition(worldJoints(pose,rig),`toe.${roll.lead}`));
    }
    const [x,y,z] = toe[0];
    expect(y-slope.height(x,z)).toBeGreaterThan(0.05);
    for (const [u,,v] of toe) expect(Math.hypot(u-x,v-z)).toBeLessThan(0.02);
  }
  // With the grade reversed, let the old toe finish pushing off.
  const down = { ...t,yaw:-Math.PI/2 };
  const make = (phase: number) => launch(rig,slope,down,startStride(rig,slope,down,phase),0);
  expect(make(0.64).brake).toBe(false);
  expect(make(0.7).brake).toBe(true);
});

it('lifts the standing boot clear before the toe swings across a riser', () => {
  const box = new Ground([{ type:'box',min:[0,-6],max:[4,6],height:0.15 }]);
  for (const yaw of [0,-0.15]) {
    const t = { x:-0.17,z:0,speed:0,yaw };
    const roll = launch(rig,box,t,startStride(rig,box,t),1.63);
    const predict = rollFilter(action,rig,box,roll);
    const toe = `toe.${roll.lead}` as const;
    const start = jointPosition(worldJoints(roll.initial,rig),toe);
    expect(roll.swingRise).toBeCloseTo(0.15,5);
    for (roll.age=1;roll.age<=7;roll.age++) {
      const [x,y,z] = jointPosition(worldJoints(predict(),rig),toe);
      if (roll.age<=2) expect(Math.hypot(x-start[0],z-start[2])).toBeLessThan(0.004);
      if (roll.age>=3) expect(y).toBeGreaterThan(0.17);
      if (roll.age===7) expect(x).toBeGreaterThan(0.03);
    }
  }
});

it('lets the landing foot take weight before a reversal at heel strike', () => {
  const t = { x:0,z:0,speed:2.9,yaw:0.33 };
  for (const phase of [0.996,1.996]) {
    const roll = launch(rig,ground,t,startStride(rig,ground,t,phase),t.yaw+Math.PI);
    const predict = rollFilter(action,rig,ground,roll);
    const toe = roll.lead==='l' ? 'toe.r' : 'toe.l';
    const contact: Vec3[] = [];
    for (roll.age=1;roll.age<=5;roll.age++) {
      const p = jointPosition(worldJoints(predict(),rig),toe);
      if (roll.age>=2) contact.push(p);
    }
    const [x,,z] = contact[0];
    for (const [u,y,v] of contact) {
      expect(y).toBeLessThan(0.04);
      expect(Math.hypot(u-x,v-z)).toBeLessThan(0.016);
    }
  }
});

it('releases the first wrist while the other supports the turn over a ridge', () => {
  const course = new Ground([
    { type:'ramp',axis:'z',min:[-10,-3],max:[10,0],h0:0,h1:0.804 },
    { type:'ramp',axis:'z',min:[-10,0],max:[10,3],h0:0.804,h1:0 },
  ]);
  for (const phase of [0,1]) {
    const t = { x:0,z:-1.3,speed:0,yaw:phase ? -2.1 : 2.1 };
    const roll = launch(rig,course,t,startStride(rig,course,t,phase),phase ? 0.18 : -0.18);
    const predict = rollFilter(action,rig,course,roll);
    const path: Vec3[][] = [];
    for (roll.age=1;roll.age<=roll.gather+24;roll.age++) {
      const joints = worldJoints(predict(),rig);
      if (clock(roll)>=19) path.push([jointPosition(joints,'hand.l'),jointPosition(joints,'hand.r')]);
    }
    const distance = (i: number) => {
      const [x,,z] = path[0][i], [u,,v] = path.at(-1)![i];
      return Math.hypot(u-x,v-z);
    };
    expect(distance(phase)).toBeGreaterThan(0.06);
    expect(distance(1-phase)).toBeLessThan(0.002);
  }
});

it('keeps the downhill pivot on the original tread as the preview plans another footfall', () => {
  const slope = new Ground([{ type:'ramp',axis:'x',min:[0,-6],max:[6,6],h0:0,h1:1.608 }]);
  const t = { x:1.75,z:0,speed:4.21,yaw:-Math.PI/2 };
  for (const phase of [0.5,0.61,1.5,1.61]) {
    const roll = launch(rig,slope,t,startStride(rig,slope,t,phase),Math.PI/2);
    const predict = rollFilter(action,rig,slope,roll);
    const joint = roll.lead==='l' ? 'toe.r' : 'toe.l';
    const start = jointPosition(worldJoints(roll.initial,rig),joint);
    let p = start, q = start;
    for (roll.age=1;roll.age<=13;roll.age++) {
      const toe = jointPosition(worldJoints(predict(),rig),joint);
      if (roll.age<=4) expect(Math.hypot(toe[0]-start[0],toe[2]-start[2])).toBeLessThan(0.018);
      expect(Math.hypot(...toe.map((x,k)=>x-2*q[k]+p[k]))).toBeLessThan(0.03);
      p = q;
      q = toe;
    }
  }
});

it('draws the wrists and ankles through the catch without a sudden swing on a steep descent', () => {
  const slope = new Ground([{ type:'ramp',axis:'x',min:[-6,-6],max:[6,6],h0:0,h1:4.368 }]);
  const t = { x:1,z:0,speed:4.3,yaw:Math.PI/2 };
  for (const phase of [0.42,1.42]) {
    const roll = launch(rig,slope,t,startStride(rig,slope,t,phase),-Math.PI/2);
    const predict = rollFilter(action,rig,slope,roll);
    const frames = [];
    for (roll.age=1;roll.age<=52+roll.gather;roll.age++) {
      const pose = predict();
      if (clock(roll)>=35) frames.push(worldJoints(pose,rig));
    }
    for (const joint of ['hand.l','hand.r','foot.l','foot.r','shin.l','shin.r'] as const) {
      const path = frames.map(f=>jointPosition(f,joint));
      const limit = joint.startsWith('hand') ? 0.021 : 0.044;
      for (let i=2;i<path.length;i++) {
        const d = path[i].map((p,k)=>p-2*path[i-1][k]+path[i-2][k]);
        expect(Math.hypot(...d)).toBeLessThan(limit);
      }
    }
  }
});

it('carries the open hand around a reversal before planting the palm', () => {
  const t = { x:0,z:0,speed:4.2,yaw:0 };
  for (const phase of [0.2,0.65,1.2,1.65]) for (const aim of [Math.PI,-Math.PI,0.75*Math.PI]) {
    const roll = launch(rig,ground,t,startStride(rig,ground,t,phase),aim);
    const predict = rollFilter(action,rig,ground,roll);
    const frames = [];
    for (roll.age=1;roll.age<=19+roll.gather;roll.age++) frames.push(worldJoints(predict(),rig));
    for (const joint of ['hand.l','hand.r'] as const) {
      const points = frames.map(frame=>{
        const offset = quatRotate(jointRotation(frame,joint),[0,-0.8*rig.measurements.handLength,0]);
        return jointPosition(frame,joint).map((v,k)=>v+offset[k]);
      });
      for (let i=2;i<points.length;i++) {
        const d = points[i].map((v,k)=>v-2*points[i-1][k]+points[i-2][k]);
        expect(Math.hypot(...d)).toBeLessThan(0.06);
      }
    }
  }
});

it('swings the trailing hand beside the hip on either turn with extra room on the pouch side', () => {
  let near = 0;
  const t = { x:0,z:0,speed:4.15,yaw:0 };
  for (const phase of [0.8,0.93,1.8,1.93]) for (const aim of [Math.PI,-Math.PI,0.75*Math.PI,-0.75*Math.PI]) {
    const stride = startStride(rig,ground,t,phase);
    const roll = launch(rig,ground,t,stride,aim);
    const predict = rollFilter(action,rig,ground,roll);
    const joint = phase<1 ? 'hand.l' : 'hand.r';
    for (roll.age=0;roll.age<=6;roll.age++) {
      const pose = roll.age===0 ? roll.initial : predict();
      const f = worldJoints(pose,rig);
      const hip = jointPosition(f,'pelvis');
      const inv = quatConjugate(jointRotation(f,'pelvis'));
      const hand = jointPosition(f,joint);
      const d = quatRotate(jointRotation(f,joint),[0,-0.1,0]);
      const offset: Vec3 = [hand[0]+d[0]-hip[0],hand[1]+d[1]-hip[1],hand[2]+d[2]-hip[2]];
      const [x,,z] = quatRotate(inv,offset);
      if (Math.abs(z)<0.1) {
        near++;
        expect(joint==='hand.l' ? x : -x).toBeGreaterThan(joint==='hand.l' ? 0.19 : 0.24);
      }
    }
  }
  expect(near).toBeGreaterThan(20);
});

it('unwinds the loaded ankle when rolling further into an accelerating pivot from rest', () => {
  for (const ticks of [12,13,16,17]) for (const sign of [-1,1]) {
    const t = { x:0,z:0,speed:0,yaw:0 };
    const stride = startStride(rig,ground,t);
    let spin = 0;
    for (let i=0;i<ticks;i++) {
      spin = sign*Math.min(0.163,0.032*(i+1));
      t.speed += 0.18;
      t.yaw += spin;
      t.x += Math.sin(t.yaw)*t.speed/60;
      t.z += Math.cos(t.yaw)*t.speed/60;
      advanceStride(rig,ground,t,stride,sign*Math.PI-t.yaw,spin);
    }
    const roll = launch(rig,ground,t,stride,t.yaw+sign*2.9,spin);
    const predict = rollFilter(action,rig,ground,roll);
    const foot = sign>0 ? 'foot.r' : 'foot.l';
    const frames: number[][] = [];
    for (roll.age=1;roll.age<=20;roll.age++) {
      const pose = worldJoints(predict(),rig);
      const toe = quatRotate(jointRotation(pose,foot),[0,-0.06,0.22]);
      frames.push(jointPosition(pose,foot).map((v,k)=>v+toe[k]));
    }
    let peak = 0;
    for (let i=2;i<frames.length;i++) {
      const d = frames[i].map((v,k)=>v-2*frames[i-1][k]+frames[i-2][k]);
      peak = Math.max(peak,Math.hypot(...d));
    }
    expect(peak).toBeLessThan(0.05);
  }
});

it('takes the previous heel target through a late press at the foot of a descent', () => {
  const ground = new Ground([{ type:'ramp',axis:'x',min:[-3,-4],max:[0,4],h0:1.092,h1:0 }]);
  for (const phase of [0.89,1.89]) {
    const t = { x:-0.31,z:0,speed:4.48,yaw:Math.PI/2 };
    const stride = startStride(rig,ground,t,phase);
    const roll = launch(rig,ground,t,stride,t.yaw+0.07);
    expect(roll.takeoff.position).toEqual(stride.goal[roll.lead].position);
    expect(roll.takeoff.position[0]).toBeGreaterThan(0);
  }
});

it('keeps the braking heel in place when a roll reverses a sharp bend at heel strike', () => {
  const box = new Ground([{ type:'box', min:[0,-10], max:[4,10], height:0.15 }]);
  const t = { x:-1.9,z:0,speed:3.5,yaw:3*Math.PI/4 };
  const stride = startStride(rig,box,t);
  let last, previous;
  for (let i=0;i<51;i++) {
    const rate = Math.min(0.163,0.032*Math.max(0,i-36));
    t.yaw += rate;
    const target = i<37 ? 3.5 : 4.5*(1-2.05*rate);
    t.speed += Math.max(-0.18,Math.min(0.18,target-t.speed));
    t.x += Math.sin(t.yaw)*t.speed/60;
    t.z += Math.cos(t.yaw)*t.speed/60;
    advanceStride(rig,box,t,stride,i<37 ? 0 : 1.5*Math.PI-t.yaw,rate);
    previous = last;
    last = jogging(rig,box,t,stride);
  }
  const roll = launch(rig,box,t,stride,Math.PI/2,0.163);
  expect(roll.brake).toBe(true);
  const predict = rollFilter(action,rig,box,roll,previous,last);
  let heel;
  for (roll.age=1;roll.age<=5;roll.age++) {
    const f = worldJoints(predict(),rig);
    if (roll.age===1) continue;
    const v = quatRotate(jointRotation(f,'foot.l'),[0,-0.076,-0.05]);
    const p = jointPosition(f,'foot.l').map((x,i)=>x+v[i]);
    heel ??= p;
    expect(Math.hypot(p[0]-heel[0],p[2]-heel[2])).toBeLessThan(0.025);
  }
});
