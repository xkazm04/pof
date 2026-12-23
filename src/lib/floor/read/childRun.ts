/**
 * Server-only: the one place the page reads start a slow tool (`ffmpeg`, `git grep`), asynchronously. Tests put their
 * own runner in its place.
 */
import { execFile } from 'node:child_process';

export interface RunOpts { signal: AbortSignal; timeout: number; maxBuffer: number }
/** The tool's output. Rejects when it is missing, fails or runs too long; the error carries its exit code as `code`. */
export type ChildRun = (cmd: string, args: string[], opts: RunOpts) => Promise<Buffer>;

const real: ChildRun = (cmd, args, opts) => new Promise((resolve, reject) => {
  execFile(cmd, args, { ...opts, encoding: 'buffer', windowsHide: true }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
});

let run = real;
export const childRun: ChildRun = (cmd, args, opts) => run(cmd, args, opts);
/** Tests only; no argument puts the real one back. */
export const setChildRun = (next: ChildRun = real): void => { run = next; };
