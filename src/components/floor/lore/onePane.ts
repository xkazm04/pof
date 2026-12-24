/**
 * The lore room on a phone shows one pane at a time: the holes, the board, or the chosen entry (the pattern of
 * `hall/onePane.ts`). The selection stays the address's word; which pane shows is written on the history entry, with
 * the panes this session pushed under it, so the browser's Back and Esc step out the way the owner came in.
 */
import { useSyncExternalStore } from 'react';
import type { FloorAt } from '@/lib/floor/url';
import { onePaneNow } from '../hall/onePane';
import { navigate, subscribePlace } from '../shell/route';

export type Pane = 'holes' | 'board' | 'entry';
const LEVEL: Readonly<Record<Pane, number>> = { holes: 0, board: 1, entry: 2 };
const MARK = 'lorePane';
interface Mark { at: string; pane: Pane; trail: Pane[] }

const addressed = (): string => new URLSearchParams(window.location.search).get('at') ?? '';
/** This entry's mark; an entry that was copied to another address carries none. */
function readMark(): Mark | null {
  const st = window.history.state as Record<string, unknown> | null;
  const m = st?.[MARK] as Mark | undefined;
  return m && m.at === addressed() ? m : null;
}
function stamp(pane: Pane, trail: Pane[]): void {
  const mark: Mark = { at: addressed(), pane, trail };
  window.history.replaceState({ ...(window.history.state as object | null), [MARK]: mark }, '');
  window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
}
const paneFrom = (pane: Pane | undefined, selected: boolean): Pane => (pane === 'board' ? 'board' : selected ? 'entry' : 'holes');

const QUERY = '(max-width: 720px)';
function subscribeWidth(cb: () => void): () => void {
  const m = typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null;
  m?.addEventListener('change', cb);
  return () => m?.removeEventListener('change', cb);
}

/** `one`: only one pane fits. `pane`: which, given whether something is selected. */
export function useLorePane(selected: boolean): { one: boolean; pane: Pane } {
  const one = useSyncExternalStore(subscribeWidth, onePaneNow, () => false);
  const marked = useSyncExternalStore<Pane | ''>(subscribePlace, () => readMark()?.pane ?? '', () => '');
  return { one, pane: paneFrom(marked || undefined, selected) };
}

/**
 * Shows a pane. Going deeper pushes one entry at `to`; going out pops back to that pane when we pushed it, else this
 * entry becomes it. `write` puts the selection into the address; it is not called when an earlier entry already holds it.
 */
export function showPane(target: Pane, selected: boolean, to: FloorAt, write: () => void): void {
  const mark = readMark(), from = paneFrom(mark?.pane, selected), trail = mark?.trail ?? [];
  const under = trail.lastIndexOf(target);
  if (LEVEL[target] < LEVEL[from] && under >= 0) { window.history.go(under - trail.length); return; }
  const deeper = LEVEL[target] > LEVEL[from];
  if (deeper) navigate(to, 'push');
  write();
  stamp(target, deeper ? [...trail, from] : trail);
}

/** Esc: back to the pane this one was opened from, else one level out (entry, board, holes). */
export function stepOut(selected: boolean, here: FloorAt, clear: () => void): void {
  const mark = readMark();
  if (mark?.trail.length) { window.history.back(); return; }
  if (paneFrom(mark?.pane, selected) === 'entry') showPane('board', selected, here, () => {});
  else showPane('holes', selected, here, clear);
}
