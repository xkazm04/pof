import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import setupRunFolder, { runFolder } from './src/__tests__/helpers/run-folder';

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
 * The file sits in the run's own folder (`helpers/run-folder.ts`), so two runs in this shared checkout never meet.
 * Each worker then narrows it to its own file (`pof-test-<pid>-w<pool>.db`, set by `vitest.worker-env.ts`) so
 * parallel files in ONE run do not share a database either.
 */
export function testDbPath(): string {
  return path.join(runFolder(), `pof-test-${process.pid}.db`);
}

/** The operator's database, the one `db.ts` falls back to: its folder is never swept. `db-containment.test.ts` proves no test reaches it. */
function realDbPath(): string {
  return path.join(os.homedir(), '.pof', 'pof.db');
}

/** Throwaway DBs that runs before the run folder left loose in the temp dir: `pof-test-<name>[-<pid>].db` plus SQLite's -wal/-shm sidecars. */
const STALE_TEST_DB_NAME = /^pof-test-.*\.db(-wal|-shm)?$/;

/** A sweep candidate must be older than this, so a concurrent run in another worktree keeps its live files. */
export const STALE_TEST_DB_MIN_AGE_MS = 30 * 60 * 1000;

/**
 * Which entries of the OS temp dir are leftover throwaway test DBs safe to delete.
 *
 * Many suites key their DB by pid alone (`pof-test-<name>-<pid>.db`) and never delete it. Today those land in the
 * run folder and go with it; this clears what runs without one left. Pure on purpose — names and
 * mtimes in, names out — so the selection is unit-testable without a disk.
 *
 * Never selects: a name that is not a bare file name (no separators, so nothing outside the temp
 * dir), anything not matching the pattern (`pof.db`, a folder such as `pof-run-<pid>`), anything
 * not older than the age floor, or this run's own DBs (`pof-test-<pid>…`).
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
  const dir = os.tmpdir();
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
  // Loose test DBs first, while `os.tmpdir()` is still the real one; then this run's folder, which holds its
  // databases and everything its tests make, and goes when the run ends.
  if (process.env.POF_TEST_RUN_CLAIMED !== String(process.pid)) {
    process.stdout.write(`[vitest.global-setup] swept ${sweepStaleTestDbs()} stale pof-test-* temp DB file(s)\n`);
  }
  return setupRunFolder();
}
