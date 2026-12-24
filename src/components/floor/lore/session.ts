/**
 * How the reader left the board (search, filters, order, scroll), kept per game for this browser session: opening a
 * record and coming back lands where the reading stopped. Never stored; the address carries only the selection.
 */
import type { Sec, Show } from '@/lib/floor/lore/model';

export interface BoardView {
  q: string;
  show: Show;
  ord: 'story' | 'holes';
  fsort: { sec: Sec; key: string } | null;
  top: number;
  holesBy: 'order' | 'kind';
  /** The row that was selected when the room was left ('' none): the focus goes back to it. */
  row: string;
}
export const FRESH: BoardView = { q: '', show: 'all', ord: 'story', fsort: null, top: 0, holesBy: 'order', row: '' };

const views = new Map<string, BoardView>();
export const recallView = (gameId: string): BoardView => views.get(gameId) ?? FRESH;
export const keepView = (gameId: string, v: BoardView): void => { views.set(gameId, v); };
export const forgetViews = (): void => views.clear();
