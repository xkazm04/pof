/** The spend list is a time line: a day without a run is a day at 0, not a day that is missing. */
import { beforeEach, expect, it } from 'vitest';
import { getDb } from '@/lib/db';
import { getSpendDashboard, recordSpend } from '@/lib/cli-spend-db';

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString();
const spend = (costUsd: number, recordedAt: string) => {
  const { id } = recordSpend({ moduleId: 'arpg-combat', taskType: 'checklist', costUsd, tokensIn: 1, tokensOut: 1 });
  getDb().prepare('UPDATE cli_spend SET recorded_at = ? WHERE id = ?').run(recordedAt, id);
};

beforeEach(() => { getSpendDashboard(); getDb().prepare('DELETE FROM cli_spend').run(); });

it('lists every day from the first run of the last 30 days until today', () => {
  spend(9, daysAgo(45));
  spend(1, daysAgo(19));
  spend(2, daysAgo(0));
  const { daily } = getSpendDashboard();
  expect(daily).toHaveLength(20);
  expect(daily[0]).toMatchObject({ day: daysAgo(19).slice(0, 10), costUsd: 1, runs: 1 });
  expect(daily[1]).toEqual({ day: daysAgo(18).slice(0, 10), costUsd: 0, tokensIn: 0, tokensOut: 0, runs: 0 });
  expect(daily.at(-1)).toMatchObject({ day: daysAgo(0).slice(0, 10), costUsd: 2 });
});

it('lists nothing when nothing ran in the last 30 days', () => {
  spend(9, daysAgo(45));
  expect(getSpendDashboard().daily).toEqual([]);
});
