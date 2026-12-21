/**
 * The words for a room that shows entries made for another game (`sharedRows` counts them). Client-safe: the plan's
 * tooltip, the room's note and the footer say the same sentence.
 */
export interface FloorShared {
  /** Rows made for another game, of all rows the room lists. */
  entries: number;
  of: number;
  /** The games they were made for, most rows first; empty when no registered game claims them. */
  madeFor: string[];
}

export const SHARED_WORD = 'Shared catalog';

/** Every row is another game's: the room's counts and steps say nothing about this game. */
export const wholeShared = (s: FloorShared | undefined): boolean => !!s && s.entries === s.of;

export function sharedNote(s: FloorShared): string {
  const who = s.madeFor.length ? s.madeFor.join(' and ') : 'another game';
  return wholeShared(s) ? `These entries were made for ${who}` : `${s.entries} of ${s.of} entries were made for ${who}`;
}
