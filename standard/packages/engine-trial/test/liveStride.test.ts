import { expect, it } from 'vitest';
import { jointPosition, jointRotation, quatRotate, worldJoints, type Vec3 } from '@pof-std/engine-motion';
import { Ground } from '../src/liveGround.ts';
import { advanceStride, footPhase, jogging, pushOff, shoe, startStride, strideTime, trackHeight } from '../src/liveStride.ts';
import { outsole } from '../src/liveSole.ts';
import { minus, plus } from '../src/liveLimb.ts';
import { rig, SIDES } from '../src/rollScore.ts';

const ground = new Ground([
  { type:'ramp', min:[1,-1], max:[4,1], h0:0, h1:1.092, axis:'x' },
  { type:'box', min:[4,-1], max:[7,1], height:1.092 },
  { type:'box', min:[1,3], max:[3,5], height:0.15 },
  { type:'ellipsoid', center:[2,0,8], radii:[0.45,0.14,0.35] },
]);

it('anticipates a step before the swing reaches the vertical edge', () => {
  expect(ground.height(0.9,4)).toBe(0);
  expect(ground.envelope(0.9,4)).toBeCloseTo(0.138);
  expect(ground.envelope(1.1,4)).toBe(0.15);
  expect(ground.envelope(0,4)).toBe(0);
  expect(ground.envelope(2,8)).toBe(0.14);
});

it('puts the ball of the foot on the step and leaves room below for a descending heel', () => {
  for (const sign of [-1,1]) {
    const edge = 2+sign;
    const top = pushOff(rig,ground,edge+sign*0.04,4,0);
    expect((edge-top.position[0])*sign).toBeGreaterThan(0.02);
    expect(top.position[1]).toBeCloseTo(0.152,6);
    expect(top.rotation).toEqual([0,0,0,1]);
    // A heel can still catch the top while the toe of a boot facing
    // downhill is almost its whole length beyond the supporting edge.
    const facing = sign*Math.PI/2;
    const lip = pushOff(rig,ground,edge+sign*0.034,4,facing);
    const ball = quatRotate(lip.rotation,[0,0,0.15*rig.measurements.footLength/0.286]);
    expect(lip.position[1]).toBeCloseTo(0.152,6);
    expect((edge-lip.position[0]-ball[0])*sign).toBeGreaterThan(0.02);
    const below = pushOff(rig,ground,edge+sign*0.07,4,sign*Math.PI/2);
    expect((below.position[0]-edge)*sign).toBeGreaterThan(0.15);
    expect(below.position[1]).toBeCloseTo(0.002,6);
  }
});

it('keeps the metatarsal anchored through push-off and bends smoothly at speed', () => {
  let slip = 0, acceleration = 0;
  for (const z of [-4,0,4,8]) for (const speed of [2.5, 3.5, 4.5]) {
    const t = { x: 0, z, speed, yaw: Math.PI/2 };
    const stride = startStride(rig,ground,t);
    const feet: Partial<Record<string, Vec3>> = {};
    let before: Vec3 | undefined, previous: Vec3 | undefined;
    while (t.x < 3.85) {
      t.x += speed/60;
      advanceStride(rig,ground,t,stride);
      const pose = jogging(rig,ground,t,stride);
      const w = worldJoints(pose,rig);
      for (const s of SIDES) {
        const u = footPhase(stride.phase,s);
        if (u < 0.15 || u > 0.63) { delete feet[s]; continue; }
        const ball = jointPosition(w,`toe.${s}`);
        const start = feet[s] ??= ball;
        slip = Math.max(slip, Math.hypot(...minus(ball,start)));
      }
      const knee = jointPosition(w,'shin.r');
      if (before && previous) {
        const change = minus(minus(knee,previous),minus(previous,before));
        acceleration = Math.max(acceleration, Math.hypot(...change));
      }
      before = previous;
      previous = knee;
    }
  }
  expect(slip).toBeLessThan(0.002);
  expect(acceleration).toBeLessThan(0.08);
});

