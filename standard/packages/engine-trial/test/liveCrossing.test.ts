import { expect, it } from 'vitest';
import type { Vec3 } from '@pof-std/engine-motion';
import { crossing } from '../src/liveCrossing.ts';
import { Ground, type Slab } from '../src/liveGround.ts';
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
