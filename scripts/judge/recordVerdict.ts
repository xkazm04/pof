/**
 * What becomes of a judge draw after it was paid for: the app stores the verdict or it does not, and the run's
 * summary and exit code say which. readiness/sweep-v4.mjs retries a pair only when the run did not exit 0, so a
 * verdict that is not on record must never be counted as judged.
 */
import { appData } from '../app.mjs';

/** Exit code of a run in which at least one target ended without a verdict on record. */
export const EXIT_NOT_RECORDED = 5;

export interface JudgeOutcome {
  /** The verdict line of a target whose verdict the app stored. */
  verdict?: string;
  /** Why a target ended without a verdict on record. */
  error?: string;
  skipped?: string;
  dry?: string;
}

/** Store one verdict. Returns null when the app has it, else the reason it does not. Never throws: the other targets go on. */
export async function storeVerdict(origin: string, headers: Record<string, string>, body: unknown): Promise<string | null> {
  try {
    await appData(`${origin}/api/judge-verdicts`, { method: 'POST', headers, body: JSON.stringify(body) });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Count what is on record and what is not. Skipped and dry targets are neither. */
export function tallyOutcomes(results: readonly (JudgeOutcome | null | undefined)[]): { judged: number; notRecorded: number } {
  let judged = 0;
  let notRecorded = 0;
  for (const r of results) {
    if (r?.error) notRecorded++;
    else if (r?.verdict) judged++;
  }
  return { judged, notRecorded };
}

/** The end of a run that did not hit the budget stop: the summary's count and the exit code. */
export function runOutcome({ judged, notRecorded }: { judged: number; notRecorded: number }): { line: string; exitCode: number } {
  return {
    line: `${judged} judged${notRecorded ? `, ${notRecorded} without a verdict on record` : ''}`,
    exitCode: notRecorded ? EXIT_NOT_RECORDED : 0,
  };
}
