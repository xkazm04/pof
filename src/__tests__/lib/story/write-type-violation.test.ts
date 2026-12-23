import { describe, expect, it } from 'vitest';
import { domainViolation } from '@/lib/story/variables';
import { variable } from './_known';

const flag = variable({ name: 'v', type: 'bool' });
const mood = variable({ name: 'v', type: 'enum', domain: { values: ['cold', 'warm'] }, initial: 'cold' });
const note = variable({ name: 'v', type: 'string', domain: {}, initial: '' });
const count = variable({ name: 'v', type: 'int' });
const steps = variable({ name: 'v', type: 'int', domain: { values: [0, 5, 10] } });

describe('a write the walker would refuse is a structural finding too', () => {
  it.each([
    ['arithmetic on a yes/no', flag, 'add', 1],
    ['arithmetic on a named value', mood, 'sub', 1],
    ['a cap on a named value', mood, 'min', 1],
    ['a cap that is not a number', count, 'max', 'five'],
    ['a fraction added to a whole number', count, 'add', 0.5],
    ['a number in a text', note, 'set', 5],
    ['a step no pair of listed values is apart', steps, 'add', 3],
  ] as const)('%s', (_name, v, op, value) => {
    expect(domainViolation({ var: 'v', op, value }, v)).not.toBeNull();
  });

  it.each([
    ['a step between listed values', steps, 'add', 5],
    ['a whole step', count, 'add', 2],
    ['a cap inside the range', count, 'min', 4],
    ['a text', note, 'set', 'hello'],
    ['a value of a text list', note, 'push', 'hello'],
  ] as const)('accepts %s', (_name, v, op, value) => {
    expect(domainViolation({ var: 'v', op, value }, v)).toBeNull();
  });
});
