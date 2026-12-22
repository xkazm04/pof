/** Words and numbers the record pages print: times, dates, names and sizes. */
import { describe, expect, it } from 'vitest';
import { lengthWords } from '@/components/floor/l2/audio/words';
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
