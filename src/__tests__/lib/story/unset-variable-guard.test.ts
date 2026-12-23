import { describe, expect, it } from 'vitest';
import { guardSatisfiability } from '@/lib/story/satisfiability';
import { sampleGraph } from '@/lib/story/walker';
import type { Cond, StoryVariable } from '@/lib/story/types';
import { node, story, link, variable } from './_known';

const undecided = variable({ name: 'side', type: 'enum', domain: { values: ['ash', 'tide'] }, initial: null, requiresWrite: true });
const count = variable({ name: 'n', type: 'int', initial: null, requiresWrite: true });
const sat = (v: StoryVariable, cond: Cond) => guardSatisfiability(cond, { variables: new Map([[v.name, v]]), setVars: new Set() });

describe('"not yet decided" is a value a guard can ask about', () => {
  it('a guard on the unset value is satisfiable while the variable starts unset', () => {
    expect(sat(undecided, { var: 'side', op: '==', value: null })).toBe('sat');
    expect(sat(undecided, { not: { var: 'side', op: 'in', value: ['ash', 'tide'] } })).toBe('sat');
    expect(sat(count, { var: 'n', op: '==', value: null })).toBe('sat');
  });

  it('a variable that starts decided never holds the unset value', () => {
    expect(sat({ ...undecided, initial: 'ash' }, { var: 'side', op: '==', value: null })).toBe('unsat');
    expect(sat({ ...count, initial: 0 }, { var: 'n', op: '==', value: null })).toBe('unsat');
  });

  it('unset satisfies no bound and no value', () => {
    expect(sat(count, { all: [{ var: 'n', op: '==', value: null }, { var: 'n', op: '>=', value: 0 }] })).toBe('unsat');
    expect(sat(undecided, { all: [{ var: 'side', op: '==', value: null }, { var: 'side', op: '==', value: 'ash' }] })).toBe('unsat');
  });

  it('the walk does not call a guard impossible that it just walked through', () => {
    const g = story({
      nodes: [node('START', 'entry'), node('E', 'ending')],
      edges: [link('START', 'E', { when: { var: 'side', op: '==', value: null } })],
      endings: ['E'],
      variables: [undecided],
    });
    const r = sampleGraph(g, { seed: 1, samples: 10 });
    expect(r.outcomes.uniform.endings).toEqual({ E: 10 });
    expect(r.findings).toEqual([]);
  });
});
