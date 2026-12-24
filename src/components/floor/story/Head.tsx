'use client';

/** The map's heading: how much there is, the chips that count and filter, the search, and where it was read. */
import { useId, useMemo, type ReactNode, type RefObject } from 'react';
import type { FloorStory, StoryQuest } from '@/lib/floor/model/story';
import { chipsOf, count, FOUND_MAX, type Filter, type Names } from './model';
import { QuestRow } from './QuestList';
import s from './Story.module.css';

export function Head({ story, filter, onFilter, text, onText, found, names, onPick, inputRef, addFile }: {
  story: FloorStory; filter: Filter | null; onFilter: (f: Filter | null) => void;
  text: string; onText: (t: string) => void; found: readonly StoryQuest[]; names: Names; onPick: (id: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  addFile?: ReactNode;
}) {
  const id = useId();
  const chips = useMemo(() => chipsOf(story.quests), [story]);
  const storylines = new Set(story.quests.flatMap((q) => (q.line === null ? [] : [q.line]))).size;
  return (
    <header className={s.head} data-role="story-head">
      <div className={s.title}>
        <h1>Story map</h1>
        <p>{count(story.quests.length, 'quest')}{storylines ? ` in ${count(storylines, 'storyline')}` : ''}</p>
        <details className={s.sources}>
          <summary>Sources{story.notes.length ? `, ${count(story.notes.length, 'note')}` : ''}</summary>
          <div>
            {story.notes.map((n) => <p key={n} data-role="story-note">{n}</p>)}
            <p>Read from:</p>
            <ul>{story.sources.map((x) => <li key={x}>{x}</li>)}</ul>
            {addFile}
          </div>
        </details>
      </div>
      <div className={s.chips} role="group" aria-label="Show only">
        {chips.map((c) => (
          <button key={c.id} type="button" className={s.chip} data-chip={c.id} aria-pressed={filter === c.id} onClick={() => onFilter(filter === c.id ? null : c.id)}>
            {c.label} <b>{c.n.toLocaleString('en-US')}</b>
          </button>
        ))}
      </div>
      <div className={s.find}>
        <input ref={inputRef} type="search" value={text} placeholder="Find a quest, a person or a place" aria-label="Find a quest, a person or a place"
          aria-controls={text ? id : undefined} aria-keyshortcuts="f" onChange={(e) => onText(e.target.value)} />
        {text.trim() ? (
          <div id={id} className={s.hits} data-role="story-hits">
            {found.slice(0, FOUND_MAX).map((q) => <QuestRow key={q.id} q={q} sub={`${names.act(q)} \u00b7 ${names.line(q)}`} onPick={onPick} />)}
            {!found.length && <p role="status">No quest with these words.</p>}
            {found.length > FOUND_MAX && <p role="status">and {count(found.length - FOUND_MAX, 'more', 'more')}: add a word</p>}
          </div>
        ) : null}
      </div>
    </header>
  );
}
