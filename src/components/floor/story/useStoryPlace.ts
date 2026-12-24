'use client';

/**
 * What the shell needs to know about the Story map: whether the address is on it, which quest is chosen there, what it is
 * called, and what Esc does. A chosen quest is the map's selection, never a record page.
 */
import { STORY_ROOM } from '@/lib/floor/story/room';
import type { FloorAt } from '@/lib/floor/url';
import { stepBack, usePhone } from './place';
import { useStoryFilter } from './session';

export const STORY_TITLE = 'Story map';
export { STORY_ROOM };
/** The place itself: what the shell reads by where a chosen quest must not be looked up as a record. */
const STORY_PLACE: FloorAt = { layer: 'room', room: STORY_ROOM };

export function useStoryPlace(at: FloorAt, gameId: string) {
  const inStory = (at.layer === 'room' || (at.layer === 'item' && at.kind === 'quest')) && at.room === STORY_ROOM;
  const quest = inStory && at.layer === 'item' ? at.key : null;
  const filtered = useStoryFilter(gameId) !== null;
  const phone = usePhone();
  const esc = quest ? (phone ? 'Back' : 'Clear selection') : filtered ? 'Show all' : 'Floor Plan';
  // The footer names the place where a room would name its wing.
  const foot = inStory ? { wing: { label: STORY_TITLE } } : {};
  return { inStory, quest, esc, foot, recordAt: inStory ? STORY_PLACE : at, stepBack: (leave: () => void) => stepBack(gameId, quest, leave) };
}
