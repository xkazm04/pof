import { describe, it, expect } from 'vitest';
import { runSimulation } from '@/lib/economy/simulation-engine';
import { DEFAULT_CONFIG } from '@/lib/economy/definitions';

/** The rate is gold so far over hours played so far; the metric at index h covers h + 1 hours. */
describe('economy hourly rates', () => {
  const run = runSimulation(DEFAULT_CONFIG);

  it('the last rate times the hours played is the gold the agents earned and spent', () => {
    const last = run.metrics[run.metrics.length - 1];
    const earned = run.finalSnapshots.reduce((s, a) => s + a.totalGoldEarned, 0);
    const spent = run.finalSnapshots.reduce((s, a) => s + a.totalGoldSpent, 0);
    expect(last.hour).toBe(DEFAULT_CONFIG.maxPlayHours - 1);
    expect(last.inflowPerHour).toBe(Math.round(earned / DEFAULT_CONFIG.maxPlayHours));
    expect(last.outflowPerHour).toBe(Math.round(spent / DEFAULT_CONFIG.maxPlayHours));
  });

  it('the second hour does not read as a jump that raises the inflation alarm', () => {
    const [first, second] = run.metrics;
    expect(second.inflowPerHour).toBeLessThan(first.inflowPerHour * 1.5);
    expect(run.alerts.filter((a) => a.type === 'inflation' && a.hour === 1 && a.severity === 'critical')).toEqual([]);
  });
});
