'use client';

/** A quest as a row to press; `Capped` shows a few of a list of them and then the rest. */
import type { StoryQuest } from '@/lib/floor/model/story';
import { markLook } from './markLook';
import s from './Story.module.css';
import b from './Board.module.css';

export { Capped } from '../shared/Capped';

export function QuestRow({ q, sub, onPick }: { q: StoryQuest; sub: string; onPick: (id: string) => void }) {
  const { look, sign } = markLook(q);
  return (
    <button type="button" className={s.row} data-row-quest={q.id} onClick={() => onPick(q.id)}>
      <span className={`${b.mark} ${b.small}`} data-look={look} aria-hidden="true">{sign}</span>
      <span><b>{q.title}</b><small>{sub}</small></span>
    </button>
  );
}
