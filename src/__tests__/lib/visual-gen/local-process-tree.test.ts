// @vitest-environment node
/**
 * A runner that is stopped at its time limit takes the processes it started with it. The parent
 * here is cmd.exe, like a venv launcher or wsl.exe: killing it alone leaves the real worker running.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, expect } from 'vitest';
import { runLocalProcess } from '@/lib/visual-gen/local-process';

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

describe('runLocalProcess at its time limit', () => {
  it.runIf(process.platform === 'win32')('ends the worker behind a launcher too', { timeout: 90_000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pof-tree-'));
    const script = join(dir, 'worker.js');
    writeFileSync(script, "console.log('PID=' + process.pid); setTimeout(() => {}, 80000);");
    let pid = 0;
    try {
      const out = await runLocalProcess('cmd.exe', ['/d', '/c', process.execPath, script], { timeoutMs: 6_000 });
      expect(out.timedOut).toBe(true);
      pid = Number(/PID=(\d+)/.exec(out.stdout)?.[1]);
      expect(pid).toBeGreaterThan(0);
      for (let i = 0; i < 40 && alive(pid); i++) await new Promise((r) => setTimeout(r, 250));
      expect(alive(pid)).toBe(false);
    } finally {
      if (pid && alive(pid)) process.kill(pid);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
