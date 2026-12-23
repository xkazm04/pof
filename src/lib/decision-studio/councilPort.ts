/**
 * The Studio's one door into the council (`@/lib/council/runner`, built by the council package). Everything the
 * Studio needs from it goes through here, so the service is tested with this module mocked and a change in the
 * runner's surface touches one file.
 */
import { cancelRun, getRun, revealRun, startRun, waitForRun } from '@/lib/council/runner';
import { drawn, findPreset, seatsFrom } from '@/lib/council/presets';
import type { CouncilRun, CouncilRunInput, Seat } from '@/lib/council/types';
import { logger } from '@/lib/logger';

/** The seats of a named preset in a drawn order (every Studio round is blind), or `null` when there is no such preset. */
export function presetSeats(presetId: string): Seat[] | null {
  const p = findPreset(presetId);
  return p ? seatsFrom(drawn(p.seats)) : null;
}

/** `onEnd` is called once this process saw the run finish (a restart loses it; the next list lands the run). */
export function startCouncilRun(input: CouncilRunInput, onEnd?: () => void): CouncilRun {
  const run = startRun(input);
  if (onEnd) {
    waitForRun(run.id).then(() => onEnd())
      .catch((e) => logger.warn(`[decision-studio] the end of council run ${run.id} was not handled: ${e instanceof Error ? e.message : String(e)}`));
  }
  return run;
}

/** The run with seat identity (the Studio stores it and hides it itself while a round is blind). */
export function readCouncilRun(runId: string): CouncilRun | null {
  return getRun(runId, { reveal: true }) ?? null;
}

/** Stop a run whose round can no longer land. Answers at once; the seats are ended in the background. */
export function stopCouncilRun(runId: string): void {
  cancelRun(runId).then(
    (r) => { if (!r.ok) logger.warn(`[decision-studio] council run ${runId} was not stopped: ${r.error}`); },
    (e) => logger.warn(`[decision-studio] council run ${runId} was not stopped: ${e instanceof Error ? e.message : String(e)}`),
  );
}

export function revealCouncilRun(runId: string): void {
  revealRun(runId);
}
