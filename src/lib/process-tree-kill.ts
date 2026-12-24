import type { ChildProcess } from 'child_process';
import { killTree } from '@pof-std/bridge';
import { logger } from '@/lib/logger';

/** How long an ended tree may take to be gone before the kill counts as failed. */
const EXIT_WAIT_MS = 2_000;
const EXIT_POLL_MS = 100;

/** Still running as far as this handle and the system can say. */
function runs(proc: ChildProcess): boolean {
  if (proc.exitCode !== null || proc.signalCode !== null) return false;
  try { process.kill(proc.pid as number, 0); return true; } catch { return false; }
}

async function endWindowsTree(proc: ChildProcess, since: number | undefined, signal: NodeJS.Signals): Promise<void> {
  try {
    await killTree(proc.pid as number, since);
    for (let waited = 0; waited < EXIT_WAIT_MS && runs(proc); waited += EXIT_POLL_MS) {
      await new Promise((r) => setTimeout(r, EXIT_POLL_MS));
    }
    if (!runs(proc)) return;
    logger.warn(`[process-tree-kill] taskkill did not end PID ${proc.pid}; ending that process alone, its children may still run`);
  } catch (e) {
    logger.warn(`[process-tree-kill] could not end the tree of PID ${proc.pid}; ending that process alone, its children may still run`, e);
  }
  try { proc.kill(signal); } catch { /* already gone */ }
}

/**
 * Kill a spawned process AND all of its descendants.
 *
 * On Windows, `ChildProcess.kill()` calls TerminateProcess on the tracked PID
 * only. When the child was spawned with `shell: true` (or via a `.cmd` shim),
 * that PID is a wrapper — the real workers (claude's node.exe, a test runner)
 * are grandchildren and survive the kill, keeping file locks, editing files,
 * and burning tokens. `killTree` (`@pof-std/bridge`) ends the whole tree; `since`
 * (epoch ms, read before the spawn) also ends a process that was just starting.
 * It works on after this returns; a tree it could not end is logged.
 *
 * On POSIX `kill()` of the direct child is used; callers needing
 * process-group semantics there should spawn detached and signal the group.
 */
export function killProcessTree(
  proc: ChildProcess | null | undefined,
  since?: number,
  signal: NodeJS.Signals = 'SIGTERM'
): boolean {
  if (!proc || proc.pid === undefined || proc.pid === null) return false;
  if (process.platform === 'win32') {
    void endWindowsTree(proc, since, signal);
    return true;
  }
  try {
    return proc.kill(signal);
  } catch {
    return false;
  }
}
