/** Skip-if-unchanged compares with the last commit that was BUILT. A cancelled cook built nothing. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({ status: 'cancelled' as 'cancelled' | 'failed', state: vi.fn() }));
vi.mock('@/lib/packaging/preflight-runner', () => ({ runFastPreflight: async () => ({ results: [], overall: 'pass' }) }));
vi.mock('@/lib/packaging/git-head', () => ({ getGitHead: async () => 'abc1234' }));
vi.mock('@/lib/packaging/cook-executor', () => ({
  cookExecutor: async function* () { yield { type: 'error', message: `cook ${m.status}`, status: m.status, t: 5 }; },
}));
vi.mock('@/lib/packaging/build-history-store', () => ({ insertBuild: () => ({ id: 1 }), lastGreenBaseline: () => null }));
vi.mock('@/lib/packaging/build-profiles-db', async () => {
  const { createDefaultProfile } = await import('@/lib/packaging/build-profiles');
  return { getProfiles: () => [{ ...createDefaultProfile('Win64', 'Shipping'), id: 'p' }], getProfile: () => null };
});
vi.mock('@/lib/packaging/build-schedule-store', () => ({
  isRunning: () => false, getSchedule: vi.fn(), getScheduleState: () => ({ lastCommit: null }), setScheduleState: m.state,
}));

import { startScheduledRun } from '@/lib/packaging/scheduled-build-runner';
import { DEFAULT_SCHEDULE } from '@/lib/packaging/build-scheduler';

async function night(project: string) {
  expect(startScheduledRun({ ...DEFAULT_SCHEDULE, enabled: true, projectPath: project, projectName: 'PoF', ueVersion: '5.8' }).ran).toBe(true);
  await vi.waitFor(() => expect(m.state).toHaveBeenCalled());
  return m.state.mock.calls[0][0];
}
beforeEach(() => m.state.mockClear());

describe('the commit a nightly run records as built', () => {
  it('is not moved by a cancelled cook, so the next night builds it', async () => {
    m.status = 'cancelled';
    const state = await night('C:/a');
    expect(state).toMatchObject({ lastOutcome: 'failed', lastReason: 'cook cancelled' });
    expect(state).not.toHaveProperty('lastCommit');
  });

  it('is moved by a cook that ran and failed', async () => {
    m.status = 'failed';
    expect(await night('C:/b')).toMatchObject({ lastCommit: 'abc1234' });
  });
});
