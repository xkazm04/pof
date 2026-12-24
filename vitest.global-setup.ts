import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeMarker } from './scripts/storage/scratch.mjs';

/**
 * Where the test suite's SQLite lives.
 *
 * `src/lib/db.ts` resolves `process.env.POF_DB_PATH || ~/.pof/pof.db`, and until now the
 * override was per-test opt-in — which meant every suite that forgot it wrote into the
 * OPERATOR'S REAL DATABASE. It was not hypothetical: on 2026-08-19 the live DB held 344
 * `pipeline_artifacts`, 114 `judge_verdicts`, 255 `judge_verdict_history` and 383
 * `pipeline_artifact_revisions` rows belonging to synthetic harness entities, the newest of
 * them stamped minutes after a `npm run validate` gate run. Two-fifths of the artifact table
 * was test residue that every reader had to skip.
 *
 * `vitest.config.ts` feeds this into `test.env`, which vitest applies to every worker BEFORE
 * any module in it loads — so no import order can bypass it, unlike a `setupFiles` assignment
 * that races `import '@/lib/db'`. Files that set their own `vi.hoisted` override still win;
 * this is the floor, not a ceiling.
 *
 * It lies in the folder of this run, so two runs in this shared checkout cannot fight over one SQLite file. Each worker then
 * narrows it to its own file (`pof-test-<pid>-w<pool>.db`, set by `vitest.worker-env.ts`) so parallel files in ONE run do not
 * share a database either.
 */
export function testDbPath(): string {
  return path.join(runTempDir(), `pof-test-${process.pid}.db`);
}

/** The temp folder of the computer. Read once: the tests of a run get another one (`tempEnv`). */
const TEMP = os.tmpdir();
const RUNS = path.join(TEMP, 'pof-vitest');

/**
 * The temp folder of this run, which every test gets as its `os.tmpdir()`. A run deletes it at its end, so a test may make folders
 * and leave them. Before, a full run left about 340 of them (13,425 on 2026-12-24).
 */
export function runTempDir(): string {
  return path.join(RUNS, `run-${process.pid}`);
}

/** What makes `os.tmpdir()` that folder, in a worker and in every program a test starts, on Windows and elsewhere. */
export function tempEnv(): Record<string, string> {
  const dir = runTempDir();
  return { TEMP: dir, TMP: dir, TMPDIR: dir };
}

/** A run that was killed leaves its folder. After this long no run is still going. */
export const STALE_RUN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

/** Which entries of `pof-vitest/` are folders of a killed run: never this run's own, never a younger one. */
export function selectStaleRuns(entries: ReadonlyArray<{ name: string; mtimeMs: number }>, nowMs: number, ownPid: number = process.pid): string[] {
  return entries.filter(({ name, mtimeMs }) => /^run-\d+$/.test(name) && name !== `run-${ownPid}` && nowMs - mtimeMs > STALE_RUN_MIN_AGE_MS).map((e) => e.name);
}

function sweepStaleRuns(): void {
  try {
    const entries = fs.readdirSync(RUNS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => ({ name: d.name, mtimeMs: fs.statSync(path.join(RUNS, d.name)).mtimeMs }));
    for (const name of selectStaleRuns(entries, Date.now())) removeDir(path.join(RUNS, name));
  } catch { /* a sweep is a backstop, never a failure */ }
}

/** Best effort: Windows keeps a file that a program still holds. The folder is then old enough for a later run's sweep. */
function removeDir(dir: string): void {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* the sweep has it later */ }
}

/** The operator's database, the one `db.ts` falls back to: its folder is never swept. `db-containment.test.ts` proves no test reaches it. */
function realDbPath(): string {
  return path.join(os.homedir(), '.pof', 'pof.db');
}

/** Leftover per-file throwaway DBs: `pof-test-<name>[-<pid>].db` plus SQLite's -wal/-shm sidecars. */
const STALE_TEST_DB_NAME = /^pof-test-.*\.db(-wal|-shm)?$/;

/** A sweep candidate must be older than this, so a concurrent run in another worktree keeps its live files. */
export const STALE_TEST_DB_MIN_AGE_MS = 30 * 60 * 1000;

/**
 * Which entries of the OS temp dir are leftover throwaway test DBs safe to delete.
 *
 * Many suites key their DB by pid alone (`pof-test-<name>-<pid>.db`) and never delete it; Windows
 * reuses pids, so a later run can reopen an earlier run's rows. Pure on purpose — names and
 * mtimes in, names out — so the selection is unit-testable without a disk.
 *
 * Never selects: a name that is not a bare file name (no separators, so nothing outside the temp
 * dir), anything not matching the pattern (`pof.db`, the `pof-vitest/` dir), anything not older
 * than the age floor, or this run's own floor DB (`pof-test-<pid>…`).
 */
export function selectStaleTestDbs(
  entries: ReadonlyArray<{ name: string; mtimeMs: number }>,
  nowMs: number,
  ownPid: number = process.pid,
): string[] {
  const ownStem = `pof-test-${ownPid}`;
  return entries
    .filter(({ name, mtimeMs }) => {
      if (name !== path.basename(name) || !STALE_TEST_DB_NAME.test(name)) return false;
      if (name.startsWith(`${ownStem}.db`) || name.startsWith(`${ownStem}-w`)) return false;
      return nowMs - mtimeMs > STALE_TEST_DB_MIN_AGE_MS;
    })
    .map((e) => e.name);
}

/** Delete stale throwaway DBs in the temp dir; returns how many went. Never throws. */
function sweepStaleTestDbs(): number {
  const dir = TEMP;
  // Defensive: never sweep the real DB's directory, whatever TEMP points at.
  if (path.resolve(dir) === path.dirname(realDbPath())) return 0;
  let deleted = 0;
  try {
    const entries: { name: string; mtimeMs: number }[] = [];
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!d.isFile()) continue;
      try { entries.push({ name: d.name, mtimeMs: fs.statSync(path.join(dir, d.name)).mtimeMs }); } catch { /* raced away */ }
    }
    for (const name of selectStaleTestDbs(entries, Date.now())) {
      try { fs.rmSync(path.join(dir, name), { force: true }); deleted++; } catch { /* EBUSY/EPERM: in use, leave it */ }
    }
  } catch { /* unreadable temp dir: a sweep is a backstop, never a failure */ }
  return deleted;
}

export default function setup() {
  // Windows reuses process ids: a killed run may have left a folder of this name, and a test must not read its rows.
  const dir = runTempDir();
  removeDir(dir);
  fs.mkdirSync(dir, { recursive: true });
  writeMarker(dir, { owner: 'vitest.global-setup.ts', purpose: 'temp folder of one vitest run', ttlDays: 1 });
  sweepStaleRuns();

  // Backstop for the pid-keyed per-file DBs that runs before 2026-12-24 left in the temp folder itself (see `selectStaleTestDbs`).
  const swept = sweepStaleTestDbs();
  if (swept) process.stdout.write(`[vitest.global-setup] swept ${swept} stale pof-test-* temp DB file(s)\n`);

  return () => removeDir(dir);
}
