/** A gate command that runs past its limit is stopped with everything it started, and says so. */
import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { makeTempDir } from '../../helpers/temp-dirs';
import { runGateCommand, gateTimeoutMs, ENGINE_GATE_TIMEOUT_MS } from '@/lib/harness/gate-command';

const strays: number[] = [];
const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
afterEach(() => { for (const pid of strays.splice(0)) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } } });

async function until(cond: () => boolean, ms = 8_000) {
  const t = Date.now();
  while (!cond() && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 50));
  return cond();
}

describe('runGateCommand', () => {
  it('a timed-out command leaves no process running and reports the timeout', async () => {
    const dir = makeTempDir('gate-cmd-');
    const script = path.join(dir, 'hang.cjs');
    const pidFile = path.join(dir, 'pid');
    fs.writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000);`);
    const res = await runGateCommand(`"${process.execPath}" "${script}"`, dir, 3_000);
    const pid = Number(fs.readFileSync(pidFile, 'utf-8'));
    strays.push(pid);
    expect(await until(() => !isAlive(pid))).toBe(true);
    expect(res).toMatchObject({ timedOut: true, exitCode: 1 });
    expect(res.stderr).toContain('stopped after 3 s');
  }, 60_000);

  it('a command that finishes keeps its own exit code', async () => {
    expect(await runGateCommand(`"${process.execPath}" -e "process.exit(3)"`, '.', 60_000)).toMatchObject({ exitCode: 3, timedOut: false });
    expect(await runGateCommand(`"${process.execPath}" -e "console.log('hi')"`, '.', 60_000)).toMatchObject({ exitCode: 0, timedOut: false, stdout: 'hi\n' });
  }, 60_000);

  it('gives engine gates minutes and script gates two', () => {
    expect(gateTimeoutMs('ue-compile')).toBe(ENGINE_GATE_TIMEOUT_MS);
    expect(gateTimeoutMs('godot-test')).toBe(ENGINE_GATE_TIMEOUT_MS);
    expect(gateTimeoutMs('lint')).toBe(120_000);
  });
});
