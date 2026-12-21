import { expect, it } from 'vitest';
import type { Vec3 } from '@pof-std/engine-motion';
import { crossing, rockLift } from '../src/liveCrossing.ts';
import { Ground, type Rock, type Slab } from '../src/liveGround.ts';
import { launch } from '../src/liveRoll.ts';
import { startStride } from '../src/liveStride.ts';
import { rig } from '../src/rollScore.ts';

const tread: Slab = { type:'box', min:[-2,-3], max:[0,3], height:0.15 };

it('tests a boot leaving the edge at the exact intersection in either direction', () => {
  const high: Vec3 = [-0.06,0.17,0], low: Vec3 = [0.02,0.114,0.02];
  const leaving = crossing(tread,high,low)!;
  const climbing = crossing(tread,low,high)!;
  expect(leaving.time).toBeCloseTo(0.75,8);
  expect(climbing.time).toBeCloseTo(0.25,8);
  expect(leaving.lift).toBeCloseTo(0.024,8);
  expect(climbing.lift).toBeCloseTo(leaving.lift,8);
});

it('ignores a parallel sweep below the step, but clips a diagonal across the corner', () => {
  expect(crossing(tread,[0.01,0.1,2],[0.01,0.11,4])).toBeUndefined();
  expect(crossing(tread,[-1,0.16,2],[1,0.16,4])).toBeUndefined();
  expect(crossing(tread,[-1,0.08,3.8],[0.5,0.07,3])).toBeUndefined();
  const cut = crossing(tread,[-0.06,0.2,3.01],[0.02,0.1,2.95])!;
  expect(cut.time).toBeCloseTo(0.75,8);
  expect(cut.lift).toBeCloseTo(0.027,8);
});

it('keeps an imminent upper landing when the stick turns parallel to the edge', () => {
  const g = new Ground([tread]);
  const start = { x:0.18,z:0,speed:4.3,yaw:-0.75*Math.PI };
  const stride = startStride(rig,g,start,1.86);
  const roll = launch(rig,g,start,stride,-Math.PI);
  expect(roll.lead).toBe('r');
  expect(roll.takeoff.position[0]).toBeLessThan(-0.06);
  expect(roll.takeoff.position[1]).toBeCloseTo(0.152,5);
});

it('clears the descending tangent of a rock between two valid heel positions', () => {
  const rock: Rock = { type:'ellipsoid', center:[2,0,240], radii:[0.45,0.14,0.35] };
  const g = new Ground([rock]);
  const p: Vec3 = [1.78105,0.061726,239.73297];
  const q: Vec3 = [1.776629,0.023699,239.70105];
  const lift = rockLift(rock,p,q);
  expect(lift).toBeGreaterThan(0.005);
  expect(lift).toBeLessThan(0.006);
  const gap = (t: number, rise: number) => {
    const x = p[0]+t*(q[0]-p[0]), z = p[2]+t*(q[2]-p[2]);
    return p[1]+t*(q[1]+rise-p[1])-g.height(x,z);
  };
  expect(gap(0,0)).toBeGreaterThan(0);
  expect(gap(1,0)).toBeGreaterThan(0);
  expect(gap(0.5,0)).toBeLessThan(-0.0025);
  let nearest = 1;
  for (let i=0;i<=100;i++) nearest = Math.min(nearest,gap(i/100,lift));
  expect(nearest).toBeGreaterThanOrEqual(-1e-10);
  expect(nearest).toBeLessThan(0.00001);
  expect(rockLift(rock,p,p)).toBe(0);
  expect(rockLift(rock,[2,0.2,240],[2,0.15,240])).toBe(0);
});
