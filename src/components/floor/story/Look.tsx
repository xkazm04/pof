'use client';

/** The side pane with nothing chosen: what waits for the owner, what is wrong, and what nobody has recorded. */
import type { ReactNode } from 'react';
import type { FloorStory, StoryProblem, StoryQuest } from '@/lib/floor/model/story';
import { Endings } from './Endings';
import { count, type Names } from './model';
import { Capped, QuestRow } from './QuestList';
import { askForFacts } from './ask';
import { CopyButton } from '../shared/CopyButton';
import s from './Story.module.css';

const MISSING: readonly { key: keyof FloorStory['notRecorded']; say: (n: number) => string; what: string }[] = [
  { key: 'act', say: (n) => `${count(n, 'quest has', 'quests have')} no act`, what: 'the act each belongs to' },
  { key: 'place', say: (n) => `${count(n, 'quest has', 'quests have')} no place`, what: 'the place each happens in' },
  { key: 'line', say: (n) => `${count(n, 'quest has', 'quests have')} no storyline`, what: 'the storyline each belongs to' },
  { key: 'needs', say: (n) => `${count(n, 'quest has', 'quests have')} nothing recorded about what comes first`, what: 'what each needs first' },
  { key: 'order', say: (n) => `${count(n, 'act has', 'acts have')} no recorded place in the order of the acts, so a need of a later act may go unseen`, what: '' },
];

export function Look({ story, names, onPick, problemActions, play }: {
  story: FloorStory; names: Names; onPick: (id: string) => void;
  problemActions?: (p: StoryProblem, first: StoryQuest | undefined) => ReactNode;
  /** Playing through the imported story, with its leads: beside the problems, not one of them. */
  play?: ReactNode;
}) {
  const by = new Map(story.quests.map((q) => [q.id, q]));
  const you = story.quests.filter((q) => q.you);
  const lacks = MISSING.filter((m) => story.notRecorded[m.key] > 0);
  const row = (q: StoryQuest) => <QuestRow key={q.id} q={q} sub={`${names.act(q)} \u00b7 ${names.line(q)}`} onPick={onPick} />;
  const problem = (p: StoryProblem) => {
    const first = p.quests.map((id) => by.get(id)).find((q) => q !== undefined);
    return (
      <div key={p.id} className={s.problem} data-problem={p.id}>
        {first ? <button type="button" className={s.say} onClick={() => onPick(first.id)}>{p.say}</button> : <p className={s.say}>{p.say}</p>}
        {problemActions?.(p, first)}
      </div>
    );
  };
  return (
    <div data-role="story-look">
      <h2 tabIndex={-1}>What needs a look</h2>
      {!you.length && !story.problems.length && <p className={s.sec}>Nothing waits for you and nothing in the story is wrong.</p>}
      {you.length > 0 && (
        <section className={s.sec}>
          <h3>{count(you.length, 'quest waits', 'quests wait')} for you</h3>
          <Capped items={you} cap={5} render={row} />
        </section>
      )}
      {story.problems.length > 0 && (
        <section className={s.sec}>
          <h3>{count(story.problems.length, 'problem')}</h3>
          <Capped items={story.problems} cap={5} render={problem} />
        </section>
      )}
      {play}
      {story.endings?.length ? <Endings endings={story.endings} by={by} onPick={onPick} /> : null}
      {lacks.length > 0 && (
        <section className={s.sec} data-role="story-not-recorded">
          <h3>Not recorded</h3>
          <ul>{lacks.map((m) => <li key={m.key}>{m.say(story.notRecorded[m.key])}</li>)}</ul>
          <CopyButton label="Copy a request for your agent" text={askForFacts(story.gameId, lacks.flatMap((m) => m.what || []), story.notRecorded.order > 0)} />
        </section>
      )}
      <p className={s.muted}>Press any quest to see what it needs and what it opens.</p>
    </div>
  );
}
