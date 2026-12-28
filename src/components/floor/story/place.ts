/**
 * Choosing a quest and stepping back, as one history model with the shell (`shell/route.ts`). The address holds the
 * chosen quest. On a desktop choosing replaces; on a phone the quest is a pane of its own, so it is a step Back undoes.
 */
import { STORY_ROOM } from '@/lib/floor/story/room';
import type { FloorAt } from '@/lib/floor/url';
import { onePaneNow } from '../hall/onePane';
import { navigate, navigateBack } from '../shell/route';
import { changeView, viewOf } from './session';

export { usePhone } from '../shared/usePhone';

export const storyAt = (quest: string | null): FloorAt =>
  (quest ? { layer: 'item', room: STORY_ROOM, kind: 'quest', key: quest } : { layer: 'room', room: STORY_ROOM });

export function chooseQuest(quest: string | null): void {
  const phone = onePaneNow();
  if (!quest) { if (phone) navigateBack(storyAt(null)); else navigate(storyAt(null), 'replace'); return; }
  navigate(storyAt(quest), phone ? 'push' : 'replace');
}

/** From one quest of a list to the next: a sideways step, so Back on a phone returns to the list, not through every quest. */
export const stepToQuest = (quest: string, fromQuest: boolean): void => (fromQuest ? navigate(storyAt(quest), 'replace') : chooseQuest(quest));

/** Esc, one step: the chosen quest, then the filter, then the map is left. */
export function stepBack(gameId: string, chosen: string | null, leave: () => void): void {
  if (chosen) chooseQuest(null);
  else if (viewOf(gameId).filter) changeView(gameId, { filter: null, paneTop: 0 });
  else leave();
}
