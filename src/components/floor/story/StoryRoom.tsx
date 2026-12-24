'use client';

/**
 * The Story map as a place on the Floor Plan (`at=story-map`): reads the story through the `FloorSource`, starting from
 * what is held, and keeps what it shows when a later check fails.
 */
import { useCallback, useEffect, useState } from 'react';
import type { FloorStory } from '@/lib/floor/model/story';
import { subscribeFloor, type FloorSource } from '../data/floorSource';
import { useFloorKeys } from '../keys';
import { StoryMap } from './StoryMap';
import { ProblemActions, QuestActions } from './TellStory';
import { StoryEmpty, StoryError, StoryLoading, StoryNoted } from './StoryStates';
import { AddStoryFile } from './file/AddStoryFile';
import { PlaySection } from './play/PlaySection';
import { usePlay } from './play/usePlay';
import s from './Story.module.css';

type Read = { story: FloorStory | null } | { error: string };

export function useStory(source: FloorSource, gameId: string): { read: Read | null; retry: () => void } {
  const [got, setGot] = useState<{ gameId: string; read: Read } | null>(null);
  const [tries, setTries] = useState(0);
  const mine = got?.gameId === gameId ? got.read : null;
  const held = mine ? undefined : source.peek?.story(gameId);
  useEffect(() => {
    let live = true;
    const look = () => {
      void source.story(gameId).then((r) => {
        if (!live) return;
        setGot((was) => {
          if (r.ok) return { gameId, read: { story: r.data } };
          return was?.gameId === gameId && 'story' in was.read ? was : { gameId, read: { error: r.error } };
        });
      });
    };
    look();
    const stop = subscribeFloor(gameId, look);
    return () => { live = false; stop(); };
  }, [source, gameId, tries]);
  const retry = useCallback(() => { setGot(null); setTries((n) => n + 1); }, []);
  return { read: mine ?? (held !== undefined ? { story: held } : null), retry };
}

function BackKey({ onBack }: { onBack: () => void }) {
  useFloorKeys({ scopes: ['map', 'room'], surfaces: { room: 'story' } }, { 'story.back': onBack });
  return null;
}

/** The board with its play-through: held here so that the following goes on while a quest is chosen. */
function Played({ story, source, gameId, chosen, onBack }: { story: FloorStory; source: FloorSource; gameId: string; chosen: string | null; onBack: () => void }) {
  const play = usePlay(gameId, story.imported);
  const { imported } = story;
  return (
    <StoryMap story={story} chosen={chosen} onBack={onBack} leads={play.byQuest} addFile={<AddStoryFile gameId={gameId} />}
      playPane={imported ? (pick) => <PlaySection play={play} name={imported.name} onPick={pick} /> : undefined}
      actions={(q) => <QuestActions key={q.id} q={q} source={source} gameId={gameId} />}
      problemActions={(p, first) => <ProblemActions p={p} first={first} source={source} gameId={gameId} />} />
  );
}

export default function StoryRoom({ source, gameId, chosen, onBack }: { source: FloorSource; gameId: string; chosen: string | null; onBack: () => void }) {
  const { read, retry } = useStory(source, gameId);
  if (read && 'story' in read && read.story?.quests.length) {
    return <Played key={gameId} story={read.story} source={source} gameId={gameId} chosen={chosen} onBack={onBack} />;
  }
  return (
    <section className={s.room} data-testid="floor-story" aria-label="Story map">
      <BackKey onBack={onBack} />
      {!read ? <StoryLoading gameId={gameId} /> : 'error' in read ? <StoryError error={read.error} onRetry={retry} />
        : read.story?.notes.length ? <StoryNoted gameId={gameId} notes={read.story.notes} onRetry={retry} /> : <StoryEmpty gameId={gameId} />}
    </section>
  );
}
