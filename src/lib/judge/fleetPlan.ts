/**
 * Judge-fleet planning: what to re-judge, and how many at once (pure).
 *
 * Re-running the fleet re-judged EVERYTHING at Opus/high, fully serially — including steps whose
 * content had not changed since their last verdict, even though the verdict already records a
 * content hash saying exactly that. This module holds the two decisions that fixes:
 *
 *  1. {@link judgeSkipDecision} — may a stored verdict stand in for a fresh judgment?
 *  2. {@link runPool} — a bounded worker pool, matching the deep-eval engine's existing pattern
 *     (these are real CLI processes; unbounded fan-out is not an option).
 *
 * Both are pure/injectable so the harness's behaviour is provable without spawning a judge.
 */

import { classifyBinding } from './bindingRule';
import { stepContentHash } from './contentHash';

/** The subset of a stored `JudgeVerdict` the skip decision reads. */
export interface PriorVerdict {
  judge: string;
  verdict: 'pass' | 'fail';
  score: number;
  contentHash?: string;
  rubricVersion?: number;
}

export interface SkipDecision {
  /** True when the stored verdict still binds to this content and a re-judge would buy nothing. */
  skip: boolean;
  /**
   * Why — ALWAYS populated, for both outcomes. Skipping must be VISIBLE: a skipped step that
   * printed nothing would be indistinguishable from a judged one in a run's output.
   */
  reason: string;
  /** Machine-readable cause behind `reason`, so a planner can group without parsing prose. */
  bucket: SkipBucket;
}

/** Why a step is (or is not) re-judged: the category behind a {@link SkipDecision.reason}. */
export type SkipBucket = 'forced' | 'never' | 'scheme' | 'rubric' | 'content' | 'unchanged';

/**
 * Decide whether a step can reuse its stored verdict.
 *
 * Deliberately conservative — every uncertainty judges. In particular:
 *
 * - **Never on timestamp.** The binding is the content hash and nothing else.
 * - **A non-comparable hash MUST re-judge.** `content_hash` was added late and the scheme has
 *   already bumped (v1→v2), so a legacy/absent/older-scheme hash was computed under a DIFFERENT
 *   rule. Comparing across schemes would silently skip work on content nobody has judged.
 * - **A rubric bump re-judges.** A verdict scored under an older rubric is not the verdict the
 *   current rubric would give, so it cannot stand in for one.
 *
 * The worst case of a false "unchanged" is one skipped re-judge; the worst case of a false
 * "changed" is one wasted Opus draw. Both are cheap — a WRONG skip that let an unjudged step
 * read as judged is not, hence the asymmetry.
 */
export function judgeSkipDecision(input: {
  data: Record<string, unknown> | undefined | null;
  prior: PriorVerdict | undefined;
  rubricVersion: number;
  force?: boolean;
}): SkipDecision {
  if (input.force) return { skip: false, reason: 'forced re-judge (--rejudge)', bucket: 'forced' };
  const prior = input.prior;
  if (!prior) return { skip: false, reason: 'never judged', bucket: 'never' };
  const now = stepContentHash(input.data ?? {});
  const binding = classifyBinding({ recordedHash: prior.contentHash, currentHash: now, timestampFallback: 'none' });
  if (binding.state === 'unknown') {
    return {
      skip: false,
      bucket: 'scheme',
      reason: prior.contentHash
        ? `verdict's content hash predates the current scheme (${prior.contentHash.split('-')[0]})`
        : 'verdict has no content binding',
    };
  }
  if ((prior.rubricVersion ?? 1) !== input.rubricVersion) {
    return { skip: false, bucket: 'rubric', reason: `verdict scored under rubric v${prior.rubricVersion ?? 1}, now v${input.rubricVersion}` };
  }
  if (binding.state === 'stale') return { skip: false, bucket: 'content', reason: 'content changed since the verdict' };
  return {
    skip: true,
    bucket: 'unchanged',
    reason: `unchanged since verdict ${prior.verdict.toUpperCase()} ${prior.score} (rubric v${input.rubricVersion}, hash ${now})`,
  };
}

/** Key a verdict/artifact pair the way `judge_verdicts`' primary key does. */
export function verdictKey(entityId: string, step: string, judge: string): string {
  return `${entityId}\u0000${step}\u0000${judge}`;
}

/** Index stored verdicts for O(1) lookup by (entity, step, judge class). */
export function indexVerdicts(
  verdicts: Array<PriorVerdict & { entityId: string; step: string }>,
): Map<string, PriorVerdict> {
  const m = new Map<string, PriorVerdict>();
  for (const v of verdicts) m.set(verdictKey(v.entityId, v.step, v.judge), v);
  return m;
}

/**
 * The default worker count. Matches the bounded pool the deep-eval engine already runs
 * (`src/lib/evaluator/deep-eval-engine.ts`) — a deliberate ceiling, not a tuning knob: each
 * worker holds a real Claude CLI process.
 */
export const DEFAULT_JUDGE_CONCURRENCY = 4;

export { runPool } from '@/lib/run-pool';

/** What a drained pool run actually did — the numbers a truthful stop report needs. */
export interface DrainPoolOutcome<R> {
  /** Input-ordered results; an item that was never started is `null`. */
  results: (R | null)[];
  /** Items a worker claimed and ran to completion. */
  started: number;
  /** Items never claimed, because the stop had already tripped. */
  unstarted: number;
  /**
   * How many claimed items were STILL RUNNING when a worker first observed the stop. This is
   * the overshoot width: the work the stop could not prevent, capped by `limit`.
   */
  drainedAtStop: number;
  /** True when a worker observed `stopRequested()` (whether or not anything remained). */
  stopped: boolean;
}

/**
 * {@link runPool} with a STATED stop policy: **drain, never kill**.
 *
 * A budget gate that only refuses unscheduled work overshoots by up to the pool width, and the
 * old harness neither bounded nor reported that. This pool makes the behaviour deliberate:
 *
 *  - Before claiming its next item a worker asks `stopRequested()`; if the stop has tripped it
 *    claims nothing more, so no NEW spawn is ever created after the ceiling is hit.
 *  - Items already claimed are AWAITED to completion. They are not cancelled, because a judge
 *    draw's cost only arrives in the CLI's closing JSON envelope — killing it mid-flight would
 *    still burn the tokens while making the spend unmeasurable, and a half-read stdout could be
 *    parsed into a partial verdict. A counted overshoot beats an invisible one.
 *  - The overshoot width is RETURNED (`drainedAtStop`) so the caller can report it instead of
 *    implying the ceiling held.
 */
export async function runDrainPool<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
  opts: { stopRequested: () => boolean },
): Promise<DrainPoolOutcome<R>> {
  const width = Math.max(1, Math.min(Math.floor(limit) || 1, items.length || 1));
  const out = new Array<R | null>(items.length).fill(null);
  let next = 0, started = 0, active = 0, stopped = false;
  let drainedAtStop: number | null = null;
  async function worker(): Promise<void> {
    for (;;) {
      if (opts.stopRequested()) {
        stopped = true;
        // First observation wins: the number of draws in flight at that instant is the
        // overshoot the ceiling could not prevent.
        if (drainedAtStop === null) drainedAtStop = active;
        return;
      }
      const i = next++;
      if (i >= items.length) return;
      started++;
      active++;
      try {
        out[i] = await fn(items[i], i);
      } finally {
        active--;
      }
    }
  }
  await Promise.all(Array.from({ length: width }, worker));
  return { results: out, started, unstarted: items.length - started, drainedAtStop: drainedAtStop ?? 0, stopped };
}
