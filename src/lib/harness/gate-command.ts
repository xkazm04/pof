/**
 * The one way the harness runs a gate's command, and the one table of how long each gate may take.
 *
 * Shared by `verify()`, the visual gate and the self-heal's confirming re-run, so the run that
 * judges a repair can never be stricter than the gate that asked for it.
 */

import * as fs from 'fs';
import { exec } from 'child_process';
import { killProcessTree } from './claude-session';
import type { VerificationGate } from './types';

/** Output budget per gate command; past it the run is stopped and reported as failed. */
export const GATE_MAX_BUFFER_BYTES = 10 * 1024 * 1024;

const DEFAULT_GATE_TIMEOUT_MS = 120_000;
/** An engine compile, an editor boot or a game run takes minutes. */
export const ENGINE_GATE_TIMEOUT_MS = 30 * 60 * 1000;

/** How long a gate of this type may run before it is stopped. */
export function gateTimeoutMs(type: VerificationGate['type'] | undefined): number {
  return type?.startsWith('ue-') || type?.startsWith('godot-') ? ENGINE_GATE_TIMEOUT_MS : DEFAULT_GATE_TIMEOUT_MS;
}

/**
 * How an evidence file looks right now. Taken before and after a run: the same stamp means this
 * run did not write it, so whatever it says was said by an earlier run at the same path.
 */
export function fileStamp(filePath: string): string | null {
  try {
    const s = fs.statSync(filePath);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return null;
  }
}

export interface GateCommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  /** The command ran past its limit and was stopped: its exit code says nothing about the code. */
  timedOut: boolean;
}

/**
 * Run a gate's command to its end or its limit. Node's own `timeout` stops only the shell `exec`
 * starts, so a hung compile kept running beside every later gate; the whole tree is stopped here,
 * and the result says it timed out instead of reading like a failing exit code.
 */
export function runGateCommand(command: string, cwd: string, timeoutMs: number = DEFAULT_GATE_TIMEOUT_MS): Promise<GateCommandResult> {
  return new Promise((resolve) => {
    let timedOut = false;
    const proc = exec(command, { cwd, maxBuffer: GATE_MAX_BUFFER_BYTES }, (error, stdout, stderr) => {
      clearTimeout(timer);
      const out = { stdout: stdout ?? '', stderr: stderr ?? '' };
      if (timedOut) {
        resolve({ stdout: out.stdout, stderr: [out.stderr, stopped].filter(Boolean).join('\n'), exitCode: 1, timedOut: true });
        return;
      }
      // A spawn failure carries a string code; only a numeric code is an exit status.
      resolve({ ...out, exitCode: typeof error?.code === 'number' ? error.code : (error ? 1 : 0), timedOut: false });
    });
    const stopped = `Command timed out: stopped after ${Math.round(timeoutMs / 1000)} s with everything it had started.`;
    const timer = setTimeout(() => {
      timedOut = true;
      void killProcessTree(proc, { posixSignal: 'SIGKILL' }).then(() => {
        // A survivor that still holds the pipes would keep the callback from firing: let go of them.
        proc.stdout?.destroy();
        proc.stderr?.destroy();
      });
    }, timeoutMs);
  });
}