it('lifts the trailing foot to its rest position even after the stick reaches zero', () => {
  const t = { x:0, z:-4, yaw:Math.PI/2, speed:3.1 };
  const stride = startStride(rig,ground,t,0.21);
  const position = () => jointPosition(worldJoints(jogging(rig,ground,t,stride),rig),'toe.l');
  let prior = position(), slip = 0, travel = 0;
  t.speed = 0;
  for (let i=0;i<60;i++) {
    advanceStride(rig,ground,t,stride);
    const now = position();
    const d = Math.hypot(now[0]-prior[0],now[2]-prior[2]);
    travel += d;
    if (Math.max(prior[1],now[1]) < 0.04) slip += d;
    prior = now;
  }
  expect(travel).toBeGreaterThan(0.25);
  expect(slip).toBeLessThan(0.02);
});

it('clears both lips of a step when running along it or cutting across it', () => {
  const step = new Ground([{ type:'box', min:[0,-14], max:[4,14], height:0.15 }]);
  const joints = ['toe.r','toe.l','shin.r','shin.l','head'] as const;
  let peak = 0;
  for (const edge of [0,4]) for (const deg of [0,3,-4,45,65,90]) {
    const yaw = deg*Math.PI/180, speed = 4.16;
    const dx = Math.sin(yaw)*speed/60, dz = Math.cos(yaw)*speed/60;
    const t = { x:edge-60*dx, z:-60*dz, speed, yaw };
    const stride = startStride(rig,step,t);
    let a: ReturnType<typeof worldJoints> | undefined;
    let b: ReturnType<typeof worldJoints> | undefined;
    for (let i=0;i<120;i++) {
      t.x += dx;
      t.z += dz;
      advanceStride(rig,step,t,stride);
      const c = worldJoints(jogging(rig,step,t,stride),rig);
      if (a && b) for (const key of joints) {
        const [p,q,r] = [a,b,c].map(frame => jointPosition(frame,key));
        peak = Math.max(peak,Math.hypot(...q.map((v,k) => p[k]-2*v+r[k])));
      }
      a = b;
      b = c;
    }
  }
  expect(peak).toBeLessThan(0.08);
});

it('carries the descending heel over the edge between consecutive poses', () => {
  const box = new Ground([{ type:'box', min:[0,-10], max:[4,10], height:0.15 }]);
  for (const [x,speed,side] of [[2.69,4.4,'r'],[1.46,4.4,'l'],[2.58,4.1,'r']] as const) {
    const t = { x,z:0,speed,yaw:-Math.PI/2 };
    const stride = startStride(rig,box,t);
    let last: Vec3 | undefined, gap = -Infinity;
    for (let i=0;i<42;i++) {
      t.x -= speed/60;
      advanceStride(rig,box,t,stride);
      const w = worldJoints(jogging(rig,box,t,stride),rig);
      const p = jointPosition(w,`foot.${side}`);
      const offset = quatRotate(jointRotation(w,`foot.${side}`),[0,-0.08,-0.06]);
      const heel: Vec3 = [p[0]+offset[0],p[1]+offset[1],p[2]+offset[2]];
      if (last && last[0]>0 && heel[0]<=0) {
        const u = last[0]/(last[0]-heel[0]);
        gap = last[1]+u*(heel[1]-last[1])-0.15;
        break;
      }
      last = heel;
    }
    expect(gap).toBeGreaterThan(0.002);
  }
});

