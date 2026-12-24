'use client';

/** What each choice of a quest changes: what is asked, where each answer goes, and what it matters for. */
import type { StoryChoice, StoryQuest } from '@/lib/floor/model/story';
import { Capped } from './QuestList';
import { QuestLinks } from './QuestLinks';
import s from './Story.module.css';

const VERDICT = { ending: 'It decides an ending.', later: 'It changes something later.', nothing: 'It changes nothing later.' } as const;

function Choice({ c, by, onPick }: { c: StoryChoice; by: ReadonlyMap<string, StoryQuest>; onPick: (id: string) => void }) {
  return (
    <div className={s.choice} data-choice={c.verdict ?? 'unsaid'}>
      <p><b>{c.ask}</b></p>
      <ul>
        {c.answers.map((a, i) => (
          <li key={i}>
            {a.say}
            {(a.to?.length || a.parts?.length) ? <small>Leads to <QuestLinks ids={a.to} parts={a.parts} by={by} onPick={onPick} /></small> : null}
            {a.opens?.length ? <small>Opens the ending: {a.opens.join(', ')}</small> : null}
            {a.closes?.length ? <small>Closes the ending: {a.closes.join(', ')}</small> : null}
          </li>
        ))}
      </ul>
      {c.verdict && <p className={s.verdict}>{VERDICT[c.verdict]}</p>}
      {c.on?.length ? <p>Later quests that depend on it: <QuestLinks ids={c.on} more={c.more} by={by} onPick={onPick} /></p> : null}
      {c.here && <p>Something later in this quest depends on it.</p>}
      {c.unsaid && <p className={s.quiet}>It also changes something this page can not put into words.</p>}
    </div>
  );
}

export function Choices({ choices, by, onPick }: { choices: readonly StoryChoice[]; by: ReadonlyMap<string, StoryQuest>; onPick: (id: string) => void }) {
  return (
    <section className={s.sec} data-list="What each choice changes">
      <h3>What each choice changes</h3>
      <Capped items={choices.map((c, i) => ({ c, i }))} cap={6} render={({ c, i }) => <Choice key={i} c={c} by={by} onPick={onPick} />} />
    </section>
  );
}
