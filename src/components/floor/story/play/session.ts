/**
 * The play-through of each game, for this browser session: the job being played, then its leads. Leaving the map and
 * coming back follows the same job. Never stored: the server keeps jobs in memory only.
 */
import { useSyncExternalStore } from 'react';
import type { StoryPlay } from '@/lib/floor/model/storyPlay';
import type { WalkStart } from './useStoryWalk';

export interface PlayState {
  job: WalkStart | null;
  /** The finished job whose leads are still to be read. */
  finished: string | null;
  leads: StoryPlay | null;
  /** Why the finished play-through could not be read. */
  error: string | null;
}
const NONE: PlayState = { job: null, finished: null, leads: null, error: null };

const games = new Map<string, PlayState>();
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export const playOf = (gameId: string): PlayState => games.get(gameId) ?? NONE;
export function changePlay(gameId: string, patch: Partial<PlayState>): void {
  games.set(gameId, { ...playOf(gameId), ...patch });
  for (const cb of listeners) cb();
}
export const usePlayState = (gameId: string): PlayState => useSyncExternalStore(subscribe, () => playOf(gameId), () => NONE);
export const forgetPlays = (): void => games.clear();
