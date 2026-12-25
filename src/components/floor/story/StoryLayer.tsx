'use client';

/** The Story map's layer in the shell: memoised, so typing in Find or a message never redraws the board. */
import { memo } from 'react';
import { STORY_ROOM } from '@/lib/floor/story/room';
import type { FloorSource } from '../data/floorSource';
import StoryRoom from './StoryRoom';
import { held } from '../shell/held';

const Room = held('The Story map', StoryRoom);

export const StoryLayer = memo(function StoryLayer({ className, ...p }: { className: string; source: FloorSource; gameId: string; chosen: string | null; onBack: () => void }) {
  return (
    <div key={`${p.gameId}:${STORY_ROOM}`} className={className} tabIndex={-1} data-current-layer>
      <Room {...p} />
    </div>
  );
});