it('pivots through the ball of the foot without twisting the ankle through a right angle', () => {
  const floor = new Ground([]);
  let worst = 0, drop = 0;
  for (const speed of [2.7,4.35]) for (const sign of [-1,1]) for (const phase of [0.29,0.73,1.08,1.66]) {
    const t = { x:0, z:0, speed, yaw:0 };
    const stride = startStride(rig,floor,t,phase);
    for (let i=0;i<30;i++) {
      const rate = sign*Math.max(0,Math.min(0.16,0.032*(i+1),0.032*(20-i)));
      t.yaw += rate;
      t.speed = speed*(1-0.95*Math.abs(rate));
      t.x += Math.sin(t.yaw)*t.speed/60;
      t.z += Math.cos(t.yaw)*t.speed/60;
      advanceStride(rig,floor,t,stride,sign*2.56-t.yaw,rate);
      const pose = jogging(rig,floor,t,stride);
      const w = worldJoints(pose,rig);
      drop = Math.max(drop,-pose.root.position[1]);
      for (const s of SIDES) {
        const [x,,z] = quatRotate(jointRotation(w,`shin.${s}`),[1,0,0]);
        const [u,,v] = quatRotate(jointRotation(w,`foot.${s}`),[1,0,0]);
        worst = Math.max(worst,Math.abs(Math.atan2(x*v-z*u,x*u+z*v)));
      }
    }
  }
  expect(worst).toBeLessThan(1.32);
  expect(drop).toBeLessThan(0.205);
});

it('takes the continuous upper envelope of both ramp faces when a toe swings over a ridge', () => {
  const ridge = new Ground([
    { type:'ramp', min:[-2,-4], max:[2,0], h0:0, h1:1, axis:'z' },
    { type:'ramp', min:[-2,0], max:[2,4], h0:1, h1:0, axis:'z' },
  ]);
  const curvature = 0.68;
  const h = (z: number) => ridge.envelope(0,z,3.8,curvature);
  const a = 0.25/(2*curvature);
  for (const z of [-1,-0.5,-a,-0.12,0,0.07,a,0.4]) {
    const crest = Math.abs(z) <= a;
    const expected = crest ? 1-curvature*z*z : 1-0.25*Math.abs(z)+0.25**2/(4*curvature);
    expect(h(z)).toBeCloseTo(expected,9);
    expect(h(z)).toBeCloseTo(h(-z),9);
    expect(h(z)).toBeGreaterThanOrEqual(ridge.height(0,z));
  }
  expect(h(-0.15)-2*h(0)+h(0.15)).toBeGreaterThan(-0.035);
});

it('carries the pelvis continuously across either riser even when the heading is parallel', () => {
  const box = new Ground([{ type:'box', min:[0,-4], max:[3,4], height:0.15 }]);
  for (const yaw of [0,0.01,Math.PI/2,Math.PI]) for (const edge of [0,3]) {
    const height = (x: number) => trackHeight(box,{ x:edge+x, z:0, speed:3.5, yaw });
    expect(height(0)).toBeCloseTo(0.075,6);
    expect(height(-0.2)+height(0.2)).toBeCloseTo(0.15,6);
    expect(Math.abs(height(0.01)-height(-0.01))).toBeLessThan(0.007);
  }
});

it('steps out of an idle stance without kicking a boot sideways after half a turn', () => {
  const floor = new Ground([]);
  for (const sign of [-1,1]) {
    const t = { x:0, z:0, yaw:0, speed:0 };
    const stride = startStride(rig,floor,t);
    const sample = () => worldJoints(jogging(rig,floor,t,stride),rig);
    let a = sample(), b = sample();
    const support = sign>0 ? 'foot.r' : 'foot.l';
    const initial = jointPosition(a,support);
    let peak = 0;
    for (let i=-29;i<32;i++) {
      const rate = i<0 ? 0 : sign*Math.max(0,Math.min(0.163,0.032*(i+1),0.032*(24-i)));
      t.yaw += rate;
      t.speed = Math.min(2.5,t.speed+(i<0 ? 0 : 0.18));
      t.x += Math.sin(t.yaw)*t.speed/60;
      t.z += Math.cos(t.yaw)*t.speed/60;
      advanceStride(rig,floor,t,stride,i<0 ? 0 : sign*Math.PI-t.yaw,rate);
      const c = sample();
      if (i<7) expect(Math.hypot(...minus(jointPosition(c,support),initial))).toBeLessThan(0.001);
      for (const key of ['foot.l','foot.r','shin.l','shin.r'] as const) {
        const [p,q,r] = [a,b,c].map(frame=>jointPosition(frame,key));
        peak = Math.max(peak,Math.hypot(...minus(minus(r,q),minus(q,p))));
      }
      a = b;
      b = c;
    }
    expect(peak).toBeLessThan(0.065);
  }
});

