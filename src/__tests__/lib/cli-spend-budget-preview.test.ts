import { describe, it, expect } from 'vitest';
import { budgetPeriods } from '@/lib/cli-spend/budgetPreview';

const SEPT = { start: '2026-09-01T00:00:00.000Z', end: '2026-10-01T00:00:00.000Z' };

describe('budgetPeriods (month keys from report-window, zone explicit)', () => {
  it('cuts the day and month at midnight of the given zone and echoes it', () => {
    expect(budgetPeriods(new Date('2026-09-10T12:00:00.000Z'), 'UTC')).toEqual({
      zone: 'UTC',
      day: { start: '2026-09-10T00:00:00.000Z', end: '2026-09-11T00:00:00.000Z' },
      month: SEPT,
    });
    expect(budgetPeriods(new Date('2026-12-31T23:30:00.000Z'), 'Europe/Prague').month).toEqual({
      start: '2026-12-31T23:00:00.000Z',
      end: '2027-01-31T23:00:00.000Z',
    });
  });
});
