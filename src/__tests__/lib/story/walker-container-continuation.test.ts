import { expect, it } from 'vitest';
import { sampleGraph } from '@/lib/story/walker';
import { link, node, story } from '@/__tests__/lib/story/_known';

it('takes the container continuation and follows both parallel edges from the last line', () => {
  const graph = story({
    nodes: [
      node('START', 'entry'), node('QUEST', 'container'),
      node('SIGNAL', 'event', { parent: 'QUEST' }),
      node('WATCH'), node('LISTEN'), node('RETURN'), node('END', 'ending'),
    ],
    edges: [
      link('START', 'QUEST'),
      link('SIGNAL', 'WATCH', { mode: 'all' }),
      link('SIGNAL', 'LISTEN', { mode: 'all' }),
      link('QUEST', 'RETURN'),
      link('RETURN', 'END'),
      link('WATCH', 'END', { when: { visited: 'RETURN' } }),
      link('LISTEN', 'END', { when: { visited: 'RETURN' } }),
    ],
    endings: ['END'],
  });

  const report = sampleGraph(graph, { seed: 7, samples: 20 });
  expect(report.evidence.reach.RETURN?.uniform).toBe(100);
  expect(report.evidence.reach.WATCH?.uniform).toBe(100);
  expect(report.evidence.reach.LISTEN?.uniform).toBe(100);
});
