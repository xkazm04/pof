import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTempDir, waitForQuiet } from '../../helpers/temp-dirs';
import { fakeCliChild, assistantLine, resultLine, type FakeCliChild } from '../../helpers/fake-cli-child';

const { spawnMock, killSpy, recordSpend } = vi.hoisted(() => ({ spawnMock: vi.fn(), killSpy: vi.fn(), recordSpend: vi.fn() }));
vi.mock('@/lib/process-tree-kill', () => ({ killProcessTree: (p: unknown) => killSpy(p) }));
vi.mock('@/lib/cli-spend-db', () => ({ recordSpend: (r: unknown) => recordSpend(r) }));
vi.mock('child_process', () => {
  const spawn = (...a: unknown[]) => spawnMock(...a);
  return { spawn, default: { spawn } };
});

import { afterAll } from 'vitest';
import { startExecution, abortExecution, getExecution, getExecutionStatus } from '@/lib/claude-terminal/cli-service';

const TMP = makeTempDir('pof-cli-stop-');
afterAll(async () => { await waitForQuiet(TMP); });
beforeEach(() => { vi.clearAllMocks(); spawnMock.mockImplementation(() => fakeCliChild()); });

function start(): { id: string; proc: FakeCliChild } {
  const id = startExecution(TMP, 'p');
  return { id, proc: spawnMock.mock.results[spawnMock.mock.results.length - 1].value as FakeCliChild };
}

describe('abortExecution: only a live run is stopped, and it stays stopped', () => {
  it('a run that already finished is left alone: no kill on its old PID, still completed', () => {
    const { id, proc } = start();
    proc.stdout.emit('data', Buffer.from(assistantLine('ok') + resultLine()));
    proc.emit('close', 0);
    expect(abortExecution(id)).toBe(false);
    expect(killSpy).not.toHaveBeenCalled();
    expect(getExecution(id)).toMatchObject({ status: 'completed' });
    expect(getExecution(id)!.aborted).toBeUndefined();
  });

  it('a stopped run still reads as stopped after its process closes, and can be stopped only once', () => {
    const { id, proc } = start();
    expect(abortExecution(id)).toBe(true);
    proc.emit('close', 1);
    expect(getExecution(id)!.status).toBe('aborted');
    expect(getExecutionStatus(id)!.state).toBe('failed');
    expect(recordSpend).toHaveBeenCalledWith(expect.objectContaining({ status: 'aborted' }));
    expect(abortExecution(id)).toBe(false);
    expect(killSpy).toHaveBeenCalledTimes(1);
  });
});
