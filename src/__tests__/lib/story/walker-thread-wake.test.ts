import { describe, expect, it } from 'vitest';
import { sampleGraph } from '@/lib/story/walker';
import type { Cond } from '@/lib/story/types';
import { node, story, link } from './_known';

/** Two threads: WAIT needs something the other thread does, and nothing here writes a variable. */
const meet = (when: Cond) => story({
  nodes: [node('START', 'entry'), node('WAIT'), node('B1'), node('B2', 'choice'), node('B3'), node('E', 'ending')],
  edges: [
    link('START', 'WAIT', { mode: 'all' }), link('START', 'B1', { mode: 'all' }),
    link('WAIT', 'E', { when }), link('B1', 'B2'),
    { id: 'o1', from: 'B2', to: 'B3', kind: 'option', optionId: 'tell' },
    { id: 'o2', from: 'B2', to: 'B3', kind: 'option', optionId: 'tell2' },
  ],
  endings: ['E'],
});

describe('a waiting thread wakes when the story it waits for happens', () => {
  it.each<[string, Cond]>([
    ['a visited node', { visited: 'B3' }],
    ['a node that fired', { flag: 'B3' }],
    ['an option taken', { any: [{ flag: 'tell' }, { flag: 'tell2' }] }],
  ])('%s', (_name, when) => {
    const r = sampleGraph(meet(when), { seed: 7, samples: 200 });
    expect(r.outcomes.uniform.stalled).toBe(0);
    expect(r.outcomes.uniform.endings).toEqual({ E: 200 });
    expect(r.findings.filter((f) => f.code === 'SOFTLOCK_LEAD')).toEqual([]);
  });

  it('still reports the stall when the thing never happens', () => {
    const r = sampleGraph(meet({ visited: 'NOWHERE' }), { seed: 7, samples: 50 });
    expect(r.outcomes.uniform.stalled).toBe(50);
  });
});
