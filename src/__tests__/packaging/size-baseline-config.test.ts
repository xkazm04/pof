/** Growth is measured against the last green build of the same configuration. */
import { describe, it, expect, beforeEach } from 'vitest';
import { getDb } from '@/lib/db';
import { insertBuild } from '@/lib/packaging/build-history-store';
import { finalizeCook } from '@/lib/packaging/finalize-build';
import { defaultRunnerDeps } from '@/lib/packaging/scheduled-build-runner';

const GB = 1024 ** 3;
const PROJECT = 'C:/size-baseline';
let minute = 0;

function built(config: string, status: 'success' | 'failed', sizeBytes: number | null): number {
  const { id } = insertBuild({ projectId: PROJECT, platform: 'Win64', config, status, sizeBytes });
  minute += 1;
  getDb().prepare('UPDATE build_history SET created_at = ? WHERE id = ?').run(new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(), id);
  return id;
}
const finish = (config: string, sizeBytes: number) => finalizeCook(
  { kind: 'done', exePath: 'C:/out/PoF.exe', durationMs: 1, sizeBytes }, { projectPath: PROJECT, platform: 'Win64', config }, defaultRunnerDeps());

beforeEach(() => { minute = 0; getDb().prepare('DELETE FROM build_history').run(); });

describe('the size baseline', () => {
  it('is not a build of another configuration', () => {
    const shipping = built('Shipping', 'success', 1 * GB);
    built('Development', 'success', 3 * GB);
    expect(finish('Shipping', 1.5 * GB)).toMatchObject({ baseline: { buildId: shipping }, regression: { note: expect.stringContaining(`#${shipping}`) } });
  });

  it('does not report growth when only the configuration changed', () => {
    built('Shipping', 'success', 1 * GB);
    expect(finish('Development', 1.5 * GB)).toMatchObject({ baseline: null, regression: null });
  });

  it('is found behind a long run of failed builds', () => {
    const green = built('Shipping', 'success', 1 * GB);
    for (let i = 0; i < 55; i++) built('Shipping', 'failed', null);
    expect(finish('Shipping', 1 * GB).baseline?.buildId).toBe(green);
  });
});
