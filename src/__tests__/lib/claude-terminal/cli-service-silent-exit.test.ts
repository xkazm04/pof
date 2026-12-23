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
import { startExecution, getExecution, getExecutionStatus } from '@/lib/claude-terminal/cli-service';
import { settleExecution } from '@/lib/claude-terminal/run-settle';

const TMP = makeTempDir('pof-cli-silent-');
afterAll(async () => { await waitForQuiet(TMP); });
beforeEach(() => { vi.clearAllMocks(); spawnMock.mockImplementation(() => fakeCliChild()); });

function start(): { id: string; proc: FakeCliChild } {
  const id = startExecution(TMP, 'p', undefined, undefined, { attribution: { taskType: 'checklist' } });
  return { id, proc: spawnMock.mock.results[spawnMock.mock.results.length - 1].value as FakeCliChild };
}

describe('a CLI that exits cleanly without a result still ends the run for everyone', () => {
  it('a silent clean exit emits one error event, is not a success, and leaves a spend row', async () => {
    const { id, proc } = start();
    const settling = settleExecution(id, { expect: 'end' });
    proc.emit('close', 0);
    const ex = getExecution(id)!;
    expect(ex.events.map((e) => e.type)).toEqual(['error']);
    expect(String(ex.events[0].data.message)).toMatch(/without a result/);
    expect(ex.status).toBe('error');
    expect(recordSpend).toHaveBeenCalledTimes(1);
    expect(recordSpend).toHaveBeenCalledWith(expect.objectContaining({ taskType: 'checklist', success: false }));
    expect(await settling).toMatchObject({ ok: false, error: { reason: 'no-result' } });
  });

  it('a run whose result is an error reads as failed, though the CLI exited cleanly', () => {
    const { id, proc } = start();
    proc.stdout.emit('data', Buffer.from(resultLine({ is_error: true })));
    proc.emit('close', 0);
    expect(getExecutionStatus(id)?.state).toBe('failed');
    const good = start();
    good.proc.stdout.emit('data', Buffer.from(resultLine()));
    expect(getExecutionStatus(good.id)?.state).toBe('running');
    good.proc.emit('close', 0);
    expect(getExecutionStatus(good.id)?.state).toBe('completed');
  });

  it('a quick run that said something but sent no result line ends with a result event', () => {
    const { id, proc } = start();
    proc.stdout.emit('data', Buffer.from(assistantLine('done')));
    proc.emit('close', 0);
    const ex = getExecution(id)!;
    expect(ex.events.map((e) => e.type)).toEqual(['text', 'result']);
    expect(ex.events[1].data.synthetic).toBe(true);
    expect(ex.status).toBe('completed');
    expect(recordSpend).toHaveBeenCalledTimes(1);
  });
});
