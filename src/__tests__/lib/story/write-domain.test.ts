import { describe, expect, it } from 'vitest';
import { applyWrites, type DomainLog, type VarState } from '@/lib/story/walker-state';
import type { StoryVariable, StoryWrite } from '@/lib/story/types';
import { variable } from './_known';

const apply = (v: StoryVariable, start: unknown, w: StoryWrite) => {
  const state: VarState = { [v.name]: start };
  const log: DomainLog = new Map();
  applyWrites(state, [w], 'e', new Map([[v.name, v]]), log);
  return { value: state[v.name], events: [...log.values()].map((e) => e.kind) };
};
const steps = variable({ name: 'v', type: 'int', domain: { values: [0, 5, 10] } });
const whole = variable({ name: 'v', type: 'int' });

describe('the walker never leaves a declared domain', () => {
  it('a number outside the declared list is rejected and recorded', () => {
    expect(apply(steps, 0, { var: 'v', op: 'add', value: 1 })).toEqual({ value: 0, events: ['rejected'] });
    expect(apply(steps, 0, { var: 'v', op: 'set', value: 7 })).toEqual({ value: 0, events: ['rejected'] });
    expect(apply(steps, 0, { var: 'v', op: 'add', value: 5 })).toEqual({ value: 5, events: [] });
  });

  it('a whole-number variable never holds a fraction', () => {
    expect(apply(whole, 1, { var: 'v', op: 'add', value: 0.5 })).toEqual({ value: 1, events: ['rejected'] });
    expect(apply(variable({ name: 'v', type: 'float' }), 1, { var: 'v', op: 'add', value: 0.5 })).toEqual({ value: 1.5, events: [] });
  });
});
