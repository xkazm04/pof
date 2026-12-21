import { expect, it } from 'vitest';
import { quatRotate, type Vec3 } from '@pof-std/engine-motion';
import { pitch, plus } from '../src/liveLimb.ts';
import { outsole } from '../src/liveSole.ts';

it('keeps the active heel or toe fixed on a rigid rectangular shoe', () => {
  const heel: Vec3 = [0,-0.085,-0.067], toe: Vec3 = [0,-0.085,0.151];
  const support = outsole([heel,toe]);
  let error = 0;
  for (let i=-32;i<96;i++) {
    const angle = i/100;
    const foot = support(angle);
    const pivot = angle>0 ? toe : heel;
    const contact = plus(foot,quatRotate(pitch(angle),pivot));
    error = Math.max(error,Math.abs(contact[1]),Math.abs(contact[2]-pivot[2]));
  }
  expect(error).toBeLessThan(0.000005);
});

it('shifts from the ball to a raised toe cap as a rounded boot rolls', () => {
  const shoe: Vec3[] = [[0,-0.082,-0.061],[0,-0.082,0.139],[0,-0.075,0.17],[0,-0.061,0.19]];
  const support = outsole(shoe);
  const hits = new Set<number>();
  for (let i=-14;i<89;i++) {
    const angle = i/100;
    const foot = support(angle);
    const dy = shoe.map(v=>plus(foot,quatRotate(pitch(angle),v))[1]);
    expect(Math.abs(Math.min(...dy))).toBeLessThan(0.00006);
    hits.add(dy.indexOf(Math.min(...dy)));
  }
  expect(hits.size).toBe(4);
});
