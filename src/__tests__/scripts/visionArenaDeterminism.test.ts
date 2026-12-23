// @vitest-environment node
/** The determinism axis of the vision arenas: what counts as a repeat, and how many to run. */
import { describe, it, expect } from 'vitest';
import { determinismOf, parseRepeats } from '../../../scripts/vision-arena/determinism';

describe('determinismOf', () => {
  it('repeats that agree are stable, repeats that differ drift', () => {
    expect(determinismOf(['a', 'a', 'a'])).toEqual({ state: 'stable', answered: 3, variants: ['a'] });
    expect(determinismOf(['a', 'b', 'a'])).toEqual({ state: 'drift', answered: 3, variants: ['a', 'b'] });
  });

  it('calls that all failed are not a stable answer', () => {
    expect(determinismOf([null, null, null])).toEqual({ state: 'unmeasured', answered: 0, variants: [] });
  });

  it('one answer has nothing to agree with', () => {
    expect(determinismOf(['a']).state).toBe('unmeasured');
    expect(determinismOf(['a', null, null]).state).toBe('unmeasured');
  });

  it('a failed call is left out of the comparison, not counted as a different answer', () => {
    expect(determinismOf(['a', null, 'a']).state).toBe('stable');
  });
});

describe('parseRepeats', () => {
  it.each([['3', 3], ['1', 1]])('takes %s', (text, n) => expect(parseRepeats(text)).toBe(n));
  it.each(['abc', '0', '-1', '2.5', ''])('refuses "%s", which would run nothing', (text) => expect(parseRepeats(text)).toBeNull());
});
