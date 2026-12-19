import { spawn } from 'node:child_process';

export interface ProcessResult {
  /** Exit code; `null` when the process was killed or never started. */
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  /** Set when the process could not be started. */
  error?: string;
}

const KEEP = 4096;

/** Runs one process to completion with a timeout (the process is killed past it). Never rejects. Keeps the last 4 KiB of each stream. */
export function runProcess(command: string, args: string[], timeoutMs: number): Promise<ProcessResult> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const done = (r: Omit<ProcessResult, 'stdout' | 'stderr' | 'timedOut'>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ...r, stdout, stderr, timedOut });
    };
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    child.stdout.on('data', (d: Buffer) => {
      stdout = (stdout + d.toString()).slice(-KEEP);
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-KEEP);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.on('error', (err) => done({ code: null, error: err.message }));
    child.on('close', (code) => done({ code }));
  });
}

export interface Limiter {
  /** Runs `task` when fewer than the limit are running; resolves or rejects as `task` does. */
  run<T>(task: () => Promise<T>): Promise<T>;
}

/** A FIFO concurrency limit (the process pool: at most `limit` tasks, each owning one process, run at once). */
export function createLimiter(limit: number): Limiter {
  if (!Number.isInteger(limit) || limit < 1) throw new Error(`a pool needs at least one slot, got ${limit}`);
  let running = 0;
  const waiting: (() => void)[] = [];
  return {
    async run(task) {
      if (running >= limit) await new Promise<void>((r) => waiting.push(r));
      else running++;
      try {
        return await task();
      } finally {
        const next = waiting.shift();
        if (next) next();
        else running--;
      }
    },
  };
}
