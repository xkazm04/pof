import { describe, expect, it } from 'vitest';
import { sampleGraph } from '@/lib/story/walker';
import { node, story, link, variable } from './_known';

const line = (last: 'ending' | 'event') => story({
  nodes: [node('START', 'entry'), node('A'), node('Z', last)],
  edges: [link('START', 'A'), link('A', 'Z')],
  endings: last === 'ending' ? ['Z'] : [],
});

describe('a walk that is over at the step cap is counted for what it is', () => {
  it('an ending reached on the last step is an ending, not a truncated walk', () => {
    const o = sampleGraph(line('ending'), { seed: 1, samples: 10, maxSteps: 2 }).outcomes.uniform;
    expect(o).toEqual({ samples: 10, endings: { Z: 10 }, stalled: 0, terminal: 0, truncated: 0 });
  });

  it('a dead end reached on the last step is a dead end', () => {
    const r = sampleGraph(line('event'), { seed: 1, samples: 10, maxSteps: 2 });
    expect(r.outcomes.uniform).toMatchObject({ terminal: 10, truncated: 0 });
    expect(r.terminalAt).toEqual({ Z: 10 });
  });

  it('a stall reached on the last step is a stall', () => {
    const g = story({
      nodes: [node('START', 'entry'), node('A'), node('Z'), node('E', 'ending')],
      edges: [link('START', 'A'), link('A', 'Z'), link('Z', 'E', { when: { var: 'x', op: '==', value: 1 } })],
      endings: ['E'],
      variables: [variable({ name: 'x', type: 'int' })],
    });
    expect(sampleGraph(g, { seed: 1, samples: 10, maxSteps: 2 }).outcomes.uniform).toMatchObject({ stalled: 10, truncated: 0 });
  });

  it('a walk that could go on is still truncated', () => {
    expect(sampleGraph(line('ending'), { seed: 1, samples: 10, maxSteps: 1 }).outcomes.uniform).toMatchObject({ truncated: 10, endings: {} });
  });
});
