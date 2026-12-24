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

const IDLE = 'setTimeout(function(){},60000)';
/** A wrapper that starts a session, says its PID, and either waits with it or ends and leaves it behind. */
const wrapper = (stays: boolean) => `const c=require("node:child_process").spawn(process.execPath,["-e",${JSON.stringify(IDLE)}],{detached:true,stdio:"ignore"});c.unref();console.log(c.pid);${stays ? IDLE : ''}`;
const under: number[] = [];
afterEach(() => { for (const pid of under.splice(0)) if (running(pid)) process.kill(pid); });

async function session(stays: boolean): Promise<{ pid: number; startedAt: number; child: number }> {
  const startedAt = Date.now();
  const w = spawn(process.execPath, ['-e', wrapper(stays)], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  children.push(w);
  const closed = new Promise((r) => w.once('close', r));
  const child = await new Promise<number>((r) => w.stdout.once('data', (d: Buffer) => r(Number(d.toString().trim()))));
  under.push(child);
  if (!stays) await closed;
  return { pid: w.pid as number, startedAt, child };
}

describe.runIf(process.platform === 'win32')('stopLeftoverProcess: the session under the wrapper', () => {
  it('is stopped together with the wrapper', async () => {
    const s = await session(true);
    expect(await stopLeftoverProcess(s)).toEqual({ ok: true, data: 'stopped' });
    expect(running(s.pid)).toBe(false);
    expect(running(s.child)).toBe(false);
  }, 30_000);

  it('is found and stopped when the wrapper alone is already gone', async () => {
    const s = await session(false);
    expect(running(s.child)).toBe(true);
    expect(await stopLeftoverProcess(s)).toEqual({ ok: true, data: 'stopped' });
    expect(running(s.child)).toBe(false);
  }, 30_000);

  it('a child born at another time is not ours: the wrapper id may have been given out again', async () => {
    const s = await session(false);
    expect(await stopLeftoverProcess({ pid: s.pid, startedAt: s.startedAt - 3_600_000 })).toEqual({ ok: true, data: 'gone' });
    expect(running(s.child)).toBe(true);
  }, 30_000);
});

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
