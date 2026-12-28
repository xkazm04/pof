import { useCallback, useLayoutEffect, useRef, type UIEvent } from 'react';
import { changeView, viewOf } from './session';

/**
 * The scroll of the pane (on a phone, of the page): a thing just chosen shows its name and seconds first, and what the owner
 * comes back to is where they left it. Goes on the element that scrolls.
 */
export function usePaneScroll(gameId: string, place: string, phone: boolean) {
  const box = useRef<HTMLElement | null>(null);
  const ref = useCallback((el: HTMLElement | null) => { box.current = el; }, []);
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = viewOf(gameId).tops[place] ?? 0; }, [gameId, place, phone]);
  const onScroll = useCallback((e: UIEvent<HTMLElement>) => {
    if (e.target === e.currentTarget) changeView(gameId, { tops: { ...viewOf(gameId).tops, [place]: e.currentTarget.scrollTop } }, true);
  }, [gameId, place]);
  return { ref, onScroll };
}
