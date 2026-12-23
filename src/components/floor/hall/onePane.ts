/**
 * The Hall on a phone shows one pane at a time: the list, or the matter with a way back to it. Which one is the
 * address's word (`at=hall` or a section = the list, `at=hall/<kind>:<id>` = that matter), so a link, Back and a
 * reload agree. `data-pane` on the Hall's root carries it to the styles; a wider window has no such attribute.
 */
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import type { HallKind } from '@/lib/floor/url';

export type HallPane = 'list' | 'matter' | 'empty';

/** Under this width the list and a readable matter do not fit side by side. The header folds at the same width. */
const QUERY = '(max-width: 720px)';
const media = (): MediaQueryList | null => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null);

export const onePaneNow = (): boolean => media()?.matches === true;
function subscribe(cb: () => void): () => void {
  const m = media();
  m?.addEventListener('change', cb);
  return () => m?.removeEventListener('change', cb);
}

/** The address names something to read, not a section of the list. */
export const isMatter = (item: { kind: HallKind } | undefined | null): boolean => !!item && item.kind !== 'section';

/** An empty view shows its message and what to do next; a search that found nothing stays on the list, where it is typed. */
export function paneOf(item: { kind: HallKind } | undefined, view: { active: boolean; search: string }): HallPane {
  if (!view.active) return view.search ? 'list' : 'empty';
  return isMatter(item) ? 'matter' : 'list';
}

/** Writes the pane on the Hall's root while only one fits, and says which; null in a window that shows both. */
export function usePane(root: RefObject<HTMLElement | null>, pane: HallPane): HallPane | null {
  const one = useSyncExternalStore(subscribe, onePaneNow, () => false);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !one) return;
    el.setAttribute('data-pane', pane);
    return () => el.removeAttribute('data-pane');
  }, [root, one, pane]);
  // The pane that went away held the focus: it moves to the question, or back to the row that was open.
  const last = useRef(pane);
  useEffect(() => {
    const was = last.current;
    last.current = pane;
    if (!one || was === pane) return;
    root.current?.querySelector<HTMLElement>(pane === 'matter' ? '#hall-question' : '[data-role="hall-docket-item"][aria-current="true"]')?.focus({ preventScroll: true });
  }, [root, one, pane]);
  return one ? pane : null;
}
