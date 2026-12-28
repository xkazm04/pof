'use client';

/** The side pane under a filter: every quest it leaves on the board, act by act, with what the filter is about said of each. */
import type { FloorStory, StoryQuest } from '@/lib/floor/model/story';
import { count, filterWord, type Filter, type Names } from './model';
import { QuestRow } from './QuestList';
import s from './Story.module.css';

export function Listed({ story, filter, ids, names, onPick, onClose }: {
  story: FloorStory; filter: Filter; ids: readonly string[]; names: Names; onPick: (id: string) => void; onClose: () => void;
}) {
  const by = new Map(story.quests.map((q) => [q.id, q]));
  const acts = new Map<string, StoryQuest[]>();
  for (const id of ids) { const q = by.get(id); if (q) acts.set(names.act(q), [...(acts.get(names.act(q)) ?? []), q]); }
  const sub = (q: StoryQuest) => (filter === 'you' ? q.you?.say : filter === 'stuck' ? q.stuck?.say : undefined)
    ?? (q.kind === 'main' && q.place === null ? names.line(q) : `${names.line(q)} \u00b7 ${names.place(q)}`);
  return (
    <div data-role="story-listed">
      <button type="button" className={s.back} onClick={onClose}>{'\u2190'} What needs a look</button>
      <h2 tabIndex={-1}>{filterWord(filter)}</h2>
      <p className={s.muted} role="status">{count(ids.length, 'quest')}{ids.length > 1 && <span className={s.byKey}>. N steps through them.</span>}</p>
      {[...acts].map(([act, quests]) => (
        <section key={act} className={s.sec} data-act={act}>
          <h3>{act} <small>{quests.length.toLocaleString('en-US')}</small></h3>
          {quests.map((q) => <QuestRow key={q.id} q={q} sub={sub(q)} onPick={onPick} />)}
        </section>
      ))}
    </div>
  );
}
