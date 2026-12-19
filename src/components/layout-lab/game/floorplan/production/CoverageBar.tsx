'use client';

/**
 * One tally drawn as a track (`Tally` in `productionModel`): done solid, partial hatched, to-do outlined, each segment
 * sized by its count. The words say it too ("5 of 9 done, 2 partial"), so the shape never carries meaning alone.
 */
import type { Tally } from '../productionModel';

export function tallyWords(t: Tally): string {
  if (t.total === 0) return 'nothing planned';
  return `${t.done} of ${t.total} done${t.partial ? `, ${t.partial} partial` : ''}`;
}

export function CoverageBar({ t, label, size = 'md' }: { t: Tally; label: string; size?: 'sm' | 'md' }) {
  const words = `${label}: ${tallyWords(t)}`;
  return (
    <span className="fp-cov" data-size={size} role="img" aria-label={words} title={words} data-empty={t.total === 0 || undefined}>
      {t.done > 0 && <i data-s="done" style={{ flexGrow: t.done }} />}
      {t.partial > 0 && <i data-s="partial" style={{ flexGrow: t.partial }} />}
      {t.todo > 0 && <i data-s="todo" style={{ flexGrow: t.todo }} />}
    </span>
  );
}

/** "5/9": done over what applies. */
export const ratio = (t: Tally) => (t.total ? `${t.done}/${t.total}` : '–');
