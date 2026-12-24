/** A kill that did not work must not look like one that did: the tree kill can end and leave the process running. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ChildProcess } from 'node:child_process';

const h = vi.hoisted(() => ({ killTree: vi.fn() }));
vi.mock('@pof-std/bridge', () => ({ killTree: h.killTree }));

import { killProcessTree } from '@/lib/process-tree-kill';
import { logger } from '@/lib/logger';

const child = (over: Partial<ChildProcess> = {}) =>
  ({ pid: 4242, exitCode: null, signalCode: null, kill: vi.fn(() => true), ...over }) as unknown as ChildProcess;

describe('killProcessTree on Windows', () => {
  const real = process.platform;
  let alive: boolean;
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(process, 'platform', { value: 'win32' });
    alive = true;
    h.killTree.mockReset().mockResolvedValue(undefined);
    vi.spyOn(process, 'kill').mockImplementation(() => { if (!alive) throw new Error('ESRCH'); return true; });
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: real });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('hands the tree and the start time to the one tree kill', async () => {
    alive = false;
    expect(killProcessTree(child(), 1234)).toBe(true);
    await vi.runAllTimersAsync();
    expect(h.killTree).toHaveBeenCalledWith(4242, 1234);
  });

  it('falls back to a plain kill and says so when the process is still there', async () => {
    const proc = child();
    killProcessTree(proc);
    await vi.runAllTimersAsync();
    expect(proc.kill).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('4242'));
  });

  it('does the same when the tree kill itself fails', async () => {
    h.killTree.mockRejectedValue(new Error('spawn EACCES'));
    const proc = child();
    killProcessTree(proc);
    await vi.runAllTimersAsync();
    expect(proc.kill).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('leaves it alone when the tree kill worked, or the process had already ended', async () => {
    const ended = child({ exitCode: 0 });
    killProcessTree(ended);
    const killed = child();
    alive = false;
    killProcessTree(killed);
    await vi.runAllTimersAsync();
    expect(ended.kill).not.toHaveBeenCalled();
    expect(killed.kill).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

describe('killProcessTree elsewhere', () => {
  const real = process.platform;
  beforeEach(() => { Object.defineProperty(process, 'platform', { value: 'linux' }); });
  afterEach(() => { Object.defineProperty(process, 'platform', { value: real }); });

  it('kills the direct child, and says nothing was killed without one', () => {
    const proc = child();
    expect(killProcessTree(proc)).toBe(true);
    expect(proc.kill).toHaveBeenCalledWith('SIGTERM');
    expect(killProcessTree(null)).toBe(false);
  });
});
