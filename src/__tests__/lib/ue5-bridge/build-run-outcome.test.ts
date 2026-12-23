/** What executeBuild records about a build that did not end the ordinary way. UBT is mocked. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
import type { BuildRequest } from '@/types/ue5-bridge';

const REQUEST: BuildRequest = {
  projectPath: 'C:\\proj', targetName: 'PoF', ueVersion: '5.8',
  platform: 'Win64', configuration: 'Development', targetType: 'Editor',
};

type Proc = EventEmitter & { pid?: number; stdout: EventEmitter; stderr: EventEmitter };
function fakeProc(pid?: number): Proc {
  const proc = new EventEmitter() as Proc;
  proc.pid = pid;
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  spawnMock.mockReturnValue(proc);
  return proc;
}
const stored = (id: string) => getBuildHistory(REQUEST.projectPath, 50).find((b) => b.buildId === id);

beforeEach(() => { spawnMock.mockReset(); killMock.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

describe('executeBuild: a build that could not start', () => {
  it('keeps the spawn error when close follows it, as Node emits it', async () => {
    const proc = fakeProc();
    const run = executeBuild(REQUEST, { buildId: 'b-nospawn' });
    proc.emit('error', new Error('spawn ENOENT'));
    proc.emit('close', -4058);
    await run;
    expect(stored('b-nospawn')?.output).toContain('Failed to spawn UBT process: spawn ENOENT');
    expect(stored('b-nospawn')?.errorCount).toBe(1);
  });

  it('an error on a build that did start does not end it', async () => {
    const proc = fakeProc(42);
    const run = executeBuild(REQUEST, { buildId: 'b-killfail' });
    proc.emit('error', new Error('kill EPERM'));
    proc.emit('close', 0);
    expect((await run).status).toBe('success');
  });
});
