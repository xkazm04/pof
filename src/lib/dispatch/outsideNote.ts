/**
 * What the review card of a part says when its turn also changed something outside the thought's own folder (a fence
 * breach). It travels with the part's items, so the owner reads it where they answer; a part handed in again replaces
 * it. Pure.
 */
import type { ThoughtItem } from '@pof-std/contracts';

export const OUTSIDE_ITEM_ID = 'poof-outside-changes';
/** A part holds at most this many items, and a text item this much (`ThoughtPartSchema`, `ThoughtItemSchema`). */
const MAX_ITEMS = 12;
const MAX_TEXT = 8000;

export function withOutsideNote(items: readonly ThoughtItem[], what: string): ThoughtItem[] {
  const text = [
    'While this part was made, something outside the agent\'s own work folder changed too:',
    what,
    'Poof has not undone anything. Nothing goes on until you answer. If you approve this part, you tell the agent to carry on with things as they are now.',
  ].join('\n\n');
  const own = items.filter((i) => i.id !== OUTSIDE_ITEM_ID);
  // A full part has no room for one more: the words go on top of its first item.
  if (own.length >= MAX_ITEMS) {
    return own.map((i, n) => (n ? i : { ...i, text: `${text}\n\n---\n\n${i.text ?? ''}`.slice(0, MAX_TEXT) }));
  }
  return [{ id: OUTSIDE_ITEM_ID, label: 'Changed outside its work folder', type: 'text', text: text.slice(0, MAX_TEXT) }, ...own];
}
