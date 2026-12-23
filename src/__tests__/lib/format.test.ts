import { describe, it, expect } from 'vitest';
import { formatDuration } from '@/lib/format';

describe('formatDuration', () => {
  it('formats sub-second durations in milliseconds', () => {
    expect(formatDuration(500)).toBe('500ms');
    expect(formatDuration(999)).toBe('999ms');
    expect(formatDuration(123.456)).toBe('123ms');
    expect(formatDuration(999.7)).toBe('1.0s');
  });

  it('formats sub-minute durations in seconds to one decimal', () => {
    expect(formatDuration(1000)).toBe('1.0s');
    expect(formatDuration(1500)).toBe('1.5s');
  });

  it('formats minute-plus (sub-hour) durations as "Xm Ys"', () => {
    expect(formatDuration(60000)).toBe('1m 0s');
    expect(formatDuration(90000)).toBe('1m 30s');
    expect(formatDuration(3_599_000)).toBe('59m 59s');
  });

  it('rolls up to "Xh Ym" once a duration reaches an hour', () => {
    expect(formatDuration(3_600_000)).toBe('1h 0m');
    expect(formatDuration(3_661_000)).toBe('1h 1m');
    expect(formatDuration(90_000_000)).toBe('25h 0m'); // 25h "time invested" total
  });

  it('carries into the next unit at boundaries instead of printing 60', () => {
    expect(formatDuration(59_960)).toBe('1m 0s');
    expect(formatDuration(119_600)).toBe('2m 0s');
    expect(formatDuration(3_599_600)).toBe('1h 0m');
    expect(formatDuration(7_199_000)).toBe('2h 0m');
  });
});
