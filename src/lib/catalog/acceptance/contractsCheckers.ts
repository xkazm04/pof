/**
 * The `contracts` row's checkers: the quest checks of `lib/games/quests/questChecks.ts`, over a stored artifact.
 *
 * A slice that is not a folder read (`source: 'awaiting-sync'`, a stub produce on an entity the sync never wrote)
 * DEFERS at L3 and never passes: the truth is produced out of band by the `/gta --quest` protocol and the sync.
 */
import type { Checker } from './types';
import { checkQuestStep, QUEST_CHECKS } from '@/lib/games/quests/questChecks';
import type { ContractSnapshot, ContractStepKey } from '@/lib/games/quests/questSnapshot';

function sliceChecker<K extends ContractStepKey>(key: K): Checker {
  return (data) => {
    const slice = data[key] as ({ source?: unknown; note?: unknown } & ContractSnapshot[K]) | undefined;
    if (!slice || typeof slice !== 'object' || slice.source !== 'quest-folder') {
      const note = typeof slice?.note === 'string' ? slice.note : 'no quest package mirrored into this step';
      return { label: QUEST_CHECKS[key].label, tier: 'L3', status: 'deferred', detail: 'awaiting quest sync', reason: `awaiting quest sync — ${note}` };
    }
    return checkQuestStep(key, slice);
  };
}

/** One checker per step key. */
export const CONTRACT_CHECKERS: Readonly<Record<ContractStepKey, Checker>> = {
  council: sliceChecker('council'),
  plan: sliceChecker('plan'),
  guards: sliceChecker('guards'),
  package: sliceChecker('package'),
  inGame: sliceChecker('inGame'),
};
