/**
 * The one counting rule for a block's progress caption (checklist meter, steps spine): only `done` counts, `partial`
 * is named beside it, and nothing else (decided, info, failing, todo, missing) is ever counted as ready or built.
 */
import type { ViewItemState } from '@pof-std/contracts';

/** "7 of 10 ready · 2 partial", "1 of 4 built". */
export function progressWords(items: ReadonlyArray<{ state?: ViewItemState }>, verb: string): string {
  const done = items.filter((i) => i.state === 'done').length;
  const partial = items.filter((i) => i.state === 'partial').length;
  return `${done} of ${items.length} ${verb}${partial ? ` · ${partial} partial` : ''}`;
}

/** A bars block's caption at rest: its own title, else how many bars it draws. Never a sum the agent did not give. */
export function barsCaption(b: { title?: string; items: ReadonlyArray<unknown> }, drawn: number): string {
  if (b.title) return b.title;
  const n = b.items.length;
  return drawn < n ? `${drawn} of ${n} bars` : `${n} ${n === 1 ? 'bar' : 'bars'}`;
}
