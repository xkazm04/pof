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
import { startExecution, getExecution } from '@/lib/claude-terminal/cli-service';

const TMP = makeTempDir('pof-cli-silent-');
afterAll(async () => { await waitForQuiet(TMP); });
beforeEach(() => { vi.clearAllMocks(); spawnMock.mockImplementation(() => fakeCliChild()); });

function start(): { id: string; proc: FakeCliChild } {
  const id = startExecution(TMP, 'p', undefined, undefined, { attribution: { taskType: 'checklist' } });
  return { id, proc: spawnMock.mock.results[spawnMock.mock.results.length - 1].value as FakeCliChild };
}

describe('a CLI that exits cleanly without a result still ends the run for everyone', () => {
  it('a silent clean exit emits one error event, is not a success, and leaves a spend row', () => {
    const { id, proc } = start();
    proc.emit('close', 0);
    const ex = getExecution(id)!;
    expect(ex.events.map((e) => e.type)).toEqual(['error']);
    expect(String(ex.events[0].data.message)).toMatch(/without a result/);
    expect(ex.status).toBe('error');
    expect(recordSpend).toHaveBeenCalledTimes(1);
    expect(recordSpend).toHaveBeenCalledWith(expect.objectContaining({ taskType: 'checklist', success: false }));
  });

  it('a run whose result is an error says so and is spent as failed, though the CLI exited cleanly', () => {
    const { id, proc } = start();
    proc.stdout.emit('data', Buffer.from(resultLine({ is_error: true })));
    proc.emit('close', 0);
    expect(getExecution(id)!.events).toMatchObject([{ type: 'result', data: { isError: true } }]);
    expect(recordSpend).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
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
