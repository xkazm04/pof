import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';

const killTree = vi.hoisted(() => vi.fn(() => true));
vi.mock('@/lib/process-tree-kill', () => ({ killProcessTree: killTree }));
import { spawnCapture, type SpawnFn } from '@/lib/packaging/process-utils';

const child = () => Object.assign(new EventEmitter(), { pid: 1, kill: vi.fn(), stdout: null, stderr: null });
beforeEach(() => killTree.mockClear());

describe('a build tool and the processes it started', () => {
  it('end together on a timeout', async () => {
    const c = child();
    const p = spawnCapture('ubt', [], { spawnFn: (() => c) as unknown as SpawnFn, timeoutMs: 10 });
    await vi.waitFor(() => expect(killTree.mock.calls.length + c.kill.mock.calls.length).toBeGreaterThan(0));
    c.emit('exit', null);
    expect((await p).timedOut).toBe(true);
    expect(killTree).toHaveBeenCalledWith(c, 'SIGTERM');
  });

  it('never start for a request that is already gone', async () => {
    const c = child();
    const spawnFn = vi.fn(() => { queueMicrotask(() => c.emit('exit', 0)); return c; });
    const r = await spawnCapture('ubt', [], { spawnFn: spawnFn as unknown as SpawnFn, signal: AbortSignal.abort() });
    expect(spawnFn).not.toHaveBeenCalled();
    expect(r.spawnError).toMatch(/cancelled/);
  });
});
