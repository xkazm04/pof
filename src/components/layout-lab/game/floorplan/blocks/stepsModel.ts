/** The steps block's types and the words under a stop. */
import type { ViewBlock, ViewItemState } from '@pof-std/contracts';
import { STATE_WORD } from './StateGlyph';

export type StepsB = Extract<ViewBlock, { type: 'steps' }>;
export type StepItem = StepsB['items'][number];

/** The words under a stop: its note, else its state ("built" reads better than "done" on a route). */
export function stopWord(it: StepItem): string {
  if (it.note) return it.note;
  const s: ViewItemState = it.state ?? 'info';
  return s === 'done' ? 'built' : s === 'info' ? '' : STATE_WORD[s];
}
