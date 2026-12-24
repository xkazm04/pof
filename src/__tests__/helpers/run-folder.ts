/**
 * One folder of its own for each test run, in the OS temp dir. The run's TEMP points into it, so everything its tests
 * and their child processes make there goes when the run ends. A run that was killed leaves its folder; a later run
 * removes it once it is a day old and its process is gone. Nothing without this module's marker is ever removed.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { MARKER, readMarker, writeMarker } from '../../../scripts/storage/scratch.mjs';

export const RUN_NAME = /^pof-run-(\d+)$/;
export const RUN_OWNER = 'poof-test-run';
export const DEAD_RUN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * This process's run folder. The first call fixes it in the environment: after `claimRunFolder` moves TEMP into it,
 * `os.tmpdir()` is the folder itself. A nested run has another pid and so gets its own, inside its parent's.
 */
export function runFolder(): string {
  const [pid, ...rest] = (process.env.POF_TEST_RUN ?? '').split('|');
  if (pid === String(process.pid)) return rest.join('|');
  const dir = path.join(os.tmpdir(), `pof-run-${process.pid}`);
  process.env.POF_TEST_RUN = `${process.pid}|${dir}`;
  return dir;
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Removes links (and junctions) as themselves first, so the recursive removal has none to walk through. */
function unlinkLinks(dir: string): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      try { fs.unlinkSync(at); } catch { fs.rmdirSync(at); }
    } else if (entry.isDirectory()) unlinkLinks(at);
  }
}

/** Removes one run folder directly under `tmpRoot` that carries the marker. Returns why not, or null when it went. */
export function removeRunFolder(tmpRoot: string, dir: string): string | null {
  try {
    if (!RUN_NAME.test(path.basename(dir))) return 'not a run folder name';
    const stat = fs.lstatSync(dir);
    if (stat.isSymbolicLink() || !stat.isDirectory()) return 'not a real folder';
    if (path.dirname(fs.realpathSync(dir)).toLowerCase() !== fs.realpathSync(tmpRoot).toLowerCase()) return 'not directly in the temp dir';
    const marker = readMarker(dir);
    if (!marker.ok || marker.marker.owner !== RUN_OWNER) return 'no test-run marker';
    unlinkLinks(dir);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Removes the folders of runs that ended without cleaning up: older than a day, and no process has their pid. */
export function removeDeadRuns(tmpRoot: string, now = Date.now(), alive: (pid: number) => boolean = isAlive): string[] {
  const removed: string[] = [];
  let names: string[];
  try { names = fs.readdirSync(tmpRoot); } catch { return removed; }
  for (const name of names) {
    const pid = RUN_NAME.exec(name)?.[1];
    if (!pid || alive(Number(pid))) continue;
    const marker = readMarker(path.join(tmpRoot, name));
    if (!marker.ok || now - Date.parse(marker.marker.createdAt) < DEAD_RUN_MIN_AGE_MS) continue;
    if (removeRunFolder(tmpRoot, path.join(tmpRoot, name)) === null) removed.push(name);
  }
  return removed;
}

/** Makes `dir` empty and marked, and points this process's TEMP (and so every worker's and child's) into it. */
export function claimRunFolder(dir: string): void {
  // A folder of the same name is what an earlier process with this pid left.
  if (fs.existsSync(path.join(dir, MARKER))) removeRunFolder(path.dirname(dir), dir);
  fs.mkdirSync(dir, { recursive: true });
  writeMarker(dir, { owner: RUN_OWNER, purpose: `test run of process ${process.pid}`, ttlDays: 1, createdBy: 'src/__tests__/helpers/run-folder.ts' });
  for (const key of ['TEMP', 'TMP', 'TMPDIR']) process.env[key] = dir;
}

/** A vitest `globalSetup` for any config: the run folder and nothing else. Returns the teardown. */
export default function setupRunFolder(): (() => void) | void {
  // Vitest calls a setup once per project of one process: the first claims the folder and removes it.
  if (process.env.POF_TEST_RUN_CLAIMED === String(process.pid)) return;
  process.env.POF_TEST_RUN_CLAIMED = String(process.pid);
  const dir = runFolder();
  const tmpRoot = path.dirname(dir);
  const dead = removeDeadRuns(tmpRoot);
  if (dead.length) process.stdout.write(`[run-folder] removed ${dead.length} folder(s) of runs that were killed\n`);
  const before = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR };
  claimRunFolder(dir);
  return () => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    delete process.env.POF_TEST_RUN_CLAIMED;
    if (process.env.KEEP_TMP === '1') return void process.stdout.write(`[run-folder] KEEP_TMP: kept ${dir}\n`);
    const left = removeRunFolder(tmpRoot, dir);
    if (left) process.stdout.write(`[run-folder] left ${dir} for a later run: ${left}\n`);
  };
}
