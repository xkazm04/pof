/** A kill that did not work must not look like one that did: taskkill can start fine and still exit non-zero. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';

const h = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('child_process', () => ({ default: { spawn: h.spawn }, spawn: h.spawn }));

import { killProcessTree } from '@/lib/process-tree-kill';
import { logger } from '@/lib/logger';

const child = (over: Partial<ChildProcess> = {}) =>
  ({ pid: 4242, exitCode: null, signalCode: null, kill: vi.fn(() => true), ...over }) as unknown as ChildProcess;

describe('killProcessTree on Windows', () => {
  const real = process.platform;
  let killer: EventEmitter;
  beforeEach(() => {
    Object.defineProperty(process, 'platform', { value: 'win32' });
    killer = new EventEmitter();
    h.spawn.mockReset().mockReturnValue(killer);
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: real });
    vi.restoreAllMocks();
  });

  it('falls back to a plain kill and says so when taskkill reports a failure', () => {
    const proc = child();
    expect(killProcessTree(proc)).toBe(true);
    killer.emit('exit', 1);
    expect(proc.kill).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('4242'));
  });

  it('leaves it alone when taskkill worked, or the process had already ended', () => {
    const ok = child();
    killProcessTree(ok);
    killer.emit('exit', 0);
    killer = new EventEmitter();
    h.spawn.mockReturnValue(killer);
    const gone = child({ exitCode: 0 });
    killProcessTree(gone);
    killer.emit('exit', 128);
    expect(ok.kill).not.toHaveBeenCalled();
    expect(gone.kill).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
