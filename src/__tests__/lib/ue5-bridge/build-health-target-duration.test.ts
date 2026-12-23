/** The target ranking and the summary average the same builds: the successful ones. */
import { describe, it, expect } from 'vitest';
import { rankTargetsByDuration, summarizeBuilds, type HealthBuild } from '@/lib/ue5-bridge/build-health';

const mk = (n: number, status: HealthBuild['status'], durationMs: number): HealthBuild => ({
  buildId: `b${n}`, createdAt: `2026-12-01T10:0${n}:00Z`, targetName: 'Did', targetType: 'Editor',
  configuration: 'Development', platform: 'Win64', status, durationMs, errorCount: 0, warningCount: 0,
});

describe('rankTargetsByDuration', () => {
  it('a build that failed early does not make its target look fast', () => {
    const builds = [mk(1, 'success', 100_000), mk(2, 'failed', 2_000), mk(3, 'aborted', 900_000)];
    const [target] = rankTargetsByDuration(builds);
    expect(target).toMatchObject({ avgDurationMs: 100_000, maxDurationMs: 100_000, builds: 3, lastStatus: 'aborted' });
    expect(target.avgDurationMs).toBe(summarizeBuilds(builds).avgDurationMs);
  });
});
