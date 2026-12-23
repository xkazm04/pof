/** Stopping an agent session that outlived Poof: only the process that is provably ours. Real node processes, no agent. */
import { spawn, type ChildProcess } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { stopLeftoverProcess } from '@/lib/dispatch/leftover';

const children: ChildProcess[] = [];
afterEach(() => { for (const c of children.splice(0)) c.kill('SIGKILL'); });

/** A process that would run for a minute, and the time just before it was started. */
function sleeper(): { pid: number; startedAt: number; child: ChildProcess } {
  const startedAt = Date.now();
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], { stdio: 'ignore', windowsHide: true });
  children.push(child);
  if (!child.pid) throw new Error('no pid');
  return { pid: child.pid, startedAt, child };
}
const running = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

describe('stopLeftoverProcess', () => {
  it('stops the process it was given', async () => {
    const s = sleeper();
    expect(await stopLeftoverProcess(s)).toEqual({ ok: true, data: 'stopped' });
    expect(running(s.pid)).toBe(false);
  });

  it('leaves a process alone whose id was reused: it started at another time', async () => {
    const s = sleeper();
    expect(await stopLeftoverProcess({ pid: s.pid, startedAt: s.startedAt - 3_600_000 })).toEqual({ ok: true, data: 'gone' });
    expect(running(s.pid)).toBe(true);
  });

  it('a process that has ended is gone', async () => {
    const s = sleeper();
    const closed = new Promise((r) => s.child.once('close', r));
    s.child.kill('SIGKILL');
    await closed;
    expect(await stopLeftoverProcess(s)).toEqual({ ok: true, data: 'gone' });
  });
});
