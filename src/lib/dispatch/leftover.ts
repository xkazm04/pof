/**
 * Server-only: an agent session that outlived the Poof process that started it. The runner stores each session's
 * process id and start time (`gs_thoughts.pid`, `pid_started_at`); after a restart, before anything new runs in that
 * thought's worktree, the old session is stopped here.
 *
 * Systems reuse process ids, so an id alone proves nothing: the process is only stopped when the system says it
 * started when ours did. An id that now belongs to another program is left alone. When the start time can not be read
 * the answer is an error, never a guess.
 *
 * On Windows the stored id is the `cmd.exe` wrapper, and the session under it can live on without it. Its children are
 * looked for by parent id, and only one born in the first seconds of our session counts as ours.
 */
import { execFile } from 'node:child_process';
import { killTree } from '@pof-std/bridge';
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

/** The processes the wrapper `pid` started while our session was starting, ended or not the wrapper. */
async function childrenOf(p: RunProcess): Promise<Result<{ pid: number; born: number }[], string>> {
  const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `Get-CimInstance Win32_Process -Filter "ParentProcessId=${p.pid}" -ErrorAction Stop | ForEach-Object { "$($_.ProcessId) $(([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds())" }`]);
  if (!out.ok) return out;
  return ok(out.data.split(/\r?\n/).map((l) => l.trim().split(' ').map(Number))
    .filter(([pid, born]) => pid && pid !== process.pid && born >= p.startedAt - EARLIER_MS && born <= p.startedAt + LATER_MS)
    .map(([pid, born]) => ({ pid, born })));
}

/** The process with the stored id, when that id is still ours. */
async function stopOwn(p: RunProcess): Promise<Result<'gone' | 'stopped', string>> {
  if (!alive(p.pid)) return ok('gone');
  const started = await startTimeOf(p.pid);
  if (!started.ok) return alive(p.pid) ? err(`its start time could not be read (${started.error})`) : ok('gone');
  if (started.data < p.startedAt - EARLIER_MS || started.data > p.startedAt + LATER_MS) return ok('gone');
  if (process.platform === 'win32') {
    await killTree(p.pid, p.startedAt);
    return await exited(p.pid) ? ok('stopped') : err('it did not exit');
  }
  try { process.kill(p.pid, 'SIGTERM'); } catch { /* it exited in between */ }
  if (await exited(p.pid)) return ok('stopped');
  try { process.kill(p.pid, 'SIGKILL'); } catch { /* it exited in between */ }
  return await exited(p.pid) ? ok('stopped') : err('it did not exit');
}

/** Stop the session's whole process tree if it still runs. `gone` = nothing of ours was running. */
export async function stopLeftoverProcess(p: RunProcess): Promise<Result<'gone' | 'stopped', string>> {
  if (!Number.isInteger(p.pid) || p.pid <= 0) return ok('gone');
  const own = await stopOwn(p);
  if (!own.ok || process.platform !== 'win32') return own;
  const left = await childrenOf(p);
  if (!left.ok) return err(`whether the session under it still runs could not be checked (${left.error})`);
  if (left.data.length === 0) return own;
  for (const child of left.data) await killTree(child.pid, child.born);
  for (const child of left.data) if (!(await exited(child.pid))) return err(`process ${child.pid} under it did not exit`);
  return ok('stopped');
}
