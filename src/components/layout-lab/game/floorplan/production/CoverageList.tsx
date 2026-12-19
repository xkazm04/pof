'use client';

/** Items with their state, in words and a mark: the rows of a character's facet or an inventory group. */
import type { CoverageState } from '@pof-std/contracts';

export const COVERAGE_WORD: Record<CoverageState, string> = { done: 'Done', partial: 'Partial', todo: 'To do', na: 'n/a' };

export function CoverageList({ items, extra }: { items: { name: string; state: CoverageState; note?: string }[]; extra?: (i: number) => string | undefined }) {
  return (
    <ul className="fp-covlist">
      {items.map((it, i) => (
        <li key={`${it.name}-${i}`} data-s={it.state}>
          <i aria-hidden className="fp-covdot" data-s={it.state} />
          <span className="fp-covlist-name">{it.name}</span>
          <span className="fp-covlist-state">{COVERAGE_WORD[it.state]}</span>
          <span className="fp-covlist-note">{[extra?.(i), it.note].filter(Boolean).join(' · ')}</span>
        </li>
      ))}
    </ul>
  );
}
