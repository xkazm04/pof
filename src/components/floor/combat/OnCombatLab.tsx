'use client';

/** "In the Combat lab", on a weapon's and an enemy's own page: its row or column, when the newest test has it. */
import { COMBAT_ROOM } from '@/lib/floor/combat/room';
import type { FloorSource } from '../data/floorSource';
import { PlaceLink } from '../shared/PlaceLink';
import { combatAt } from './place';
import { changeView } from './session';
import { useCombatTest } from './useCombatTest';

interface Props { source: FloorSource; gameId: string; page: { kind: string; key: string }; className?: string }

/** A source that can not tell of a test (a page drawn over part of one) has no way to the lab. */
export function OnCombatLab(p: Props) {
  return typeof p.source?.combat === 'function' ? <Found {...p} /> : null;
}

function Found({ source, gameId, page, className }: Props) {
  const test = useCombatTest(source, gameId, true);
  if (!test) return null;
  const is = (x: { page?: { kind: string; key: string } }) => x.page?.kind === page.kind && x.page.key === page.key;
  const weapon = test.weapons.find(is), enemy = test.enemies.find(is);
  if (!weapon && !enemy) return null;
  const at = combatAt(weapon ? { kind: 'weapon', weapon: weapon.id } : { kind: 'enemy', enemy: enemy!.id });
  // The link leads into the newest test, also when an older one was left open there.
  return <PlaceLink className={className} data-role="on-combat-lab" data-room={COMBAT_ROOM} at={at} onClickCapture={() => changeView(gameId, { result: null, view: null, base: null, tops: {} })}>In the Combat lab</PlaceLink>;
}
