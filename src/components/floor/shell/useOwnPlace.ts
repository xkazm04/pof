'use client';

/**
 * The places of the Floor Plan that are neither a room of records nor the lore: the Story map and the Combat lab. What
 * the shell reads about the one that is open, the same for both.
 */
import { useCombatPlace, COMBAT_TITLE } from '../combat/useCombatPlace';
import { useStoryPlace, STORY_ROOM, STORY_TITLE } from '../story/useStoryPlace';
import { COMBAT_ROOM } from '@/lib/floor/combat/room';
import type { FloorAt } from '@/lib/floor/url';
import type { KeySurface } from '../keys';

export interface OwnPlace { id: string; title: string; surface: KeySurface; esc: string; stepBack: (leave: () => void) => void }

export function useOwnPlace(at: FloorAt, gameId: string) {
  const story = useStoryPlace(at, gameId);
  const combat = useCombatPlace(at);
  const own: OwnPlace | null = story.inStory ? { id: STORY_ROOM, title: STORY_TITLE, surface: 'story', esc: story.esc, stepBack: story.stepBack }
    : combat.inCombat ? { id: COMBAT_ROOM, title: COMBAT_TITLE, surface: 'combat', esc: combat.esc, stepBack: combat.stepBack } : null;
  return {
    own, quest: story.quest, chosen: combat.chosen,
    /** The place a record's name is looked up by: a selection of an own place is no record. */
    recordAt: story.inStory ? story.recordAt : combat.recordAt,
    // The footer names the place where a room would name its wing.
    foot: own ? { wing: { label: own.title } } : {},
  };
}
