'use client';

/** The combat test of a game, for the places outside the lab that lead into it (a room's door, a record's page). */
import type { CombatResult, FloorCombat } from '@/lib/floor/model/combat';
import type { Result } from '@/types/result';
import { ok } from '@/types/result';
import type { FloorSource } from '../data/floorSource';
import { useFloorRead } from '../shared/useFloorRead';

/** A source that can not tell of one (part of a source) has none. */
const load = (source: FloorSource, gameId: string): Promise<Result<FloorCombat | null, string>> => (typeof source.combat === 'function' ? source.combat(gameId) : Promise.resolve(ok(null)));
const peek = (source: FloorSource, gameId: string) => source.peek?.combat?.(gameId);
const loadNothing = async (): Promise<Result<FloorCombat | null, string>> => ok(null);
const peekNothing = () => null;

/** The newest test run, or `undefined`: none, not read yet, or nobody `wanted` to know (nothing is read then). */
export function useCombatTest(source: FloorSource, gameId: string, wanted: boolean): CombatResult | undefined {
  const { read } = useFloorRead<FloorCombat | null>(source, gameId, wanted ? load : loadNothing, wanted ? peek : peekNothing);
  return wanted && read && 'data' in read ? read.data?.results[0] : undefined;
}
