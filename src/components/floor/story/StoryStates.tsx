'use client';

/** The map without a board: being read, not readable, and no quest recorded yet. */
import { SlowRead } from '../shell/SlowRead';
import { thoughtMemory, useCanHand } from '../thoughts/thoughtMemory';
import { askForQuests } from './ask';
import { CopyButton } from '../shared/CopyButton';
import { AddStoryFile } from './file/AddStoryFile';
import s from './Story.module.css';

export function StoryLoading({ gameId }: { gameId: string }) {
  return (
    <div className={s.blank} role="status" aria-busy="true">
      <p>Reading the story{'\u2026'}</p>
      <SlowRead what={gameId} />
    </div>
  );
}

export function StoryError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className={s.blank} role="alert" data-empty="error">
      <h1>The story could not be read</h1>
      <p>The rest of the Floor Plan is not affected. The server answered: {error}</p>
      <button type="button" className={s.button} onClick={onRetry}>Try again</button>
    </div>
  );
}

/** A source is there and gave no quest: its own words say why, so this is not "nothing recorded". */
export function StoryNoted({ gameId, notes, onRetry }: { gameId: string; notes: readonly string[]; onRetry: () => void }) {
  return (
    <div className={s.blank} data-empty="noted">
      <h1>Story map</h1>
      <p>{'No quest could be put on the map. The story\u2019s own sources say why:'}</p>
      <ul>{notes.map((n) => <li key={n} data-role="story-note">{n}</li>)}</ul>
      <button type="button" className={s.button} onClick={onRetry}>Read it again</button>
      <AddStoryFile gameId={gameId} />
    </div>
  );
}

export function StoryEmpty({ gameId }: { gameId: string }) {
  const can = useCanHand(gameId);
  return (
    <div className={s.blank} data-empty="">
      <h1>Story map</h1>
      <p>No quest is recorded for this game yet, so there is nothing to put on the map.</p>
      <p>The agent that works on the game has to write its quests and story scenes into Poof: each with its title, act, place, storyline and what comes before it.</p>
      <CopyButton label="Copy the request for your agent" text={askForQuests(gameId)} />
      {can && <button type="button" className={s.button} onClick={() => thoughtMemory.change(gameId, { asked: true })}>Send a thought about it</button>}
      <p>Or, when the story was written in a tool that exports it, add that file.</p>
      <AddStoryFile gameId={gameId} />
    </div>
  );
}
