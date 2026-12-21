import { describe, expect, it } from 'vitest';
import { centreOfMass } from '@pof-std/engine-motion';
import { course, LAST, poseAt, rig, score } from '../src/rollScore.ts';
import { overlap } from '../src/rollOverlap.ts';
import { blockoutMetrics } from '../src/rollPreview.ts';

describe('the courier dodge', () => {
  it('can scrub the through keys without changing motion or moving the centre off course', () => {
    const first = poseAt(46, score(46));
    const distance = course(75)[2] - course(25)[2];
    expect(distance).toBeGreaterThan(3);
    expect(distance).toBeLessThan(3.5);
    for (let t = 0; t <= LAST; t += 0.5) {
      const row = score(t);
      expect(row).toHaveLength(42);
      const com = centreOfMass(poseAt(t, row), rig);
      expect(com[1]).toBeCloseTo(row[0] / 100, 6);
      expect(com[0]).toBeCloseTo(course(t)[0], 6);
      expect(com[2]).toBeCloseTo(course(t)[2], 6);
    }
    expect(poseAt(46, score(46))).toEqual(first);
  });

  it('keeps follow-through in time when scrubbing subframes or replaying backwards', () => {
    const rows = Array.from({ length: LAST+1 }, (_,t)=>score(t));
    const a = overlap(rows), b = overlap(rows);
    const samples = rows.map((_,t)=>a(t).hair);
    expect(a(-1).hair).toBe(0);
    expect(Math.max(...samples)).toBeGreaterThan(10);
    expect(Math.min(...samples)).toBeLessThan(-5);
    for (let t=LAST; t>=0; t-=0.5) {
      expect(a(t)).toEqual(b(t));
      expect(a(t).hair).toBeGreaterThanOrEqual(-16);
      expect(a(t).hair).toBeLessThanOrEqual(31);
    }
  });

  it('measures a missed plant and excludes the heel outside its lock interval', () => {
    const m = blockoutMetrics(Array.from({ length: LAST + 1 }, (_, t) => score(t)));
    expect(m.drift[0].heel).toBe('unmeasured');
    expect(m.drift[2].forefoot).toBeGreaterThan(0.02);
    expect(m.sequence.some(c => c.max > 0.02)).toBe(true);
    expect(m.minimum).toBeLessThan(-0.01);
  });
});
