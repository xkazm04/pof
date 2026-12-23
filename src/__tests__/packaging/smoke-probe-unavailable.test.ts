/** "The process list could not be read" is not "the game is not running". */
import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';

const exec = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (orig) => ({ ...(await orig<object>()), execFileSync: exec }));

import { runSmokeTest, type SmokeTestOptions } from '@/lib/packaging/smoke-test';
import { runScheduledBuild, type ScheduledRunDeps } from '@/lib/packaging/scheduled-build-runner';
import { createDefaultProfile } from '@/lib/packaging/build-profiles';

const opts = (): SmokeTestOptions => ({
  bootstrapExe: 'C:\\Stage\\PoF.exe', gameImage: 'PoF.exe', sleep: async () => {},
  spawnFn: (() => Object.assign(new EventEmitter(), { pid: 77 })) as unknown as SmokeTestOptions['spawnFn'],
});

describe('a smoke test that cannot read the process list', () => {
  it('gives no verdict, and still ends what it started', async () => {
    exec.mockImplementation((cmd: string) => { if (cmd === 'powershell.exe') throw new Error('spawnSync powershell.exe ENOENT'); });
    const out = await runSmokeTest(opts()).then((r) => r.status, (e: Error) => e.message);
    expect(out).toMatch(/process list could not be read/);
    expect(exec.mock.calls.some(([cmd, args]) => cmd === 'taskkill' && args.includes('77'))).toBe(true);
  });

  it('leaves the nightly build recorded green, with a note that it was not smoke-tested', async () => {
    const insertBuild = vi.fn((_row: unknown) => ({ id: 9 }));
    const deps = {
      getHead: async () => 'new', runPreflight: async () => ({ overall: 'pass', results: [] }),
      runCook: async () => ({ status: 'success', exePath: 'C:\\Stage\\PoF.exe', durationMs: 10, sizeBytes: 5 }),
      measureSize: async () => 5, runSmoke: async () => { throw new Error('the process list could not be read (ENOENT)'); },
      lastGreenBaseline: () => null, evaluateBuildSize: () => null, nextVersion: () => '0.1.1', insertBuild, now: () => 0,
    } as unknown as ScheduledRunDeps;
    const profile = { ...createDefaultProfile('Win64', 'Shipping'), id: 'p', createdAt: '', updatedAt: '' };
    const run = await runScheduledBuild({ profile, projectPath: 'C:\\P', projectName: 'PoF', ueVersion: '5.8', lastBuiltCommit: null, skipIfUnchanged: true }, deps)
      .catch((e: Error) => ({ status: `threw ${e.message}`, reason: '' }));
    expect(run).toMatchObject({ status: 'success', reason: expect.stringContaining('not smoke-tested') });
    expect(insertBuild).toHaveBeenCalledWith(expect.objectContaining({ status: 'success', notes: expect.stringContaining('smoke-test: not run') }));
  });
});
