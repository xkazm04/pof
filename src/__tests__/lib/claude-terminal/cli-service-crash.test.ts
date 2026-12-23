import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '../../helpers/temp-dirs';
import { fakeCliChild, assistantLine, resultLine, type FakeCliChild } from '../../helpers/fake-cli-child';

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));
vi.mock('@/lib/process-tree-kill', () => ({ killProcessTree: vi.fn() }));
vi.mock('@/lib/cli-spend-db', () => ({ recordSpend: vi.fn() }));
vi.mock('child_process', () => {
  const spawn = (...a: unknown[]) => spawnMock(...a);
  return { spawn, default: { spawn } };
});

import { startExecution, getExecution } from '@/lib/claude-terminal/cli-service';

const TMP = makeTempDir('pof-cli-crash-');
let n = 0;

function start(onEvent?: () => void): { id: string; proc: FakeCliChild; logDir: string } {
  const logDir = path.join(TMP, `logs-${++n}`);
  const id = startExecution(TMP, 'p', undefined, onEvent, { logDir });
  return { id, proc: spawnMock.mock.results[spawnMock.mock.results.length - 1].value as FakeCliChild, logDir };
}

beforeEach(() => { spawnMock.mockReset(); spawnMock.mockImplementation(() => fakeCliChild()); });

describe('startExecution: one bad run never throws out of a stream handler', () => {
  it('a closed prompt pipe fails that run only', () => {
    const { id, proc } = start();
    expect(() => proc.stdin.emit('error', new Error('write EPIPE'))).not.toThrow();
    proc.emit('close', 1);
    expect(getExecution(id)?.status).toBe('error');
  });

  it('a message whose content is a plain string is read, and the run goes on', () => {
    const { id, proc } = start();
    const lines = [
      { type: 'user', message: { role: 'user', content: 'Conversation summary' } },
      { type: 'assistant', message: { role: 'assistant', content: 'plain words' } },
      { type: 'user' },
    ].map((m) => JSON.stringify(m) + '\n').join('');
    expect(() => proc.stdout.emit('data', Buffer.from(lines + resultLine()))).not.toThrow();
    const events = getExecution(id)!.events;
    expect(events.map((e) => e.type)).toEqual(['text', 'result']);
    expect(events[0].data.content).toBe('plain words');
  });

  it('a throwing event callback does not stop the run or its later events', () => {
    const { id, proc } = start(() => { throw new Error('caller bug'); });
    expect(() => proc.stdout.emit('data', Buffer.from(assistantLine('hi') + resultLine()))).not.toThrow();
    expect(getExecution(id)!.events.map((e) => e.type)).toEqual(['text', 'result']);
  });

  it('a log file that cannot be written costs the log, not the server', async () => {
    const uncaught = vi.fn();
    process.on('uncaughtException', uncaught);
    try {
      const { logDir, proc } = start();
      fs.rmSync(logDir, { recursive: true, force: true });
      await new Promise((r) => setTimeout(r, 200));
      expect(uncaught).not.toHaveBeenCalled();
      expect(() => proc.stdout.emit('data', Buffer.from(resultLine()))).not.toThrow();
    } finally { process.off('uncaughtException', uncaught); }
  });
});
