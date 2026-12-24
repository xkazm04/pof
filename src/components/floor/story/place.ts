/**
 * Choosing a quest and stepping back, as one history model with the shell (`shell/route.ts`). The address holds the
 * chosen quest. On a desktop choosing replaces; on a phone the quest is a pane of its own, so it is a step Back undoes.
 */
import { useSyncExternalStore } from 'react';
import { STORY_ROOM } from '@/lib/floor/story/room';
import type { FloorAt } from '@/lib/floor/url';
import { onePaneNow } from '../hall/onePane';
import { navigate, navigateBack } from '../shell/route';
import { changeView, viewOf } from './session';

export const storyAt = (quest: string | null): FloorAt =>
  (quest ? { layer: 'item', room: STORY_ROOM, kind: 'quest', key: quest } : { layer: 'room', room: STORY_ROOM });

export function chooseQuest(quest: string | null): void {
  const phone = onePaneNow();
  if (!quest) { if (phone) navigateBack(storyAt(null)); else navigate(storyAt(null), 'replace'); return; }
  navigate(storyAt(quest), phone ? 'push' : 'replace');
}

/** Esc, one step: the chosen quest, then the filter, then the map is left. */
export function stepBack(gameId: string, chosen: string | null, leave: () => void): void {
  if (chosen) chooseQuest(null);
  else if (viewOf(gameId).filter) changeView(gameId, { filter: null });
  else leave();
}

function subscribeWidth(cb: () => void): () => void {
  const m = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 720px)') : null;
  m?.addEventListener('change', cb);
  return () => m?.removeEventListener('change', cb);
}
/** One pane at a time (a phone). */
export const usePhone = (): boolean => useSyncExternalStore(subscribeWidth, onePaneNow, () => false);
