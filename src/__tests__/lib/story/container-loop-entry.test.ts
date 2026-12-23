import { describe, expect, it } from 'vitest';
import { validateStoryGraph } from '@/lib/story/validate';
import { sampleGraph } from '@/lib/story/walker';
import { node, story, link } from './_known';

/** A conversation whose hub line is returned to, so every line inside it is pointed at by another one. */
const hubTalk = () => story({
  nodes: [
    node('START', 'entry'), node('TALK', 'container'),
    node('HUB', 'event', { parent: 'TALK' }), node('ASK', 'event', { parent: 'TALK' }),
    node('NEXT'), node('E', 'ending'),
  ],
  edges: [link('START', 'TALK'), link('HUB', 'ASK'), link('ASK', 'HUB'), link('TALK', 'NEXT'), link('NEXT', 'E')],
  endings: ['E'],
});
const codes = (g: Parameters<typeof validateStoryGraph>[0]) => validateStoryGraph(g).map((f) => `${f.code}:${f.nodes.join('+')}`);

describe('a container is entered even when its first line is returned to', () => {
  it('a loop back to the first line does not make the lines unreachable', () => {
    expect(codes(hubTalk())).toEqual([]);
  });

  it('a line that repeats itself is still where the container starts', () => {
    const g = story({
      nodes: [node('START', 'entry'), node('TALK', 'container'), node('A', 'event', { parent: 'TALK' }), node('E', 'ending', { parent: 'TALK' })],
      edges: [link('START', 'TALK'), link('A', 'A'), link('A', 'E')],
      endings: ['E'],
    });
    expect(codes(g)).toEqual([]);
  });

  it('a template that points at a line does not take the line out of the story', () => {
    const g = story({
      nodes: [node('START', 'entry'), node('TALK', 'container'), node('TPL', 'template', { parent: 'TALK' }), node('A', 'event', { parent: 'TALK' }), node('E', 'ending')],
      edges: [link('START', 'TALK'), link('TPL', 'A'), link('A', 'E')],
      endings: ['E'],
    });
    expect(codes(g)).toEqual([]);
  });

  it('a loop nobody enters beside a real first line stays an orphan', () => {
    const g = story({
      nodes: [node('START', 'entry'), node('TALK', 'container'), node('A', 'event', { parent: 'TALK' }), node('X', 'event', { parent: 'TALK' }), node('Y', 'event', { parent: 'TALK' }), node('E', 'ending')],
      edges: [link('START', 'TALK'), link('A', 'E'), link('X', 'Y'), link('Y', 'X')],
      endings: ['E'],
    });
    expect(codes(g)).toContain('ORPHAN_NODE:X+Y');
  });

  it('the walk plays the lines and can leave from the one that returns to the start', () => {
    const r = sampleGraph(hubTalk(), { seed: 3, samples: 200 });
    expect(r.evidence.reach.HUB).toEqual({ uniform: 100 });
    expect(r.evidence.reach.ASK).toEqual({ uniform: 100 });
    expect(r.outcomes.uniform).toMatchObject({ endings: { E: 200 }, stalled: 0, truncated: 0 });
    expect(r.findings).toEqual([]);
  });
});
