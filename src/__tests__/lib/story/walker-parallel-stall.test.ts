import { expect, it } from 'vitest';
import { sampleGraph } from '@/lib/story/walker';
import { link, node, story } from '@/__tests__/lib/story/_known';

it('counts a walk as stalled when it reaches the step cap with every thread blocked', () => {
  const graph = story({
    nodes: [node('START', 'entry'), node('WATCH'), node('LISTEN'), node('END', 'ending')],
    edges: [
      link('START', 'WATCH', { mode: 'all' }),
      link('START', 'LISTEN', { mode: 'all' }),
      link('WATCH', 'END', { when: { visited: 'END' } }),
      link('LISTEN', 'END', { when: { visited: 'END' } }),
    ],
    endings: ['END'],
  });

  const report = sampleGraph(graph, { seed: 7, samples: 20, maxSteps: 1 });
  expect(report.outcomes.uniform).toMatchObject({ stalled: 20, truncated: 0 });
});
