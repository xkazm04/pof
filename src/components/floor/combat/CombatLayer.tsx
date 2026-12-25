'use client';

/** The Combat lab's layer in the shell: memoised, so typing in Find or a message never redraws the grid. */
import { memo } from 'react';
import { COMBAT_ROOM } from '@/lib/floor/combat/room';
import type { FloorSource } from '../data/floorSource';
import CombatRoom from './CombatRoom';
import type { Chosen } from './place';
import { held } from '../shell/held';

const Room = held('The Combat lab', CombatRoom);

export const CombatLayer = memo(function CombatLayer({ className, ...p }: { className: string; source: FloorSource; gameId: string; chosen: Chosen | null; onBack: () => void }) {
  return (
    <div key={`${p.gameId}:${COMBAT_ROOM}`} className={className} tabIndex={-1} data-current-layer>
      <Room {...p} />
    </div>
  );
});
