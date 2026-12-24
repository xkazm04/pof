/** Stopping a run ends every process it started, also one whose parent was ended before it was listed (Windows). */
import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { killTree } from '@pof-std/bridge';

const IDLE = 'console.log(process.pid);setTimeout(function(){},60000)';
/** Starts a child that outlives it, says the child's PID and ends: what a stop in the wrong moment leaves behind. */
const PARENT = `const c=require("node:child_process").spawn(process.execPath,["-e",${JSON.stringify(IDLE)}],{detached:true,stdio:"ignore"});c.unref();console.log(c.pid)`;

const started: number[] = [];
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** An ended parent and the child it left. */
function orphan(): Promise<{ parent: number; child: number }> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['-e', PARENT], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
    let out = '';
    p.stdout.on('data', (d: Buffer) => { out += d.toString(); });
    p.on('error', reject);
    p.on('close', () => {
      const child = Number(out.trim());
      started.push(child);
      resolve({ parent: p.pid ?? 0, child });
    });
  });
}

afterEach(() => { for (const pid of started.splice(0)) if (alive(pid)) process.kill(pid); });

describe.runIf(process.platform === 'win32')('killTree', () => {
  it('ends a child whose parent is already gone', async () => {
    const since = Date.now();
    const { parent, child } = await orphan();
    expect(alive(child)).toBe(true);
    await killTree(parent, since);
    expect(alive(child)).toBe(false);
  });

  it('leaves a process alone that is older than the run: Windows gives a PID out again', async () => {
    const { parent, child } = await orphan();
    await killTree(parent, Date.now() + 1000);
    expect(alive(child)).toBe(true);
  });
});
