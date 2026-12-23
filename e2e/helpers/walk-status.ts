import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * THE WALK-SUCCESS SIGNAL.
 *
 * Rule 5 says every pipeline is e2e-walked, but the only `validate`-time guard
 * (`pipeline-e2e-coverage.test.ts`) could assert *registration hygiene* — sections, seeds,
 * documented skips — never that a walk actually SUCCEEDED. So the walker could rot for
 * weeks (or grade against a polluted local DB) while `validate` stayed green.
 *
 * The walker therefore records, in this committed file, which pipelines it last walked
 * green. The guard reads it and fails when a registered, non-skipped pipeline is absent —
 * turning "added/changed a pipeline and never walked it" into a red `validate`.
 *
 * Written only after a FULL run (see `writeWalkStatus`), so a `--grep`'d subset can never
 * shrink the record into a false "these are all the pipelines that pass".
 */
export const WALK_STATUS_PATH = resolve(process.cwd(), 'e2e', 'walk-status.json');

/** The last run of a walk written for one pipeline (`WALKER_SKIP` names it). */
export interface ReferenceWalk {
  /** ISO timestamp of that run. */
  at: string;
  passed: boolean;
  /** The step labels it walked, in order. */
  steps: string[];
}

export interface WalkStatus {
  /** ISO timestamp of the last full walker run. */
  generatedAt: string;
  /** Catalog ids whose walk test passed in that run, sorted. */
  walked: string[];
  /** The `WALKER_SKIP` map as it stood for that run (catalogId -> documented reason). */
  skipped: Record<string, string>;
  /** Pipelines the general walk skips that have a walk of their own, by catalog id. Absent until one has run. */
  reference?: Record<string, ReferenceWalk>;
}

export function readWalkStatus(): WalkStatus | null {
  try {
    return JSON.parse(readFileSync(WALK_STATUS_PATH, 'utf8')) as WalkStatus;
  } catch {
    return null;
  }
}

/**
 * Record a completed run. `expected` is every non-skipped registered pipeline; when the run
 * did not cover all of them (a `--grep`/`--shard` subset) the file is left untouched, so a
 * partial run can never be mistaken for a full green walk.
 *
 * Returns whether it wrote.
 */
export function writeWalkStatus(walked: Set<string>, expected: string[], skipped: Record<string, string>): boolean {
  if (expected.some((id) => !walked.has(id))) return false;
  const reference = readWalkStatus()?.reference;
  save({
    generatedAt: new Date().toISOString(),
    walked: [...walked].sort(),
    skipped,
    ...(reference ? { reference } : {}),
  });
  return true;
}

function save(status: WalkStatus): void {
  writeFileSync(WALK_STATUS_PATH, `${JSON.stringify(status, null, 2)}\n`, 'utf8');
}

/**
 * Record the last run of a pipeline's own walk. A failed run is recorded too: without it the last green
 * run would keep `validate` green over a walk that broke. Returns whether it wrote (there must be a
 * general record to add to).
 */
export function writeReferenceWalk(catalogId: string, steps: readonly string[], passed: boolean): boolean {
  const status = readWalkStatus();
  if (!status) return false;
  save({ ...status, reference: { ...status.reference, [catalogId]: { at: new Date().toISOString(), passed, steps: [...steps] } } });
  return true;
}

/** Why a recorded walk no longer vouches for a pipeline with these steps, or null. Pure. */
export function referenceWalkProblem(walk: ReferenceWalk, steps: readonly string[]): string | null {
  if (!walk.passed) return `its last walk (${walk.at}) failed`;
  const added = steps.filter((s) => !walk.steps.includes(s));
  const gone = walk.steps.filter((s) => !steps.includes(s));
  if (added.length || gone.length) {
    return `its steps changed since the walk of ${walk.at}: ${[...added.map((s) => `+ ${s}`), ...gone.map((s) => `- ${s}`)].join(', ')}`;
  }
  return steps.every((s, i) => s === walk.steps[i]) ? null : `the order of its steps changed since the walk of ${walk.at}`;
}
