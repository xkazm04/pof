// @vitest-environment node
/** A video tool that never ends must not hold the footage-gate request open or stay running. */
import { EventEmitter } from 'node:events';
import { describe, it, expect, vi, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ kill: vi.fn(), started: [] as string[], endProbe: false }));
vi.mock('node:child_process', () => ({
  spawn: (cmd: string) => {
    h.started.push(cmd);
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(), stderr: new EventEmitter(),
      // A killed process closes with no exit code, as a real one does.
      kill: (signal: string) => { h.kill(cmd, signal); queueMicrotask(() => child.emit('close', null)); return true; },
    });
    if (cmd === 'ffprobe' && h.endProbe) {
      queueMicrotask(() => { child.stdout.emit('data', Buffer.from('4.0')); child.emit('close', 0); });
    }
    return child;
  },
}));

import { gateFootage, FOOTAGE_PROCESS_TIMEOUT_MS } from '@/lib/visual-gen/footage-gate';

const vision = vi.fn();
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); h.started = []; });

describe('gateFootage with a video tool that hangs', () => {
  it.each([['ffprobe', false], ['ffmpeg', true]] as const)('kills %s at the time limit, says so and asks no model', async (tool, endProbe) => {
    h.endProbe = endProbe;
    const limit = FOOTAGE_PROCESS_TIMEOUT_MS ?? 300_000;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const settled = vi.fn();
    const run = gateFootage('clip.mp4', { vision }).then(settled);
    await vi.waitFor(() => expect(h.started).toContain(tool), { interval: 1 });
    await vi.advanceTimersByTimeAsync(limit + 1_000);
    vi.useRealTimers(); // the temp folder is removed with real I/O before the answer
    await vi.waitFor(() => expect(settled).toHaveBeenCalledTimes(1), { timeout: 5_000 });
    await run;
    expect(h.kill).toHaveBeenCalledWith(tool, 'SIGKILL');
    expect(settled.mock.calls[0][0]).toMatchObject({ ok: false, error: expect.stringMatching(new RegExp(`${tool}.*did not finish`)) });
    expect(vision).not.toHaveBeenCalled();
  });
});
