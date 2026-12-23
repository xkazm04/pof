/** Build times leave the database as UTC instants (its stamps carry no zone). */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/db', async () => {
  const Database = (await import('better-sqlite3')).default;
  const db = new Database(':memory:');
  return { getDb: () => db };
});

import { getHealthBuilds } from '@/lib/ue5-bridge/build-health';
import { saveBuildToDb } from '@/lib/ue5-bridge/build-pipeline';
import { getDb } from '@/lib/db';

describe('getHealthBuilds', () => {
  it('createdAt is the UTC instant the row was written', () => {
    saveBuildToDb({
      buildId: 'b1', status: 'success', startedAt: '2026-12-01T01:59:00Z', completedAt: '2026-12-01T02:00:00Z',
      durationMs: 60_000, exitCode: 0, errorCount: 0, warningCount: 0, diagnostics: [], output: '',
    }, { projectPath: 'C:\\p', targetName: 'PoF', ueVersion: '5.8', platform: 'Win64', configuration: 'Development', targetType: 'Editor' });
    getDb().exec("UPDATE headless_builds SET created_at = '2026-12-01 02:00:00'");
    expect(getHealthBuilds('C:\\p')[0].createdAt).toBe('2026-12-01T02:00:00Z');
  });
});
