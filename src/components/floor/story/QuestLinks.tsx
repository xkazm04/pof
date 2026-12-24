'use client';

/** Quests named inside a sentence, each pressable. */
import type { ReactNode } from 'react';
import type { StoryQuest } from '@/lib/floor/model/story';
import s from './Story.module.css';

export function QuestLinks({ ids, by, onPick, more, parts }: {
  ids?: readonly string[]; by: ReadonlyMap<string, StoryQuest>; onPick: (id: string) => void; more?: number; parts?: readonly string[];
}) {
  const items: ReactNode[] = [
    ...(ids ?? []).flatMap((id) => { const q = by.get(id); return q ? [<button key={id} type="button" className={s.link} data-to={id} onClick={() => onPick(id)}>{q.title}</button>] : []; }),
    ...(parts ?? []).map((p, i) => <span key={`part-${i}`}>{p}</span>),
    ...(more ? [<span key="more">{more} more</span>] : []),
  ];
  return <>{items.map((item, i) => [i ? ', ' : '', item])}</>;
}
