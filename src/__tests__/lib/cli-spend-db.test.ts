import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@/lib/db', async () => {
  const { default: Database } = await import('better-sqlite3');
  const db = new Database(':memory:');
  return { getDb: () => db };
});

import { recordSpend, getSpendDashboard, getBudgetStatus, getRecentSpend, ensureCliSpendTables } from '@/lib/cli-spend-db';
import { getDb } from '@/lib/db';

describe('cli-spend-db', () => {
  beforeEach(() => {
    ensureCliSpendTables();
    getDb().exec('DELETE FROM cli_spend; DELETE FROM cli_spend_budget;');
  });

  it('starts empty', () => {
    const d = getSpendDashboard();
    expect(d.totalRuns).toBe(0);
    expect(d.totalCostUsd).toBe(0);
    expect(d.byModule).toEqual([]);
    expect(getRecentSpend()).toEqual([]);
  });

  it('records runs and aggregates totals + groups', () => {
    recordSpend({ moduleId: 'arpg-combat', taskType: 'module-scan', costUsd: 0.5, tokensIn: 100, tokensOut: 40 });
    recordSpend({ moduleId: 'arpg-combat', taskType: 'checklist', costUsd: 0.2, tokensIn: 50, tokensOut: 20 });
    recordSpend({ moduleId: 'animations', taskType: 'checklist', costUsd: 0.3, tokensIn: 30, tokensOut: 10, success: false });

    const d = getSpendDashboard();
    expect(d.totalRuns).toBe(3);
    expect(d.totalCostUsd).toBeCloseTo(1.0, 5);
    expect(d.totalTokensIn).toBe(180);
    expect(d.totalTokensOut).toBe(70);

    const combat = d.byModule.find((m) => m.key === 'arpg-combat');
    expect(combat?.runs).toBe(2);
    expect(combat?.costUsd).toBeCloseTo(0.7, 5);
    expect(combat?.successCount).toBe(2);

    const checklist = d.byTaskType.find((t) => t.key === 'checklist');
    expect(checklist?.runs).toBe(2);
    expect(checklist?.successCount).toBe(1); // one failed
    expect(checklist?.avgCostUsd).toBeCloseTo(0.25, 5);
  });

  describe('the turns of one Claude session', () => {
    /** The totals Claude Code 2.1.358 reported for a new run and the ones that resumed it (0.42 USD a request). */
    const turn = (total: number, resumed: boolean, saved = true, id = 's-1') =>
      recordSpend({ taskType: 'thought-part', costUsd: total, tokensIn: 1, tokensOut: 1, session: { id, resumed, saved } }).costUsd;

    it('each costs what it added, and together they cost what the session did', () => {
      expect(turn(0.42, false)).toBeCloseTo(0.42, 6);
      expect(turn(0.84, true)).toBeCloseTo(0.42, 6);
      expect(turn(5, false, true, 's-other')).toBeCloseTo(5, 6); // another session in between
      expect(turn(1.26, true)).toBeCloseTo(0.42, 6);
      expect(getSpendDashboard().totalCostUsd).toBeCloseTo(6.26, 6);
    });

    it('a stopped run is not in the total the next one starts from', () => {
      turn(1.68, false);
      expect(turn(2.94, true, false)).toBeCloseTo(1.26, 6); // stopped: the session still holds 1.68
      expect(turn(2.1, true)).toBeCloseTo(0.42, 6);
      expect(turn(2.52, true)).toBeCloseTo(0.42, 6);
    });

    it('a run without a cost, or a session that counts from zero again, takes nothing away', () => {
      turn(1, false);
      expect(turn(0, true)).toBe(0);
      expect(turn(0.3, true)).toBeCloseTo(0.3, 6);
    });
  });

  it('echoes the enforced UTC day/month windows on the budget status', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-09-10T12:00:00.000Z'));
      expect(getBudgetStatus().periods).toEqual({
        zone: 'UTC',
        day: { start: '2026-09-10T00:00:00.000Z', end: '2026-09-11T00:00:00.000Z' },
        month: { start: '2026-09-01T00:00:00.000Z', end: '2026-10-01T00:00:00.000Z' },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('persists and returns the run status (default completed)', () => {
    recordSpend({ moduleId: 'm', taskType: 'checklist', costUsd: 0.1, tokensIn: 1, tokensOut: 1 });
    recordSpend({ moduleId: 'm', taskType: 'checklist', costUsd: 0, tokensIn: 0, tokensOut: 0, status: 'aborted', success: false });
    const recent = getRecentSpend(2);
    expect(recent[0].status).toBe('aborted');
    expect(recent[1].status).toBe('completed');
  });

  it('returns recent runs newest-first', () => {
    recordSpend({ moduleId: 'a', taskType: 'checklist', costUsd: 0.1, tokensIn: 1, tokensOut: 1 });
    recordSpend({ moduleId: 'b', taskType: 'checklist', costUsd: 0.1, tokensIn: 1, tokensOut: 1 });
    const recent = getRecentSpend(5);
    expect(recent[0].moduleId).toBe('b');
    expect(recent[1].moduleId).toBe('a');
  });

  it('memoizes ensureCliSpendTables per Database instance so getSpendDashboard does not re-run DDL on every read', () => {
    const execSpy = vi.spyOn(getDb(), 'exec');
    try {
      getSpendDashboard();
      expect(execSpy).toHaveBeenCalledTimes(0);
    } finally {
      execSpy.mockRestore();
    }
  });
});
