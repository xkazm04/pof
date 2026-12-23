import { describe, expect, it } from 'vitest';
import { sampleGraph } from '@/lib/story/walker';
import type { StoryEdge } from '@/lib/story/types';
import { node, story, link, variable } from './_known';

const rich = { var: 'coins', op: '>=' as const, value: 1 };
const gateStory = (out: StoryEdge[], coins: number) => story({
  nodes: [node('START', 'entry'), node('G', 'gate'), node('RICH'), node('POOR'), node('POOR2'), node('E', 'ending')],
  edges: [link('START', 'G'), ...out, link('RICH', 'E'), link('POOR', 'E'), link('POOR2', 'E')],
  endings: ['E'],
  variables: [variable({ name: 'coins', type: 'int', initial: coins })],
});
const when: StoryEdge = { id: 'guarded', from: 'G', to: 'RICH', kind: 'gate', when: rich };
const reach = (g: ReturnType<typeof gateStory>) => {
  const r = sampleGraph(g, { seed: 1, samples: 400 });
  return Object.fromEntries(['RICH', 'POOR', 'POOR2'].map((id) => [id, r.evidence.reach[id]?.uniform]));
};

describe("a gate's unguarded branch is its else", () => {
  it('the guarded branch wins when it holds, wherever the default is written', () => {
    expect(reach(gateStory([link('G', 'POOR'), when], 5))).toMatchObject({ RICH: 100, POOR: 0 });
    expect(reach(gateStory([when, link('G', 'POOR')], 5))).toMatchObject({ RICH: 100, POOR: 0 });
  });

  it('the default is taken when no guard holds', () => {
    expect(reach(gateStory([link('G', 'POOR'), when], 0))).toMatchObject({ RICH: 0, POOR: 100 });
  });

  it('several defaults are one-of: each is walked', () => {
    const r = reach(gateStory([link('G', 'POOR'), link('G', 'POOR2'), when], 0));
    expect(r.RICH).toBe(0);
    expect(r.POOR).toBeGreaterThan(30);
    expect(r.POOR2).toBeGreaterThan(30);
  });

  it('parallel defaults (mode all) start only when no guard holds', () => {
    const all = [link('G', 'POOR', { mode: 'all' }), link('G', 'POOR2', { mode: 'all' }), when];
    expect(reach(gateStory(all, 5))).toEqual({ RICH: 100, POOR: 0, POOR2: 0 });
    const r = reach(gateStory(all, 0));
    expect(r.RICH).toBe(0);
    expect(r.POOR! + r.POOR2!).toBeGreaterThan(100);
  });
});
