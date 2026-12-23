/** The day and month a spending limit is counted in, as windows in an explicit zone (the limit is enforced in UTC). */

import { dayKey, monthKey, addDaysToKey, zoneDayStart } from '@/lib/analytics/report-window';
import type { BudgetPeriods } from '@/types/cli-spend';

/** The zone the budget guard enforces in: `cli_spend.recorded_at` UTC date prefixes. */
export const ENFORCED_BUDGET_ZONE = 'UTC';

/** First-day key of the month after month key `YYYY-MM`. */
function nextMonthFirstKey(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

/** The day and month containing `now`, cut at midnight of `zone`, zone echoed. */
export function budgetPeriods(now: Date, zone: string): BudgetPeriods {
  const today = dayKey(now, zone);
  const month = monthKey(now, zone);
  return {
    zone,
    day: { start: zoneDayStart(today, zone), end: zoneDayStart(addDaysToKey(today, 1), zone) },
    month: { start: zoneDayStart(`${month}-01`, zone), end: zoneDayStart(nextMonthFirstKey(month), zone) },
  };
}
