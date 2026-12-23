/**
 * The session reader against a fake child process: how the agent's stream-json arrives must not
 * change what the harness reads from it.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EventEmitter } from 'events';

const hooks = vi.hoisted(() => ({ proc: null as unknown }));
vi.mock('child_process', async (importOriginal) => {
  const real = await importOriginal<typeof import('child_process')>();
  const spawn = () => hooks.proc;
  return { ...real, spawn, default: { ...real, spawn } };
});

import { spawnClaudeSession, wrapHarnessResult } from '@/lib/harness/claude-session';
import { parseAreaResult } from '@/lib/harness/executor';

class FakeProc extends EventEmitter {
  pid = undefined;
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  stdin = Object.assign(new EventEmitter(), { write: () => true, end: () => {} });
  kill() { return true; }
}

let proc: FakeProc;
beforeEach(() => { proc = new FakeProc(); hooks.proc = proc; });

const RESULT = wrapHarnessResult(JSON.stringify({ areaId: 'a', completed: true, features: [], filesCreated: [], filesModified: [], learnings: [], summary: 'Průchod hotov' }));
const LINES = [
  JSON.stringify({ type: 'system', subtype: 'init', session_id: 'sess-1' }),
  JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: RESULT }] } }),
  JSON.stringify({ type: 'result', total_cost_usd: 3.25 }),
].join('\n');

async function runWith(chunks: Buffer[]) {
  const done = spawnClaudeSession('p', { cwd: '.', timeoutMs: 60_000 });
  for (const c of chunks) proc.stdout.emit('data', c);
  proc.emit('close', 0);
  return done;
}

describe('spawnClaudeSession reads a line however it is split', () => {
  const whole = Buffer.from(LINES, 'utf-8');

  it('one chunk: result, session id and cost', async () => {
    const s = await runWith([whole]);
    expect(parseAreaResult(s.output)?.summary).toBe('Průchod hotov');
    expect(s).toMatchObject({ sessionId: 'sess-1', costUsd: 3.25 });
  });

  it('chunks of 7 bytes, which also split a multi-byte letter: the same result and cost', async () => {
    const chunks: Buffer[] = [];
    for (let i = 0; i < whole.length; i += 7) chunks.push(whole.subarray(i, i + 7));
    const s = await runWith(chunks);
    expect(s.costUsd).toBe(3.25);
    expect(parseAreaResult(s.output)?.summary).toBe('Průchod hotov');
    expect(s.sessionId).toBe('sess-1');
  });
});

describe('a CLI that exits before it reads the prompt', () => {
  it('fails that session with the reason instead of crashing the process', async () => {
    const done = spawnClaudeSession('p', { cwd: '.', timeoutMs: 60_000 });
    expect(() => proc.stdin.emit('error', new Error('write EPIPE'))).not.toThrow();
    proc.emit('close', 1);
    const s = await done;
    expect(s.exitCode).toBe(1);
    expect(s.errors.join(' ')).toContain('Could not send the prompt: write EPIPE');
  });
});
