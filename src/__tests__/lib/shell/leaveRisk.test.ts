import { describe, it, expect } from 'vitest';
import { leaveRisk } from '@/lib/shell/leaveRisk';
import { IN_FLIGHT_PHASES, type OneShotPhase } from '@/stores/oneShotJobStore';

const ALL_PHASES: readonly OneShotPhase[] = [
  'idle', 'analyzing', 'analyzed', 'proposing', 'refining', 'awaitingRun', 'running', 'completed', 'failed',
];

describe('leaveRisk — what leaving would interrupt', () => {
  it('exactly the store\'s exported in-flight phases are one-shot reasons (imported, not restated)', () => {
    expect([...IN_FLIGHT_PHASES]).toEqual(['analyzing', 'proposing', 'refining', 'awaitingRun', 'running']);
    for (const p of ALL_PHASES) {
      const reasons = leaveRisk({ oneShotPhase: p });
      if (IN_FLIGHT_PHASES.includes(p)) {
        expect(reasons).toHaveLength(1);
        expect(reasons[0].source).toBe('one-shot');
      } else {
        expect(reasons).toEqual([]);
      }
    }
  });

  it('[guard] a running CLI session is still a reason naming its terminal', () => {
    const reasons = leaveRisk({ sessions: { t1: { isRunning: true, label: 'Terminal 1' } } });
    expect(reasons).toHaveLength(1);
    expect(reasons[0].source).toBe('cli-session');
    expect(`${reasons[0].what} ${reasons[0].where}`).toContain('Terminal 1');
    expect(leaveRisk({ sessions: { t1: { isRunning: false, label: 'Terminal 1' } } })).toEqual([]);
  });
});
