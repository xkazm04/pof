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

  it.each([
    // Both lines as the CLI 2.1.358 printed them (ids replaced), for an unknown `--resume` and an API it could not reach.
    ['a conversation it does not find', { subtype: 'error_during_execution', errors: ['No conversation found with session ID: 0-1'], startup_failure_reason: 'resume_target_not_found' }, { detail: 'No conversation found with session ID: 0-1', conversationGone: true }],
    ['the words of an API failure', { subtype: 'success', result: 'API Error: Connection refused' }, { detail: 'API Error: Connection refused' }],
    ['only the kind of the end', { subtype: 'error_max_turns' }, { detail: 'error max turns' }],
  ])('an error result carries %s', (_what, line, data) => {
    const { id, proc } = start();
    proc.stdout.emit('data', Buffer.from(resultLine({ is_error: true, ...line })));
    const event = getExecution(id)!.events[0];
    expect(event).toMatchObject({ type: 'result', data: { isError: true, ...data } });
    expect('conversationGone' in event.data).toBe('conversationGone' in data);
    proc.emit('close', 1);
  });

  it('a run that dies without a result says what it printed last', () => {
    const { id, proc } = start();
    proc.stderr.emit('data', Buffer.from('No conversation found with session ID: 0-1\n'));
    proc.emit('close', 1);
    expect(getExecution(id)!.events[0]).toMatchObject({ type: 'error', data: { exitCode: 1, detail: 'No conversation found with session ID: 0-1', conversationGone: true } });
  });

  it('a good result carries no failure', () => {
    const { id, proc } = start();
    proc.stdout.emit('data', Buffer.from(resultLine({ subtype: 'success', result: 'done' })));
    expect(getExecution(id)!.events[0].data).not.toHaveProperty('detail');
    proc.emit('close', 0);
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
