import { expect, it } from 'vitest';
import {
  CHAINS, jointPosition, jointRotation, quatRotate, worldJoints, type Chain, type Vec3,
} from '@pof-std/engine-motion';
import { links, minus, pitch, plus, projectLimb, yaw } from '../src/liveLimb.ts';
import { poseAt, rig, score } from '../src/rollScore.ts';

it('plants both wrists and both ankles from one FK pass on a turned character', () => {
  const pose = poseAt(37, score(37));
  pose.root.position = [9, 0.1, 2];
  pose.root.rotation = yaw(1.7);
  const world = worldJoints(pose, rig);
  const chains: Chain[] = ['arm.l', 'arm.r', 'leg.l', 'leg.r'];
  const targets = chains.map((c, i) => {
    const { upper } = CHAINS[c];
    const delta: Vec3 = [i % 2 ? 0.1 : -0.1, c.startsWith('arm') ? -0.45 : -0.7, 0.15];
    const target = { position: plus(jointPosition(world, upper), delta), rotation: pitch(0.13 * i) };
    expect(projectLimb(pose, rig, world, c, target)).toBeCloseTo(0, 10);
    return target;
  });
  const result = worldJoints(pose, rig);
  chains.forEach((c, i) => {
    const { end } = CHAINS[c];
    const distance = Math.hypot(...minus(jointPosition(result, end), targets[i].position));
    expect(distance).toBeLessThan(1e-6);
    const v: Vec3 = [0.2, 0.4, 0.8];
    const error = minus(quatRotate(jointRotation(result, end), v), quatRotate(targets[i].rotation, v));
    expect(Math.hypot(...error)).toBeLessThan(1e-6);
  });
});

it('keeps the knee forward and elbow back with bounded reach at the two singularities', () => {
  for (const arm of [true, false]) {
    const solve = (y: number) => links(0.4, 0.4, [0, y, 0], yaw(0), arm);
    expect(solve(0).rotation.every(Number.isFinite)).toBe(true);
    expect(solve(0).miss).toBeLessThan(0);
    expect(solve(-1).miss).toBeGreaterThan(0.2);
    const middle = quatRotate(solve(-0.6).rotation, [0, -0.4, 0]);
    expect(middle[2] * (arm ? -1 : 1)).toBeGreaterThan(0.25);
  }
});

it.each([true,false])('eases the hinge into full reach outside the limb length, arm=%s', arm => {
  const flex = (d: number) => Math.abs(links(0.405,0.395,[0,-d,0],yaw(0),arm).hinge[0]);
  const straight = flex(0.86);
  expect(straight).toBeGreaterThan(0.09);
  expect(flex(0.8)).toBeGreaterThan(straight);
  let speed = 0, acceleration = 0;
  for (let i=0;i<60;i++) {
    const d = 0.76+i*0.001;
    speed = Math.max(speed,Math.abs(flex(d+0.001)-flex(d)));
    acceleration = Math.max(acceleration,Math.abs(flex(d+0.001)-2*flex(d)+flex(d-0.001)));
  }
  expect(speed).toBeLessThan(0.008);
  expect(acceleration).toBeLessThan(0.001);
});