it('settles a braking boot onto one tread when the predicted landing changes height', () => {
  const box = new Ground([{ type:'box', min:[0,-4], max:[3,4], height:0.15 }]);
  for (const yaw of [0.8,1.2,1.5]) for (const phase of [0.53,0.68,0.81]) {
    const t = { x:-0.32,z:0,speed:2.6,yaw };
    const stride = startStride(rig,box,t,phase);
    for (let i=0;i<34;i++) {
      t.speed = Math.max(0,t.speed-0.18);
      t.x += Math.sin(yaw)*t.speed/60;
      t.z += Math.cos(yaw)*t.speed/60;
      advanceStride(rig,box,t,stride);
      for (const s of SIDES) if (footPhase(stride.phase,s)<0.048) {
        const y = stride.feet[s].position[1]-0.002;
        expect(Math.min(Math.abs(y),Math.abs(y-0.15))).toBeLessThan(0.02);
      }
    }
  }
});

it('lands on a rounded obstruction at the bearing point of the sole', () => {
  const solePoints: Vec3[] = [[0,-0.076,0],[-0.014,-0.076,0.14],[0.021,-0.076,0.14]];
  const r = { ...rig,solePoints,outsole:outsole(solePoints) };
  for (const side of SIDES) {
    const t = { x:0,z:0,speed:2.7,yaw:0 };
    const f = side==='l' ? 1 : -1;
    const x = f*rig.measurements.hipWidth*0.45;
    const z = 0.65*t.speed*strideTime(t.speed);
    const rock = new Ground([{ type:'ellipsoid',center:[x+0.07,0,z+0.04],radii:[0.18,0.12,0.23] }]);
    const stride = startStride(r,rock,t,side==='l' ? 0.57 : 1.57);
    while (footPhase(stride.phase,side)>1) {
      t.z += t.speed/60;
      advanceStride(r,rock,t,stride);
    }
    const ankle = shoe(r,stride.feet[side],0);
    expect(ankle.position[1]).toBeGreaterThan(0.13);
    const gaps = solePoints.map(([a,b,c]) => {
      const [x,y,z] = plus(ankle.position,quatRotate(ankle.rotation,[-f*a,b,c]));
      return y-rock.height(x,z);
    });
    expect(Math.min(...gaps)).toBeCloseTo(0.002,5);
  }
});

it('brakes before a drop without planting below the tread after the hips have stopped', () => {
  const box = new Ground([{ type:'box', min:[-4,-6],max:[0,6],height:0.15 }]);
  const t = { x:-1.7,z:0,speed:3.1,yaw:1.9 };
  const stride = startStride(rig,box,t);
  for (let i=0;i<57;i++) {
    if (i>=17) t.speed = Math.max(0,t.speed-0.18);
    t.x += t.speed*Math.sin(t.yaw)/60;
    t.z += t.speed*Math.cos(t.yaw)/60;
    advanceStride(rig,box,t,stride);
    const pose = jogging(rig,box,t,stride);
    if (i>25) expect(pose.root.position[1]).toBeGreaterThan(0.06);
  }
  expect(t.speed).toBe(0);
  expect(stride.feet.r.position[1]).toBeCloseTo(0.152,5);
});

