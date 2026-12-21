import { expect,test } from 'vitest';
import { GRAVITY, quatFromAxisAngle } from '@pof-std/engine-motion';
import { angularStep, kinematics, oneTickReversals } from '../src/rollKinematics.ts';
import { cushionStride } from '../src/rollFit.ts';
import { liftSpline, settleLift } from '../src/rollLift.ts';
import { course, DEG, horizontalAcceleration, LAST, playback, score } from '../src/rollScore.ts';

test('measures shortest rotation in degrees across the quaternion seam', () => {
  const a = quatFromAxisAngle([1,0,0],178*DEG);
  const b = quatFromAxisAngle([1,0,0],-177*DEG);
  expect(angularStep(a,b)[0]).toBeCloseTo(5,9);
  expect(angularStep(b,a)[0]).toBeCloseTo(-5,9);
  expect(angularStep([0,0,0,1],[0,0,0,-1])).toEqual([0,0,0]);
});

test('allows an ordinary turn and catches even very small one-tick backtracks', () => {
  expect(oneTickReversals([[1,0,0],[.4,0,0],[-.2,0,0],[-1,0,0]])).toEqual([]);
  expect(oneTickReversals([[1,0,0],[-.00001,.00001,0],[1,0,0]])).toEqual([2]);
});

test('tracks the mass centre separately from a discontinuous rotation in a limb', () => {
  const source = Array.from({length:LAST+1},(_,t)=>score(t));
  source[3][13] += 45;
  const r = kinematics(settleLift(source));
  expect(r.continuity.pass).toBe(true);
  expect(r.momentum.pass).toBe(true);
  expect(r.timing.pass).toBe(true);
  expect(r.travel.rollMetres).toBeCloseTo(3.258125,6);
  expect(r.rotation.pass).toBe(false);
  expect(r.rotation.joint).toBe('shin.r');
  expect(r.centreTraceMetres).toHaveLength(101);
});

test('lets both accessory hinges settle after the belt lifts the satchel', () => {
  const rows = Array.from({length:LAST+1},(_,t)=>score(t));
  const result = kinematics(rows).overlap;
  expect(result.pass).toBe(true);
  expect(result.reversals).toBe(0);
  expect(result.bag.min).toBeLessThan(-23);
  expect(result.bag.max).toBeGreaterThan(1);
  expect(result.hair.peakTick).toBeGreaterThan(60);
  for (const [i,load] of [result.hair,result.hairTip,result.bag].entries()) {
    const a = result.traceDegrees.map(row=>row[i+1]);
    const t = load.accelerationTick;
    expect(load.peakAcceleration).toBeCloseTo(Math.abs(a[t-1]-2*a[t]+a[t+1]),8);
    expect(load.peakAcceleration).toBeLessThan(4);
  }
});

test('keeps the original full-speed poses and a single tangent through every loaded key', () => {
  const source = Array.from({length:LAST+1},(_,t)=>score(t));
  const rows = settleLift(source);
  const action = playback(rows);
  for (let t=0;t<=LAST;t++) expect(action.controls(t)).toEqual(rows[t]);
  const h = 1/8;
  for (const t of [27,28,30,31,32,39,40,41,42,43,44,45,51,52,53,58,59,60,61]) {
    const derivative = (step:number) => {
      const [a,b,c] = [1,2,3].map(i=>action.controls(t+i*step));
      return a.map((v,k)=>(18*v-9*b[k]+2*c[k]-11*rows[t][k])/(6*step));
    };
    const left = derivative(-h);
    const right = derivative(h);
    expect(Math.max(...left.map((v,i)=>Math.abs(v-right[i])))).toBeLessThan(1e-8);
  }
});

test('keeps gravity in flight and never pulls down between successive fits', () => {
  const guide = Array.from({length:LAST+1},(_,t)=>score(t));
  expect(kinematics(guide).momentum.pass).toBe(false);
  const rows = settleLift(guide);
  const action = playback(rows);
  const loads = action.loads;
  const h = (t:number)=>action.controls(t)[0];
  expect(Math.min(...loads)).toBeGreaterThan(-1e-8);
  for (const t of [45,46,47]) expect(Math.abs(loads[t])).toBeLessThan(1e-8);
  for (const [from,to] of [[2,7],[20,26],[76,81],[96,100]]) {
    for (let t=from;t<=to;t++) expect(Math.abs(loads[t])).toBeLessThan(1e-8);
  }
  for (let i=0;i<LAST;i++) {
    // At any subframe, the second difference of a cubic inside this
    // interval equals its instantaneous acceleration times dt squared.
    const u = i%2 ? .25 : .625, t = i+u, dt = .125;
    const sampled = 1+36*(h(t+dt)+h(t-dt)-2*h(t))/(dt*dt*GRAVITY);
    expect(sampled).toBeCloseTo((1-u)*loads[i]+u*loads[i+1],8);
    expect(rows[i].slice(1)).toEqual(guide[i].slice(1));
    expect(h(i)).toBe(rows[i][0]);
  }
});

test('matches derivatives even at a sudden change in load', () => {
  const {height:h} = liftSpline([91,93.1,94.7,94,93.4,92.9,91.6]);
  const d = .01;
  for (let t=1;t<6;t++) {
    const slope = (step:number)=>
      (18*h(t+step)-9*h(t+2*step)+2*h(t+3*step)-11*h(t))/(6*step);
    const accel = (step:number)=>
      (2*h(t)-5*h(t+step)+4*h(t+2*step)-h(t+3*step))/(step*step);
    expect(slope(-d)).toBeCloseTo(slope(d),8);
    expect(accel(-d)).toBeCloseTo(accel(d),7);
  }
  expect(h(-1)).toBe(91);
  expect(h(7)).toBe(91.6);
});

test('changes horizontal speed only under load and differentiates the actual course', () => {
  for (const [a,b] of [[2,8],[19,27],[43,47],[76,82],[96,100]]) {
    for (let t=a;t<=b;t+=.25) expect(horizontalAcceleration(t)).toEqual([0,0,0]);
  }
  for (let i=0;i<LAST;i++) {
    // All pulse boundaries lie on ticks. A five-point stencil is exact
    // for the quartic position inside each interval.
    const t = i+.5, h = .2;
    const [a,b,c,d,e] = [-2,-1,0,1,2].map(n=>course(t+n*h));
    for (const j of [0,2]) {
      const expected = 3600*(-a[j]+16*b[j]-30*c[j]+16*d[j]-e[j])/(12*h*h);
      expect(horizontalAcceleration(t)[j]).toBeCloseTo(expected,6);
    }
  }
});

test('shares the landing correction while retaining sole pitch and all other holds', () => {
  const guide = Array.from({length:LAST+1},(_,t)=>score(t));
  const result = cushionStride(guide);
  const pitch = (r:number[])=>-r[17]+r[20]-r[21];
  for (const [t,row] of result.entries()) {
    expect(pitch(row)).toBeCloseTo(pitch(guide[t]),10);
    if (t<5 || (t>11 && t<90) || t>94) expect(row).toEqual(guide[t]);
    expect(row[0]).toBe(guide[t][0]);
  }
  expect(result[8][17]).toBeGreaterThan(guide[8][17]);
  expect(result[9][17]).toBeLessThan(guide[9][17]);
});
