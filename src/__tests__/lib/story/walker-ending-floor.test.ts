import { describe, expect, it } from 'vitest';
import { sampleGraph } from '@/lib/story/walker';
import { node, story, link } from './_known';

/** SIDE is a declared ending of a conversation; the story then goes on to E. */
const passThrough = (floor: number) => story({
  nodes: [node('START', 'entry'), node('SIDE', 'ending'), node('E', 'ending'), node('NEVER', 'ending'), node('X')],
  edges: [link('START', 'SIDE'), link('SIDE', 'E'), link('X', 'NEVER')],
  endings: [{ node: 'SIDE', floor }, 'E', 'NEVER'],
});

describe('an ending the story continues from counts its arrivals against its floor', () => {
  it('every walk arrives, so no floor is missed', () => {
    const r = sampleGraph(passThrough(50), { seed: 1, samples: 40 });
    expect(r.evidence.reach.SIDE.uniform).toBe(100);
    expect(r.findings.filter((f) => f.code === 'ENDING_BELOW_FLOOR')).toEqual([]);
  });
});