it('places the pushing toe on the upper tread when the hips are returning across the lip', () => {
  for (const sign of [-1,1]) {
    const edge = 2+sign;
    const yaw = -sign*Math.PI/2;
    const plant = (d: number) => pushOff(rig,ground,edge+sign*0.25,4,yaw,{ x:edge+sign*d,z:4,yaw,speed:3.75 });
    expect(plant(0.2).position[1]).toBeCloseTo(0.002,6);
    const target = plant(-0.2);
    const ball = plus(target.position,quatRotate(target.rotation,[0,0,0.15]));
    expect((ball[0]-edge)*sign).toBeLessThan(-0.02);
    expect(ball[1]).toBeCloseTo(0.152,6);
  }
});

it('changes tread if steering or braking makes the planned heel strike unreachable', () => {
  const step = new Ground([{ type:'box', min:[0,-8], max:[4,8], height:0.15 }]);
  const t = { x:3.26,z:0,speed:4.5,yaw:3*Math.PI/4 };
  const stride = startStride(rig,step,t,1.406);
  function walk(rate: number, turn: number) {
    t.yaw += rate;
    t.x += Math.sin(t.yaw)*t.speed/60;
    t.z += Math.cos(t.yaw)*t.speed/60;
    advanceStride(rig,step,t,stride,turn,rate);
  }
  // Three ticks into the committed descent, turn back over the lip.
  for (let i=0;i<3;i++) walk(0,0);
  expect(stride.landing?.position[1]).toBeCloseTo(0.002,6);
  let ankle = stride.goal.r.position[0];
  t.speed -= 0.18;
  walk(0.032,Math.PI/2-0.032);
  expect(stride.landing?.position[1]).toBeCloseTo(0.152,6);
  for (let i=0;i<6;i++) {
    const next = stride.goal.r.position[0];
    expect(Math.abs(next-ankle)).toBeLessThan(0.09);
    ankle = next;
    walk(0.055,0.8);
  }
  expect(stride.feet.r.position[0]).toBeLessThan(4);
  expect(stride.feet.r.position[1]).toBeCloseTo(0.152,6);

  const stop = { x:3.45,z:0,speed:2.42,yaw:Math.PI/2 };
  const braking = startStride(rig,step,stop,1.459);
  stop.speed -= 0.18;
  stop.x += stop.speed/60;
  advanceStride(rig,step,stop,braking);
  expect(braking.landing?.position[1]).toBeCloseTo(0.152,6);
  expect(braking.landing?.position[0]).toBeCloseTo(3.70,2);
});

it('lets the ankle rise once when accelerating out of a pivot up a step', () => {
  const box = new Ground([{ type:'box', min:[0,-10], max:[4,10], height:0.15 }]);
  let peak = 0;
  for (const x of [-0.28,-0.18,-0.13]) for (const phase of [1.5,1.6,1.7]) {
    const t = { x,z:0,speed:4.2,yaw:Math.PI };
    const stride = startStride(rig,box,t,phase);
    const p: Vec3[] = [];
    for (let i=0;i<24;i++) {
      const rate = -Math.min(0.16,0.032*(i+1),Math.max(0,0.032*(19-i)));
      t.yaw += rate;
      t.speed = Math.min(4.2,Math.max(2.8,4.2-0.18*(i+1),2.8+0.18*(i-11)));
      t.x += Math.sin(t.yaw)*t.speed/60;
      t.z += Math.cos(t.yaw)*t.speed/60;
      advanceStride(rig,box,t,stride,Math.PI-2.4-t.yaw,rate);
      const w = worldJoints(jogging(rig,box,t,stride),rig);
      p.push(jointPosition(w,'foot.r'));
      if (i<2) continue;
      const change = minus(minus(p[i],p[i-1]),minus(p[i-1],p[i-2]));
      peak = Math.max(peak,Math.hypot(...change));
    }
  }
  expect(peak).toBeLessThan(0.06);
});
