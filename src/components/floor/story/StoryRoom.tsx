'use client';

/**
 * The Story map as a place on the Floor Plan (`at=story-map`): reads the story through the `FloorSource`, starting from
 * what is held, and keeps what it shows when a later check fails.
 */
import type { FloorStory } from '@/lib/floor/model/story';
import type { FloorSource } from '../data/floorSource';
import { useFloorKeys } from '../keys';
import { useFloorRead } from '../shared/useFloorRead';
import { StoryMap } from './StoryMap';
import { ProblemActions, QuestActions } from './TellStory';
import { StoryEmpty, StoryError, StoryLoading, StoryNoted } from './StoryStates';
import { AddStoryFile } from './file/AddStoryFile';
import { PlaySection } from './play/PlaySection';
import { usePlay } from './play/usePlay';
import s from './Story.module.css';

type Read = { story: FloorStory | null } | { error: string };

const load = (source: FloorSource, gameId: string) => source.story(gameId);
const peek = (source: FloorSource, gameId: string) => source.peek?.story(gameId);

export function useStory(source: FloorSource, gameId: string): { read: Read | null; retry: () => void } {
  const { read, retry } = useFloorRead<FloorStory | null>(source, gameId, load, peek);
  return { read: read && 'data' in read ? { story: read.data } : read, retry };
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
      playPane={imported ? (pick) => <PlaySection play={play} onPick={pick} /> : undefined}
      actions={(q) => <QuestActions key={q.id} q={q} leads={play.byQuest.get(q.id)} source={source} gameId={gameId} />}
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
