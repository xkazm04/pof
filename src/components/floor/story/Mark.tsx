'use client';

/**
 * One quest on the board. Memoised on plain values, so choosing a quest redraws only the marks whose relation changed.
 * It has no handler of its own: the board hears every press. The tab stop is moved by the board, never by React.
 */
import { memo } from 'react';
import type { StoryQuest } from '@/lib/floor/model/story';
import { markLook } from './markLook';
import s from './Board.module.css';

export type Rel = 'me' | 'needs' | 'opens';

export const Mark = memo(function Mark({ q, label, col, rel, dim, led }: { q: StoryQuest; label: string; col: number; rel?: Rel; dim: boolean; led?: boolean }) {
  const { look, sign } = markLook(q);
  return (
    <button type="button" className={s.mark} data-q={q.id} data-nav="" data-c={col} data-look={look} data-rel={rel} data-dim={dim || undefined} data-lead={led || undefined}
      aria-label={label} aria-current={rel === 'me' || undefined} tabIndex={-1}>{sign}</button>
  );
});
