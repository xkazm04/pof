import { describe, expect, it } from 'vitest';
import { buildOrreryModel } from '@/lib/story/orrery/model';
import { validateStoryGraph } from '@/lib/story/validate';
import type { StoryGraph, StoryWrite } from '@/lib/story/types';
import { node, story, link, variable } from '../_known';

const count = (g: StoryGraph, id: string) => buildOrreryModel(g, 'k').audit.find((x) => x.id === id)!.items.length;
const findings = (g: StoryGraph, code: string) => validateStoryGraph(g).filter((f) => f.code === code).length;

const texts = (unit: 'words' | 'characters', perClass: Record<string, number>, text: string) => story({
  nodes: [node('START', 'entry'), node('A', 'event', { text }), node('E', 'ending')],
  edges: [link('START', 'A'), link('A', 'E')],
  endings: ['E'],
  extra: { budgets: { unit, basis: 'per node', perClass } },
});
const writes = (w: StoryWrite) => story({
  nodes: [node('START', 'entry'), node('A'), node('E', 'ending')],
  edges: [link('START', 'A', { writes: [w] }), link('A', 'E', { when: { var: 'v', op: '>=', value: 0 } })],
  endings: ['E'],
  variables: [variable({ name: 'v', type: 'int', writers: ['START'] })],
});

describe('the wheel measures text and writes with the same rules as the structural check', () => {
  it.each([
    ['a budget by node kind', texts('words', { event: 2 }, 'one two three'), 1],
    ['a budget in characters', texts('characters', { event: 5 }, 'abcdefgh'), 1],
    ['inside a budget in characters', texts('characters', { event: 20 }, 'a b c d e'), 0],
  ] as const)('%s', (_name, g, n) => {
    expect(findings(g, 'TEXT_BUDGET_EXCEEDED')).toBe(n);
    expect(count(g, 'budget')).toBe(n);
  });

  it.each([
    ['a cap above the range changes nothing', { var: 'v', op: 'min', value: 50 }, 0],
    ['a floor above the range forces it out', { var: 'v', op: 'max', value: 50 }, 1],
    ['a text into a number', { var: 'v', op: 'set', value: 'five' }, 1],
  ] as const)('%s', (_name, w, n) => {
    expect(findings(writes(w), 'VAR_DOMAIN_VIOLATION')).toBe(n);
    expect(count(writes(w), 'domain')).toBe(n);
  });
});
