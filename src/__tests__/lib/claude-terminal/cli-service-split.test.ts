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
import { settleExecution } from '@/lib/claude-terminal/run-settle';

const TMP = makeTempDir('pof-cli-split-');
afterAll(async () => { await waitForQuiet(TMP); });
beforeEach(() => { vi.clearAllMocks(); spawnMock.mockImplementation(() => fakeCliChild()); });

describe('startExecution: the text does not depend on where the pipe cuts it', () => {
  it('a character split across two reads arrives whole, in the text and in the callback', async () => {
    const id = startExecution(TMP, 'p');
    const proc = spawnMock.mock.results[0].value as FakeCliChild;
    const settling = settleExecution(id, { expect: 'callback' });
    const bytes = Buffer.from(assistantLine('@@CALLBACK:cb-1\n{"name":"Drážď 剣"}\n@@END_CALLBACK') + resultLine());
    for (let i = 0; i < bytes.length; i++) proc.stdout.emit('data', bytes.subarray(i, i + 1));
    proc.emit('close', 0);
    expect(String(getExecution(id)!.events[0].data.content)).toContain('Drážď 剣');
    expect(await settling).toMatchObject({ ok: true, data: { callback: { data: { name: 'Drážď 剣' } } } });
  });

  it('a last line with no newline still counts when the process closes', () => {
    const id = startExecution(TMP, 'p');
    const proc = spawnMock.mock.results[0].value as FakeCliChild;
    proc.stdout.emit('data', Buffer.from(resultLine({ session_id: 'last' }).trimEnd()));
    proc.emit('close', 0);
    expect(getExecution(id)!.sessionId).toBe('last');
    expect(recordSpend).toHaveBeenCalledWith(expect.objectContaining({ costUsd: 0.42 }));
  });
});
