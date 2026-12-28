/**
 * The one spawn door of Poof Bridge. Every CLI child goes through `runChild`: prompt on stdin,
 * a private empty working directory, an environment with the metering keys removed, a bounded
 * output buffer (the start and the end of what it printed), and a reaper. Cancelling the signal kills the child's whole process tree by its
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
/** Of an over-long stream the start and the end are kept, the end being the larger part: the CLIs print their result last. */
const OUTPUT_HEAD_CHARS = 1024 * 1024;
const OUTPUT_TAIL_CHARS = 3 * 1024 * 1024;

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

/** What a Windows command printed; empty when it could not run. */
function printed(command: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    let out = '';
    const k = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    k.stdout.setEncoding('utf8');
    k.stdout.on('data', (d: string) => { out += d; });
    k.on('close', () => resolve(out));
    k.on('error', () => resolve(''));
  });
}

const SWEEPS = 5;

/**
 * `taskkill /T` lists the tree first and ends it after: a process started in between is in no list and outlives its
 * parent. So the children of every process that was ended are looked for until none is left. Windows gives a PID out
 * again, so a child counts only when it started after `since` and before its parent was ended.
 */
async function killWindowsTree(pid: number, since?: number): Promise<void> {
  /** Every process ended here, and when it was gone. */
  const ended = new Map<number, number>();
  const end = async (target: number): Promise<void> => {
    const said = await printed('taskkill', ['/PID', String(target), '/T', '/F']);
    const at = Date.now();
    // It names each process it ended and that one's parent, which for the first is this very process.
    for (const n of [target, ...(said.match(/\d+/g) ?? []).map(Number)]) if (n !== process.pid && !ended.has(n)) ended.set(n, at);
  };
  await end(pid);
  if (since === undefined) return;
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const parents = [...ended.keys()].map((p) => `ParentProcessId=${String(p)}`).join(' OR ');
    const rows = await printed('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `Get-CimInstance Win32_Process -Filter "${parents}" | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $(([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds())" }`]);
    const left = rows.split(/\r?\n/).map((l) => l.trim().split(' ').map(Number))
      .filter(([child, parent, born]) => child && child !== process.pid && !ended.has(child) && born >= since && born <= (ended.get(parent) ?? 0));
    if (left.length === 0) return;
    for (const [child] of left) await end(child);
  }
}

/**
 * Kill a process and every descendant, by PID only. Resolves when they are ended. `since` (when the process was
 * started) also finds a child that was only just starting; without it Windows ends the tree as it is listed.
 */
export function killTree(pid: number, since?: number): Promise<void> {
  if (IS_WINDOWS) return killWindowsTree(pid, since);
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

/**
 * One output stream, bounded. Cutting its end instead would lose the result line of a long run (an agent that reads
 * pictures or edits a large page prints many MB), and work that was finished and paid for would read as failed.
 */
function boundedOutput(): { add: (d: string) => void; text: () => string } {
  let head = '';
  let tail = '';
  let cut = 0;
  const trim = (): void => {
    if (tail.length <= OUTPUT_TAIL_CHARS) return;
    cut += tail.length - OUTPUT_TAIL_CHARS;
    tail = tail.slice(-OUTPUT_TAIL_CHARS);
  };
  return {
    add(d) {
      const room = OUTPUT_HEAD_CHARS - head.length;
      if (room > 0) head += d.slice(0, room);
      if (d.length <= room) return;
      tail += d.slice(Math.max(0, room));
      // Trimmed now and then, not at every chunk.
      if (tail.length > 2 * OUTPUT_TAIL_CHARS) trim();
    },
    text() {
      trim();
      return cut === 0 ? head + tail : `${head}\n[... ${String(cut)} characters cut ...]\n${tail}`;
    },
  };
}

export function runChild(spec: ChildSpec): Promise<ChildResult> {
  return new Promise((resolve) => {
    if (spec.signal.aborted) {
      resolve({ code: null, stdout: '', stderr: '', aborted: true });
      return;
    }
    const since = Date.now();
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
    const stdout = boundedOutput();
    const stderr = boundedOutput();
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
      if (child.pid !== undefined) killing = killTree(child.pid, since);
    };
    spec.signal.addEventListener('abort', onAbort, { once: true });
    if (child.pid !== undefined) spec.onSpawn?.(child.pid);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d: string) => { stdout.add(d); });
    child.stderr.on('data', (d: string) => { stderr.add(d); });
    child.stdin.on('error', () => undefined); // a child that exits before reading stdin
    child.on('error', (e) => finish({ code: null, stdout: stdout.text(), stderr: stderr.text(), aborted, spawnError: e.message }));
    child.on('close', (code) => finish({ code: aborted ? null : code, stdout: stdout.text(), stderr: stderr.text(), aborted }));
    child.stdin.end(spec.stdin ?? '');
  });
}
