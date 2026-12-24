'use client';

/** The layer of the open place that has a board of its own. */
import { CombatLayer } from '../combat/CombatLayer';
import { StoryLayer } from '../story/StoryLayer';
import type { FloorSource } from '../data/floorSource';
import type { useOwnPlace } from './useOwnPlace';

export function OwnPlaceLayer({ place, ...p }: { place: ReturnType<typeof useOwnPlace>; className: string; source: FloorSource; gameId: string; onBack: () => void }) {
  if (place.own?.surface === 'story') return <StoryLayer {...p} chosen={place.quest} />;
  if (place.own?.surface === 'combat') return <CombatLayer {...p} chosen={place.chosen} />;
  return null;
}
