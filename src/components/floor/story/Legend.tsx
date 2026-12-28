'use client';

/** What the marks on this board mean: the states that are there, the three that say something about a quest, and what a chosen one stands between. */
import { memo } from 'react';
import { COVERAGE_STATE, COVERAGE_STATES } from '@/lib/floor/states';
import type { StoryQuest } from '@/lib/floor/model/story';
import { markLook, type MarkLook } from './markLook';
import s from './Story.module.css';
import b from './Board.module.css';

export const Legend = memo(function Legend({ quests, led, chosen }: { quests: readonly StoryQuest[]; led?: boolean; chosen?: boolean }) {
  const there = new Set<MarkLook>(quests.map((q) => markLook(q).look));
  const entries: { look: MarkLook; sign: string; word: string }[] = [
    ...COVERAGE_STATES.map((k) => ({ look: k as MarkLook, sign: COVERAGE_STATE[k].glyph, word: COVERAGE_STATE[k].word })),
    { look: 'you', sign: '?', word: 'Waits for you' },
    { look: 'cause', sign: '!', word: 'Can not be reached: it is wrong itself' },
    { look: 'after', sign: '', word: 'Can not be reached: a quest before it is wrong' },
  ];
  return (
    <ul className={s.legend} data-role="story-legend" aria-label="What the marks mean">
      {entries.filter((e) => there.has(e.look)).map((e) => (
        <li key={e.look}><span className={`${b.mark} ${b.small}`} data-look={e.look} aria-hidden="true">{e.sign}</span>{e.word}</li>
      ))}
      {chosen && <li><span className={b.side} data-rel="needs" aria-hidden="true" />Comes before the chosen quest</li>}
      {chosen && <li><span className={b.side} data-rel="opens" aria-hidden="true" />Opened by it</li>}
      {led && <li><span className={`${b.mark} ${b.small}`} data-look="n/a" data-lead="" aria-hidden="true" />A lead from playing it through</li>}
    </ul>
  );
});
