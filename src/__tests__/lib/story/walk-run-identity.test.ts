import { describe, expect, it } from 'vitest';
import { sampleGraph } from '@/lib/story/walker';
import type { StoryEdge, WalkerOptions } from '@/lib/story/types';
import { link, node, story } from './_known';

const option = (id: string, to: string): StoryEdge => ({ id: `C:${id}`, from: 'C', to, kind: 'option', optionId: id });
const g = story({
  nodes: [node('START', 'entry'), node('C', 'choice'), node('A'), node('B'), node('E', 'ending')],
  edges: [link('START', 'C'), option('go', 'A'), option('stay', 'B'), link('A', 'E'), link('B', 'E')],
  endings: ['E'],
});
const run = (opts: Partial<WalkerOptions>) => sampleGraph(g, { seed: 1, samples: 10, ...opts }).evidence.runs[0];
const weighted = (go: number, stay: number) => ({ cohorts: [{ id: 'bold', policy: 'weighted' as const, weights: { go, stay } }] });

describe('a walk run says which walk it was', () => {
  it('two walks of different sizes are two runs', () => {
    expect(run({ samples: 10 }).runId).not.toBe(run({ samples: 20 }).runId);
  });

  it('two walks with different weights carry different settings', () => {
    expect(run(weighted(9, 1)).config).not.toBe(run(weighted(1, 9)).config);
  });

  it('the same walk is the same run, whatever order its weights are written in', () => {
    const swapped = { cohorts: [{ id: 'bold', policy: 'weighted' as const, weights: { stay: 1, go: 9 } }] };
    expect(run(swapped)).toEqual(run(weighted(9, 1)));
  });

  it('a walk without weights keeps its plain settings', () => {
    expect(run({}).config).toBe('uniform=uniform');
  });
});
