import { describe, it, expect, vi } from 'vitest';

// The build ledger (headless_builds) is real, on an in-memory DB.
vi.mock('@/lib/db', async () => {
  const Database = (await import('better-sqlite3')).default;
  const db = new Database(':memory:');
  return { getDb: () => db };
});

// The queue's executor is the UBT spawn — mocked so a progress line can be driven by hand.
const { executeBuildMock } = vi.hoisted(() => ({ executeBuildMock: vi.fn() }));
vi.mock('@/lib/ue5-bridge/build-pipeline', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ue5-bridge/build-pipeline')>()),
  executeBuild: executeBuildMock,
  generateBuildId: () => 'build-q-1',
}));

import * as buildRun from '@/lib/ue5-bridge/build-run';
import { buildQueue } from '@/lib/ue5-bridge/build-queue';
import type { BuildOptions, BuildResult } from '@/types/ue5-bridge';

describe('build queue progress (case 5)', () => {
  it("keeps the running item's latest [N/M] progress readable through getStatus", async () => {
    let release: (r: BuildResult) => void = () => {};
    executeBuildMock.mockImplementation((_req: unknown, opts: BuildOptions) => {
      opts.onProgress?.('[3/42] Compile A.cpp', 7);
      return new Promise<BuildResult>((res) => { release = res; });
    });

    const id = buildQueue.enqueue({
      projectPath: 'C:\\Proj', targetName: 'Did', ueVersion: '5.8.0',
      platform: 'Win64', configuration: 'Development', targetType: 'Editor',
    });

    expect(buildQueue.getStatus(id)?.progress).toEqual({ message: '[3/42] Compile A.cpp', percent: 7 });
    expect(buildQueue.getQueue()[0].progress).toEqual({ message: '[3/42] Compile A.cpp', percent: 7 });

    release({
      buildId: id, status: 'success', startedAt: '', completedAt: '', durationMs: 1, exitCode: 0,
      errorCount: 0, warningCount: 0, diagnostics: [], output: '',
    });
    await vi.waitFor(() => expect(buildQueue.getStatus(id)).toBeNull());
  });
});

describe('the check on a build request', () => {
  it('refuses what would leave the target name or the project folder, and nothing else', () => {
    expect(buildRun.validateBuildTarget('Did_2', 'C:\\Unreal Projects\\Did')).toBeNull();
    for (const name of ['My Game', 'a;b', '', 'a.b', '../a']) expect(buildRun.validateBuildTarget(name, 'C:\\Proj'), name).toMatch(/targetName/);
    expect(buildRun.validateBuildTarget('Did', 'C:\\Proj\\..\\Other')).toMatch(/projectPath/);
  });

  it('is all this module holds: the page that followed a run from the browser is gone', () => {
    expect(Object.keys(buildRun)).toEqual(['validateBuildTarget']);
  });
});
