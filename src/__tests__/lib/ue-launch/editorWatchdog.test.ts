/** Both editor watchdogs (the gate runner's and launchEditor's), against a child that never exits. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';

const m = vi.hoisted(() => ({ spawn: vi.fn(), killTree: vi.fn(() => true) }));
vi.mock('node:child_process', async (orig) => ({ ...(await orig<object>()), spawn: m.spawn }));
vi.mock('@/lib/process-tree-kill', () => ({ killProcessTree: m.killTree }));

import { launchEditor } from '@/lib/ue-launch/launch';
import { makeSpawnExecutor } from '@/lib/test-gate-runner/spawnExecutor';

const child = (error?: Error) => {
  const c = Object.assign(new EventEmitter(), { pid: 1, kill: vi.fn() });
  if (error) queueMicrotask(() => c.emit('error', error));
  return c;
};
const job = { catalogId: 'items', entityId: 'a', step: 'g', tier: 'L3' as const, testName: 'T' };
const gate = () => makeSpawnExecutor({ allowSpawn: true, editorCmd: 'C:/nope/UnrealEditor-Cmd.exe', uproject: 'C:/p/PoF.uproject', automationTimeoutMs: 20 });

beforeEach(() => { m.spawn.mockReset(); m.killTree.mockClear(); });

describe('an editor that hangs', () => {
  it('is ended with its children by the gate runner', async () => {
    m.spawn.mockReturnValue(child());
    await expect(gate().run(job)).rejects.toThrow(/watchdog timeout/);
    expect(m.killTree).toHaveBeenCalledTimes(1);
  });
  it('is ended with its children by launchEditor', async () => {
    m.spawn.mockReturnValue(child());
    expect((await launchEditor({ uproject: 'C:/p/PoF.uproject', timeoutMs: 20 })).timedOut).toBe(true);
    expect(m.killTree).toHaveBeenCalledTimes(1);
  });
  it('never blocks on output nobody reads', async () => {
    m.spawn.mockReturnValue(child());
    await gate().run(job).catch(() => {});
    await launchEditor({ uproject: 'C:/p/PoF.uproject', timeoutMs: 20 });
    expect(m.spawn.mock.calls.map((c) => c[2]?.stdio)).toEqual(['ignore', 'ignore']);
  });
});

describe('an editor that cannot start', () => {
  it('is named by the single run, the grouped run and launchEditor', async () => {
    m.spawn.mockImplementation(() => child(new Error('spawn ENOENT')));
    await expect(gate().run(job)).rejects.toThrow(/ENOENT/);
    const grouped = gate();
    await grouped.prepareBatch!([job]);
    const v = await grouped.run(job);
    expect(v).toMatchObject({ status: 'deferred', detail: expect.stringContaining('ENOENT') });
    expect(v.detail).not.toContain('scaffold');
    expect(await launchEditor({ uproject: 'C:/p/PoF.uproject' })).toMatchObject({ launchError: 'spawn ENOENT' });
  });
});
