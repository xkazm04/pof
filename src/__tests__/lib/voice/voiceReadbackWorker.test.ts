/** The read-back worker's process: a worker that dies early or hangs is a named reason, never a crash. No Python runs. */
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, expect, it, vi } from 'vitest';

const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (load) => ({ ...(await load<object>()), spawn }));
import { transcribeLocal } from '@/lib/voice/readback';

function worker() {
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn(() => { child.emit('close', null); return true; }) });
  spawn.mockReturnValue(child);
  return child;
}
afterEach(() => { vi.useRealTimers(); });

it('a worker that closes its input before the list is written is an error on the takes, not an unhandled one', async () => {
  const child = worker();
  const run = transcribeLocal([{ id: 't1', file: 'a.mp3' }]);
  expect(() => child.stdin.emit('error', new Error('write EPIPE'))).not.toThrow();
  child.stderr.emit('data', "ModuleNotFoundError: No module named 'whisper'\n");
  child.emit('close', 1);
  expect(await run).toEqual({ ok: false, error: "read-back worker exit 1: ModuleNotFoundError: No module named 'whisper'" });
});

it('a worker that does not answer in time is named as that', async () => {
  vi.useFakeTimers();
  const child = worker();
  const run = transcribeLocal([{ id: 't1', file: 'a.mp3' }]);
  await vi.advanceTimersByTimeAsync(151_000);
  expect(child.kill).toHaveBeenCalled();
  expect(await run).toEqual({ ok: false, error: 'read-back worker did not answer within 150 seconds, so it was stopped' });
});
