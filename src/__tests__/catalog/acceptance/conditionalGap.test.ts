import { describe, it, expect } from 'vitest';
import { entryFieldsRequiredWhen, fieldsRequiredWhen } from '@/lib/catalog/acceptance/conditionalCheckers';

// Every presence check reads "not in the reference" as unfilled. The two conditional ones did not.
const GAP = 'not in the reference';

describe('a conditional field that holds no value', () => {
  const one = fieldsRequiredWhen('effect', 'Effect', 'kind', ['dot'], ['tick', 'duration']);
  const many = entryFieldsRequiredWhen('rows', 'Rows', 'kind', ['check'], ['threshold']);

  it('is pending on an object, named', () => {
    const r = one({ effect: { kind: 'dot', tick: GAP, duration: 3 } });
    expect(r.status).toBe('pending');
    expect(r.reason).toContain('tick');
    expect(one({ effect: { kind: 'dot', tick: '', duration: 3 } }).status).toBe('pending');
  });

  it('is pending on a list entry, named', () => {
    const r = many({ rows: [{ kind: 'line' }, { kind: 'check', threshold: GAP }] });
    expect(r.status).toBe('pending');
    expect(r.reason).toContain('[1]');
  });

  it('a field that is missing altogether still fails, wherever it stands in the list', () => {
    expect(one({ effect: { kind: 'dot', tick: 1 } }).status).toBe('fail');
    expect(many({ rows: [{ kind: 'check', threshold: GAP }, { kind: 'check' }] }).status).toBe('fail');
  });

  it('a stated value passes, and an entry the rule does not select is left alone', () => {
    expect(one({ effect: { kind: 'dot', tick: 1, duration: 3 } }).status).toBe('pass');
    expect(many({ rows: [{ kind: 'line', threshold: GAP }] }).status).toBe('pass');
  });
});
