/** Words and numbers the record pages print: times, dates, names and sizes. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lengthWords } from '@/components/floor/l2/audio/words';
import { longDate } from '@/components/floor/l2/dimension/words';
import { clockText } from '@/components/floor/l2/pipeline/layout';
import { clock } from '@/components/floor/media/format';

describe('a length in minutes', () => {
  it('never shows sixty seconds, and is the time the player shows for the same file', () => {
    for (const t of [59.96, 60, 84.6, 119.6, 179.5, 3599.9]) {
      expect(lengthWords(t)).toBe(clock(Math.max(60, t)));
      expect(clockText(t, 300)).toBe(clock(t));
    }
    expect([lengthWords(0.8), lengthWords(19.64), lengthWords(59.9)]).toEqual(['0.8 s', '19.6 s', '59.9 s']);
    expect(lengthWords(119.6)).toBe('1:59');
  });
});

describe('the date of a decision', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('takes the year of the day it prints, on both sides of New Year', () => {
    vi.stubEnv('TZ', 'Europe/Prague');
    expect(longDate('2025-12-31T23:30:00Z')).toBe('1 Jan 2026');
    expect(longDate('2025-12-31 23:30:00')).toBe('1 Jan 2026');
    vi.stubEnv('TZ', 'America/New_York');
    expect(longDate('2026-01-01T02:00:00Z')).toBe('31 Dec 2025');
    expect([longDate(undefined), longDate('soon')]).toEqual(['', '']);
  });
});
