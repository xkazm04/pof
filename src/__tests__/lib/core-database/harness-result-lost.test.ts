/**
 * The row of a harness run is inserted at its start on a best-effort basis. When that insert failed,
 * the final result updated no row and nobody was told that the run has no history.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';
import { finalizeRun } from '@/lib/harness-runs-db';

afterEach(() => vi.restoreAllMocks());

it('a result with no run to belong to is reported', () => {
  const error = vi.spyOn(logger, 'error').mockImplementation(() => {});
  finalizeRun({
    runId: 'core-db-never-started', status: 'completed', endedAt: '2026-01-01T00:00:00.000Z',
    plan: null, progress: [], guide: null, cost: null,
  } as unknown as Parameters<typeof finalizeRun>[0]);
  expect(error.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('core-db-never-started'))).toHaveLength(1);
});
