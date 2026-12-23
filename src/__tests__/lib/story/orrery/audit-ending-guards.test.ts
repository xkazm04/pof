import { describe, expect, it } from 'vitest';
import { buildOrreryModel } from '@/lib/story/orrery/model';
import type { Cond, StoryVariable } from '@/lib/story/types';
import { node, story, link, variable } from '../_known';

const endingItems = (when: Cond, v: StoryVariable) => {
  const g = story({ nodes: [node('START', 'entry'), node('E', 'ending')], edges: [link('START', 'E')], endings: [{ node: 'E', when }], variables: [v] });
  return (buildOrreryModel(g, 'k').audit.find((x) => x.id === 'ending')?.items ?? []).map((it) => it.text);
};
const health = variable({ name: 'health', type: 'int' });

describe('an ending is called unreachable only when its guard really cannot hold', () => {
  it('a value another system owns can change without a write in the story', () => {
    expect(endingItems({ var: 'health', op: '>=', value: 5 }, { ...health, external: true })).toEqual([]);
  });

  it('a list guard that already holds is fine, whatever else the list names', () => {
    const side = variable({ name: 'side', type: 'enum', domain: { values: ['ash', 'tide'] }, initial: 'ash' });
    expect(endingItems({ var: 'side', op: 'in', value: ['ash', 'smoke'] }, side)).toEqual([]);
  });

  it('a value nothing writes and that does not hold at the start is still reported', () => {
    expect(endingItems({ var: 'health', op: '>=', value: 5 }, health)).toHaveLength(1);
  });

  it('a compound guard no state can satisfy is reported too', () => {
    const both: Cond = { all: [{ var: 'health', op: '>', value: 8 }, { var: 'health', op: '<', value: 3 }] };
    expect(endingItems(both, { ...health, external: true })).toHaveLength(1);
  });
});
