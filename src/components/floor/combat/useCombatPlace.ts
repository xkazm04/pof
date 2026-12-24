'use client';

/**
 * What the shell needs to know about the Combat lab: whether the address is on it, what is chosen there, and what Esc does.
 * A chosen pair, weapon or enemy is the lab's selection, never a record page.
 */
import { useMemo } from 'react';
import { COMBAT_ROOM } from '@/lib/floor/combat/room';
import type { FloorAt } from '@/lib/floor/url';
import { usePhone } from '../shared/usePhone';
import { choose, chosenOf } from './place';

export const COMBAT_TITLE = 'Combat lab';
/** The place itself: what the shell reads by where a chosen thing must not be looked up as a record. */
const COMBAT_PLACE: FloorAt = { layer: 'room', room: COMBAT_ROOM };

export function useCombatPlace(at: FloorAt) {
  const inCombat = (at.layer === 'room' || at.layer === 'item') && at.room === COMBAT_ROOM;
  const chosen = useMemo(() => chosenOf(at), [at]);
  const phone = usePhone();
  const esc = chosen ? (phone ? 'Back' : 'Clear selection') : 'Floor Plan';
  return { inCombat, chosen, esc, recordAt: inCombat ? COMBAT_PLACE : at, stepBack: (leave: () => void) => (chosen ? choose(null) : leave()) };
}
