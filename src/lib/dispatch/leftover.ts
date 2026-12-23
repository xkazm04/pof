/**
 * Server-only: an agent session that outlived the Poof process that started it. The runner stores each session's
 * process id and start time (`gs_thoughts.pid`, `pid_started_at`); after a restart, before anything new runs in that
 * thought's worktree, the old session is stopped here.
 *
 * Systems reuse process ids, so an id alone proves nothing: the process is only stopped when the system says it
 * started when ours did. An id that now belongs to another program is left alone. When the start time can not be read
 * the answer is an error, never a guess.
 */
import { execFile } from 'node:child_process';
import { ok, err, type Result } from '@/types/result';

export interface RunProcess {
  pid: number;
  /** Epoch ms, read just before the spawn. */
  startedAt: number;
}

/** The system's start time may differ from ours by clock rounding before and by a slow spawn after. */
const EARLIER_MS = 2_000;
const LATER_MS = 10_000;
const COMMAND_TIMEOUT_MS = 20_000;
const EXIT_WAIT_MS = 5_000;
const EXIT_POLL_MS = 100;

function run(file: string, args: string[]): Promise<Result<string, string>> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: COMMAND_TIMEOUT_MS, env: { ...process.env, LC_ALL: 'C' } }, (e, stdout, stderr) => {
      resolve(e ? err((String(stderr).trim() || e.message).slice(0, 200)) : ok(String(stdout).trim()));
    });
  });
}

/** A process we may not signal is not one Poof started. */
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function startTimeOf(pid: number): Promise<Result<number, string>> {
  const out = process.platform === 'win32'
    ? await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[DateTimeOffset]::new((Get-Process -Id ${pid} -ErrorAction Stop).StartTime).ToUnixTimeMilliseconds()`])
    : await run('ps', ['-o', 'lstart=', '-p', String(pid)]);
  if (!out.ok) return out;
  const at = process.platform === 'win32' ? Number(out.data) : Date.parse(out.data);
  return out.data && Number.isFinite(at) ? ok(at) : err(`unreadable start time ${JSON.stringify(out.data.slice(0, 60))}`);
}

async function exited(pid: number): Promise<boolean> {
  for (let waited = 0; waited < EXIT_WAIT_MS; waited += EXIT_POLL_MS) {
    if (!alive(pid)) return true;
    await new Promise((r) => setTimeout(r, EXIT_POLL_MS));
  }
  return !alive(pid);
}

/** Stop the session's whole process tree if it still runs. `gone` = nothing of ours was running. */
export async function stopLeftoverProcess(p: RunProcess): Promise<Result<'gone' | 'stopped', string>> {
  if (!Number.isInteger(p.pid) || p.pid <= 0 || !alive(p.pid)) return ok('gone');
  const started = await startTimeOf(p.pid);
  if (!started.ok) return alive(p.pid) ? err(`its start time could not be read (${started.error})`) : ok('gone');
  if (started.data < p.startedAt - EARLIER_MS || started.data > p.startedAt + LATER_MS) return ok('gone');
  if (process.platform === 'win32') {
    // The stored id is the cmd.exe wrapper: /T ends the session under it.
    const killed = await run('taskkill', ['/PID', String(p.pid), '/T', '/F']);
    if (await exited(p.pid)) return ok('stopped');
    return err(killed.ok ? 'it did not exit' : killed.error);
  }
  try { process.kill(p.pid, 'SIGTERM'); } catch { /* it exited in between */ }
  if (await exited(p.pid)) return ok('stopped');
  try { process.kill(p.pid, 'SIGKILL'); } catch { /* it exited in between */ }
  return await exited(p.pid) ? ok('stopped') : err('it did not exit');
}
