'use client';

/**
 * The Combat lab as a place on the Floor Plan (`at=combat-lab`): reads the test runs through the `FloorSource` and shows the
 * grid, or why there is none.
 */
import type { FloorCombat } from '@/lib/floor/model/combat';
import shared from '../story/Story.module.css';
import type { FloorSource } from '../data/floorSource';
import { useFloorKeys } from '../keys';
import { useFloorRead } from '../shared/useFloorRead';
import { CombatMap } from './CombatMap';
import { CombatEmpty, CombatError, CombatLoading } from './CombatStates';
import type { Chosen } from './place';

const load = (source: FloorSource, gameId: string) => source.combat(gameId);
const peek = (source: FloorSource, gameId: string): FloorCombat | null | undefined => source.peek?.combat(gameId);

function BackKey({ onBack }: { onBack: () => void }) {
  useFloorKeys({ scopes: ['map', 'room'], surfaces: { room: 'combat' } }, { 'combat.back': onBack });
  return null;
}

export default function CombatRoom({ source, gameId, chosen, onBack }: { source: FloorSource; gameId: string; chosen: Chosen | null; onBack: () => void }) {
  const { read, retry } = useFloorRead<FloorCombat | null>(source, gameId, load, peek);
  const combat = read && 'data' in read ? read.data : null;
  if (combat?.results.length) return <CombatMap key={gameId} combat={combat} source={source} gameId={gameId} chosen={chosen} onBack={onBack} />;
  return (
    <section className={shared.room} data-testid="floor-combat" aria-label="Combat lab">
      <BackKey onBack={onBack} />
      {!read ? <CombatLoading gameId={gameId} /> : 'error' in read ? <CombatError error={read.error} onRetry={retry} /> : <CombatEmpty gameId={gameId} combat={combat} />}
    </section>
  );
}
