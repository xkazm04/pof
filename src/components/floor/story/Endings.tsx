'use client';

/** The endings of the imported story, each with the quests that lead straight to it. */
import type { StoryEndingItem, StoryQuest } from '@/lib/floor/model/story';
import { count } from './model';
import { Capped } from './QuestList';
import { QuestLinks } from './QuestLinks';
import s from './Story.module.css';

export function Endings({ endings, by, onPick }: { endings: readonly StoryEndingItem[]; by: ReadonlyMap<string, StoryQuest>; onPick: (id: string) => void }) {
  return (
    <section className={s.sec} data-role="story-endings">
      <h3>{count(endings.length, 'ending')}</h3>
      <Capped items={endings} cap={5} render={(e) => (
        <div key={e.id} className={s.choice} data-ending={e.id}>
          <p><b>{e.name}</b></p>
          {e.from.length > 0 && <p>Straight from <QuestLinks ids={e.from} more={e.more} by={by} onPick={onPick} /></p>}
          {e.unreached && <p className={s.verdict}>No way leads here.</p>}
          {!e.unreached && !e.from.length && <p className={s.quiet}>No quest leads straight to it.</p>}
        </div>
      )} />
    </section>
  );
}
