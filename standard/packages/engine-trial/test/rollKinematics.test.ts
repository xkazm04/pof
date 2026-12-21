import { expect,test } from 'vitest';
import { quatFromAxisAngle } from '@pof-std/engine-motion';
import { angularStep, kinematics, oneTickReversals } from '../src/rollKinematics.ts';
import { DEG, LAST, score } from '../src/rollScore.ts';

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
  const r = kinematics(source);
  expect(r.continuity.pass).toBe(true);
  expect(r.momentum.pass).toBe(true);
  expect(r.timing.pass).toBe(true);
  expect(r.travel.rollMetres).toBeCloseTo(3.258125,6);
  expect(r.rotation.pass).toBe(false);
  expect(r.rotation.joint).toBe('shin.r');
  expect(r.centreTraceMetres).toHaveLength(101);
});
