/** Slow-build and error alerts compare a build only with earlier builds of its own lane. */
import { describe, it, expect } from 'vitest';
import { detectRegressions, type HealthBuild } from '@/lib/ue5-bridge/build-health';

const mk = (n: number, o: Partial<HealthBuild> = {}): HealthBuild => ({
  buildId: `b${n}`, createdAt: `2026-12-01T10:0${n}:00Z`, targetName: 'Did', targetType: 'Editor',
  configuration: 'Development', platform: 'Win64', status: 'success', durationMs: 60_000, errorCount: 0, warningCount: 0, ...o,
});
const editor = [mk(1), mk(2), mk(3)];

describe('detectRegressions per lane', () => {
  it('a first Shipping build after quick Editor builds is not a slowdown', () => {
    expect(detectRegressions([...editor, mk(4, { targetType: 'Game', configuration: 'Shipping', durationMs: 600_000, errorCount: 9 })])).toEqual([]);
  });

  it('still flags the same lane, naming it, with other lanes built in between', () => {
    const alerts = detectRegressions([...editor, mk(4, { configuration: 'Shipping', durationMs: 600_000 }), mk(5, { durationMs: 120_000 })]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ kind: 'duration', baseline: 60_000, deltaPct: 100 });
    expect(alerts[0].message).toContain('DidEditor Development Win64');
  });
});
