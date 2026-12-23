/** A build stopped by the time limit says so in its stored log. UBT is mocked. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { EventEmitter } from 'events';

vi.mock('@/lib/db', async () => {
  const Database = (await import('better-sqlite3')).default;
  const db = new Database(':memory:');
  return { getDb: () => db };
});
const { spawnMock, killMock } = vi.hoisted(() => ({ spawnMock: vi.fn(), killMock: vi.fn() }));
vi.mock('child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('child_process')>();
  return { ...actual, default: { ...actual }, spawn: spawnMock };
});
vi.mock('@/lib/process-tree-kill', () => ({ killProcessTree: killMock }));

import { executeBuild, getBuildHistory } from '@/lib/ue5-bridge/build-pipeline';
import { UI_TIMEOUTS } from '@/lib/constants';

afterEach(() => { vi.useRealTimers(); });

describe('executeBuild at the time limit', () => {
  it('stops the build and names the limit', async () => {
    vi.useFakeTimers();
    const proc = Object.assign(new EventEmitter(), { pid: 7, stdout: new EventEmitter(), stderr: new EventEmitter() });
    spawnMock.mockReturnValue(proc);
    const run = executeBuild({
      projectPath: 'C:\\proj', targetName: 'PoF', ueVersion: '5.8', platform: 'Win64', configuration: 'Development', targetType: 'Editor',
    }, { buildId: 'b-slow' });
    proc.stdout.emit('data', Buffer.from('[3/42] Compile A.cpp'));
    vi.advanceTimersByTime(UI_TIMEOUTS.buildProcessTimeout);
    expect(killMock).toHaveBeenCalledTimes(1);
    proc.emit('close', 1);
    expect((await run).status).toBe('failed');
    const [stored] = getBuildHistory('C:\\proj');
    expect(stored.output).toMatch(/^\[3\/42\] Compile A\.cpp\nBuild stopped by the app: it was still running after \d+ minutes/);
  });
});
