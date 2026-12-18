/**
 * The one spawn door of Poof Bridge. Every CLI child goes through `runChild`: prompt on stdin,
 * a private empty working directory, an environment with the metering keys removed, a bounded
 * output buffer, and a reaper. Cancelling the signal kills the child's whole process tree by its
 * own PID (`taskkill /PID <pid> /T /F` on Windows, the process group elsewhere); nothing is ever
 * killed by image name.
 *
 * On Windows the CLIs may be `.exe` or `.cmd` shims, so the spawn uses a shell (PATHEXT resolves
 * either). That is safe only because every argument is a constant or a path this module made:
 * prompts and system text never travel on the argument vector.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const IS_WINDOWS = process.platform === 'win32';
const MAX_OUTPUT_CHARS = 4 * 1024 * 1024;

export interface ChildSpec {
  command: string;
  args: readonly string[];
  stdin?: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
  /** Called once the child exists, with its PID (tests use it to prove the reaper ran). */
  onSpawn?: (pid: number) => void;
}

export interface ChildResult {
  /** `null` when the child was killed or failed to start. */
  code: number | null;
  stdout: string;
  stderr: string;
  /** True when the signal fired and the tree was killed. */
  aborted: boolean;
  /** Set when the process could not be started at all. */
  spawnError?: string;
}

/** Quote one argument for cmd.exe. Arguments are constants or our own paths, never player text. */
export function quoteWindowsArg(a: string): string {
  if (a === '') return '""';
  return /[\s"&|<>^()%!,;]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a;
}

/** Kill a process and every descendant, by PID only. Resolves when the kill command finished. */
export function killTree(pid: number): Promise<void> {
  if (IS_WINDOWS) {
    return new Promise((resolve) => {
      const k = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      k.on('exit', () => resolve());
      k.on('error', () => resolve());
    });
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
  }
  return Promise.resolve();
}

/** The host environment minus the named keys (metering API keys, nested-session markers). */
export function childEnv(strip: readonly string[]): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  const drop = new Set(strip.map((k) => k.toUpperCase()));
  for (const k of Object.keys(env)) if (drop.has(k.toUpperCase())) delete env[k];
  return env;
}

/** Find `name` on PATH (with PATHEXT on Windows). Returns the full path or undefined. */
export function findOnPath(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const pathVar = env.PATH ?? env.Path ?? '';
  const exts = IS_WINDOWS ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  for (const dir of pathVar.split(delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const p = join(dir, name + ext.toLowerCase());
      if (existsSync(p)) return p;
    }
  }
  return undefined;
}

/** Run `fn` in a fresh empty temp directory, removed afterwards whatever happens. */
export async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'poof-bridge-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
  }
}

export function runChild(spec: ChildSpec): Promise<ChildResult> {
  return new Promise((resolve) => {
    if (spec.signal.aborted) {
      resolve({ code: null, stdout: '', stderr: '', aborted: true });
      return;
    }
    const child = IS_WINDOWS
      ? spawn([spec.command, ...spec.args].map(quoteWindowsArg).join(' '), {
          cwd: spec.cwd,
          env: spec.env,
          shell: true,
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        })
      : spawn(spec.command, [...spec.args], {
          cwd: spec.cwd,
          env: spec.env,
          detached: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
    let stdout = '';
    let stderr = '';
    let aborted = false;
    let settled = false;
    let killing: Promise<void> = Promise.resolve();
    const finish = (r: ChildResult): void => {
      if (settled) return;
      settled = true;
      spec.signal.removeEventListener('abort', onAbort);
      void killing.then(() => resolve(r));
    };
    const onAbort = (): void => {
      aborted = true;
      if (child.pid !== undefined) killing = killTree(child.pid);
    };
    spec.signal.addEventListener('abort', onAbort, { once: true });
    if (child.pid !== undefined) spec.onSpawn?.(child.pid);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d: string) => {
      if (stdout.length < MAX_OUTPUT_CHARS) stdout += d;
    });
    child.stderr.on('data', (d: string) => {
      if (stderr.length < MAX_OUTPUT_CHARS) stderr += d;
    });
    child.stdin.on('error', () => undefined); // a child that exits before reading stdin
    child.on('error', (e) => finish({ code: null, stdout, stderr, aborted, spawnError: e.message }));
    child.on('close', (code) => finish({ code: aborted ? null : code, stdout, stderr, aborted }));
    child.stdin.end(spec.stdin ?? '');
  });
}
