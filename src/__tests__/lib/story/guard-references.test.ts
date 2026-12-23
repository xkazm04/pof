import { describe, expect, it } from 'vitest';
import { validateStoryGraph } from '@/lib/story/validate';
import { sampleGraph } from '@/lib/story/walker';
import type { Cond } from '@/lib/story/types';
import { node, story, link } from './_known';

const guarded = (when: Cond, definitions?: Record<string, Cond>) => story({
  nodes: [node('START', 'entry'), node('C', 'choice', { options: [{ id: 'yes' }, { id: 'no' }] }), node('A'), node('E', 'ending')],
  edges: [
    link('START', 'C'),
    { id: 'o1', from: 'C', to: 'A', kind: 'option', optionId: 'yes' },
    { id: 'o2', from: 'C', to: 'E', kind: 'option', optionId: 'no' },
    link('A', 'E', { when }),
  ],
  endings: ['E'],
  extra: definitions ? { definitions } : {},
});
const found = (g: ReturnType<typeof guarded>) => validateStoryGraph(g).map((f) => [f.code, f.nodes, f.detail] as const);

describe('a guard that names something missing is reported, not read as fine', () => {
  it.each<[string, Cond, string]>([
    ['a visited node', { visited: 'GONE' }, 'GONE'],
    ['a flag that is neither a node nor an option', { not: { flag: 'maybe' } }, 'maybe'],
    ['a definition', { all: [{ ref: 'isRich' }] }, 'isRich'],
  ])('%s', (_name, when, missing) => {
    const f = found(guarded(when));
    expect(f.map(([code]) => code)).toEqual(['DANGLING_EDGE']);
    expect(f[0][1]).toEqual(['A']);
    expect(f[0][2]).toContain(missing);
  });

  it('a definition that refers to itself is reported once, and the graph is not gradeable', () => {
    const g = guarded({ ref: 'a' }, { a: { not: { ref: 'b' } }, b: { ref: 'a' } });
    expect(found(g).map(([code]) => code)).toEqual(['DANGLING_EDGE']);
    expect(sampleGraph(g, { seed: 1, samples: 5 }).gradeable).toBe(false);
  });

  it('real names are clean: a node, an option, a definition used twice', () => {
    expect(found(guarded({ all: [{ visited: 'C' }, { flag: 'yes' }, { flag: 'A' }] }))).toEqual([]);
    const twice = guarded({ all: [{ ref: 'saw' }, { ref: 'saw' }] }, { saw: { visited: 'C' } });
    expect(found(twice)).toEqual([]);
    expect(sampleGraph(twice, { seed: 1, samples: 5 }).gradeable).toBe(true);
  });
});
