import { describe, expect, it } from 'vitest';
import { cellWord, dateWords, median, order, rank, runsWords, sayValue, scaleOf, secs } from '@/components/floor/combat/model';

describe('words and order of the Combat lab', () => {
  it('says the three things differently', () => {
    expect([cellWord(0.4), cellWord('alive'), cellWord(null)]).toEqual(['0.4', 'alive', '\u2013']);
    expect([sayValue(0.4, 30), sayValue('alive', 30), sayValue(null, 30)]).toEqual(['0.4 seconds', 'alive after 30 s', 'not measured']);
    expect(sayValue('alive', null)).toBe('still alive when the time ran out');
    expect([secs(0), secs(0.03), secs(12.34), secs(1234.4)]).toEqual(['0', '0.03', '12.3', '1,234']);
    // Two weapons that differ by half under a second do not read the same, and a number that is there is never 0.
    expect([secs(0.083), secs(0.117), secs(0.996), secs(1.04), secs(0.002)]).toEqual(['0.08', '0.12', '1', '1', '<0.01']);
  });

  it('takes alive as slower than any number, and not measured as always last', () => {
    const names = ['a', 'b', 'c', 'd'], values = [5, 'alive', null, 1] as const;
    const key = (i: number) => rank(values[i]);
    expect(order(names, 'fastest', key)).toEqual([3, 0, 1, 2]);
    expect(order(names, 'slowest', key)).toEqual([1, 0, 3, 2]);
    expect(order(['b', 'a'], 'name', () => null)).toEqual([1, 0]);
  });

  it('takes the middle value of the measured pairs', () => {
    expect(median([3, null, 1, 2])).toBe(2);
    expect(median([1, 'alive', 'alive'])).toBe(Number.POSITIVE_INFINITY);
    expect(median([null, null])).toBeNull();
  });

  it('shades by the numbers of the grid, longer darker', () => {
    const scale = scaleOf([[1, 2, 3, 4, 5], [6, 7, 8, 9, 10, 'alive', null]]);
    expect(scale.step(1)).toBe(1);
    expect(scale.step(10)).toBe(5);
    expect(scale.steps[0]).toEqual({ step: 1, from: 1, to: 3 });
  });

  it('never dates a test that has no date, and says who dates it', () => {
    expect(dateWords(null)).toBe('The date of this test is not recorded.');
    expect(dateWords({ iso: '2026-12-01T20:00:00.000Z', from: 'file' })).toBe('Run on 1 December 2026, as the result file says.');
    expect(dateWords({ iso: '2026-12-01T20:00:00.000Z', from: 'history' })).toContain('history');
    expect(runsWords({ runs: { least: 3, most: 5 }, middle: 'median' })).toBe('Each number is the middle one of 3 to 5 runs.');
    expect(runsWords({ runs: null, middle: null })).toContain('does not say');
  });
});
