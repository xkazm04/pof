'use client';

/**
 * What the side pane does when it changes what it shows: a quest begins at its top, a list comes back where it was left,
 * and focus goes on in the pane when the button that had it is gone (`FloorApp` would send it to the start of the page).
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { viewOf } from './session';

export function usePane({ gameId, paneRef, scrollRef, quest, list }: {
  gameId: string;
  paneRef: RefObject<HTMLElement | null>;
  /** What scrolls: the pane, or the whole room on a phone. */
  scrollRef: RefObject<HTMLElement | null>;
  quest: string | null;
  /** The list shown without a quest; `null` when there is none in the pane's place (a phone's board). */
  list: string | null;
}): void {
  const was = useRef<{ quest: string | null; list: string | null } | null>(null);
  useLayoutEffect(() => {
    if (!scrollRef.current) return;
    if (quest) scrollRef.current.scrollTop = 0;
    else if (list !== null) scrollRef.current.scrollTop = viewOf(gameId).paneTop;
  }, [gameId, scrollRef, quest, list]);
  useLayoutEffect(() => {
    const before = was.current, pane = paneRef.current, on = document.activeElement;
    was.current = { quest, list };
    if (!before || !pane || (before.quest === quest && before.list === list) || (on && on !== document.body)) return;
    const left = before.quest === null ? undefined : [...pane.querySelectorAll<HTMLElement>('[data-row-quest]')].find((el) => el.dataset.rowQuest === before.quest);
    ((quest ? undefined : left) ?? pane.querySelector<HTMLElement>('h2'))?.focus({ preventScroll: true });
  }, [paneRef, quest, list]);
}
