/**
 * launchEditor — the integration seam that spawns a (headless, by default) UE
 * editor and returns its abslog. Composes `resolveEditorBinary` + `buildLaunchArgs`
 * + a watchdog'd spawn. The process runner is injectable so the orchestration is
 * unit-tested without launching a real editor (the spawn mirrors `spawnExecutor`).
 *
 * Result channel: pass `-ExecCmds=py …; unreal.log('KEY=' + value)` and read it
 * back from `result.log` with `extractLogMarker`. A hung editor is ended after
 * `timeoutMs` (default 300s — cold start + work).
 */
import { spawn } from 'node:child_process';
import { killProcessTree } from '@/lib/process-tree-kill';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveEditorBinary, type ResolveEditorOptions } from './engines';
import { buildLaunchArgs, type LaunchArgsOptions } from './args';

export type LaunchEditorOptions = Omit<LaunchArgsOptions, 'abslog'> & ResolveEditorOptions & {
  /** Watchdog ms; SIGKILL after. Default 300_000. */
  timeoutMs?: number;
  /** Explicit abslog path (default: a temp file). */
  abslog?: string;
};

export interface LaunchEditorResult {
  binary: string;
  args: string[];
  abslog: string;
  /** abslog contents ('' if none was produced). */
  log: string;
  exitCode: number | null;
  timedOut: boolean;
  /** Set when the process never started (a wrong editor path, no access). */
  launchError?: string;
}

/** How a watched process ended. */
export type WatchdogEnd = Pick<LaunchEditorResult, 'exitCode' | 'timedOut' | 'launchError'>;

interface ProcessRun {
  (binary: string, args: string[], timeoutMs: number): Promise<WatchdogEnd>;
}

export interface LaunchDeps {
  /** Injectable process runner (default: real spawn + watchdog). */
  run?: ProcessRun;
}

/**
 * Spawn `cmd` and resolve when it exits, cannot start, or is ended after `timeoutMs` together with
 * its children. Its output is ignored (the result is read from the abslog): a pipe nobody reads fills
 * up and blocks the editor until the watchdog. The gate runner's spawn executor uses this one too.
 */
export const spawnWithWatchdog: ProcessRun = (cmd, args, timeoutMs) =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { windowsHide: true, stdio: 'ignore' });
    let done = false;
    const finish = (end: WatchdogEnd) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(end);
    };
    const timer = setTimeout(() => {
      killProcessTree(child, 'SIGKILL');
      finish({ exitCode: null, timedOut: true });
    }, timeoutMs);
    child.on('exit', (code) => finish({ exitCode: code, timedOut: false }));
    child.on('error', (e) => finish({ exitCode: null, timedOut: false, launchError: e.message }));
  });

/** ` (…)` naming why a run left nothing to read, or '' when it simply ended. */
export function noOutputCause(end: { timedOut: boolean; launchError?: string }): string {
  if (end.launchError) return ` (the editor could not start: ${end.launchError})`;
  return end.timedOut ? ' (watchdog timeout)' : '';
}

export async function launchEditor(opts: LaunchEditorOptions, deps: LaunchDeps = {}): Promise<LaunchEditorResult> {
  const run = deps.run ?? spawnWithWatchdog;
  const binary = resolveEditorBinary(opts);
  const abslog = opts.abslog ?? join(tmpdir(), `pof-ue-${Date.now()}.log`);
  const args = buildLaunchArgs({ ...opts, abslog });
  const end = await run(binary, args, opts.timeoutMs ?? 300_000);
  const log = await readFile(abslog, 'utf-8').catch(() => '');
  return { binary, args, abslog, log, ...end };
}
