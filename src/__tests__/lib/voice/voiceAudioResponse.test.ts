/** Byte ranges on the voice audio route: a media element seeks and reads an Ogg's true length with them. */
import { describe, expect, it } from 'vitest';
import { parseRange } from '@/lib/voice/audioResponse';

describe('parseRange', () => {
  it('reads open, closed, suffix and out-of-file ranges', () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange('bytes=0-', 100)).toEqual({ start: 0, end: 99 });
    expect(parseRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 });
    expect(parseRange('bytes=90-500', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=20-10', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=0-1,5-6', 100)).toBeNull(); // multi-range: served whole
  });
});
