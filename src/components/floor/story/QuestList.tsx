'use client';

/** A quest as a row to press, and a list of them that shows a few and then the rest. */
import { useState, type ReactNode } from 'react';
import type { StoryQuest } from '@/lib/floor/model/story';
import { markLook } from './markLook';
import s from './Story.module.css';
import b from './Board.module.css';

export function QuestRow({ q, sub, onPick }: { q: StoryQuest; sub: string; onPick: (id: string) => void }) {
  const { look, sign } = markLook(q);
  return (
    <button type="button" className={s.row} data-row-quest={q.id} onClick={() => onPick(q.id)}>
      <span className={`${b.mark} ${b.small}`} data-look={look} aria-hidden="true">{sign}</span>
      <span><b>{q.title}</b><small>{sub}</small></span>
    </button>
  );
}

/** The first `cap` of `items`, then "Show N more". */
export function Capped<T>({ items, cap, render }: { items: readonly T[]; cap: number; render: (x: T) => ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      {(all ? items : items.slice(0, cap)).map(render)}
      {items.length > cap && (
        <button type="button" className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${items.length - cap} more`}</button>
      )}
    </>
  );
}
