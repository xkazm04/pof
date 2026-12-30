'use client';

/** One weapon against every enemy, or one enemy against every weapon. */
import shared from '../story/Story.module.css';
import type { FloorSource } from '../data/floorSource';
import { Actions } from './Actions';
import { median, shortValue } from './model';
import type { Chosen } from './place';
import { Ranked } from './Ranked';
import { Older, Read } from './Know';
import type { Shown } from './useCombatShown';

export function SidePane({ shown, weapon, enemy, source, gameId, onPick, all }: {
  shown: Shown; weapon: number; enemy: number; source: FloorSource; gameId: string; onPick: (c: Chosen) => void;
  /** A phone lists every one: its list is the grid. */
  all: boolean;
}) {
  const { result, view } = shown;
  const isWeapon = weapon >= 0;
  const side = isWeapon ? result.weapons[weapon] : result.enemies[enemy];
  const others = isWeapon ? result.enemies : result.weapons;
  const values = isWeapon ? view.rows[weapon] : view.rows.map((r) => r[enemy]);
  const middle = median(values);
  const sentence = `${side.name}: ${middle === null ? 'no pair with it was measured' : `the middle time to kill is ${shortValue(Number.isFinite(middle) ? middle : 'alive', result.limit)}`}.`;
  const chosen: Chosen = isWeapon ? { kind: 'weapon', weapon: side.id } : { kind: 'enemy', enemy: side.id };
  return (
    <article data-role="combat-side">
      <p className={shared.muted}>{isWeapon ? 'Weapon' : 'Enemy'}{result.views.length > 1 ? `, ${view.label.toLowerCase()}` : ''}</p>
      <h2>{side.name}</h2>
      <p>{sentence.slice(side.name.length + 2).replace(/^./, (c) => c.toUpperCase())}</p>
      <Read result={result} />
      <Older result={result} />
      <Actions source={source} gameId={gameId} chosen={chosen} sentence={sentence} {...(isWeapon ? { weapon: side } : { enemy: side })} />
      <Ranked title={isWeapon ? 'Against the enemies' : 'The weapons against it'} sides={others} values={values} limit={result.limit} scale={shown.scale} all={all}
        was={(i) => { const b = shown.changes?.pair(isWeapon ? weapon : i, isWeapon ? i : enemy); return b && b.way !== 'same' ? b.was : undefined; }}
        onPick={(i) => onPick(isWeapon ? { kind: 'pair', weapon: side.id, enemy: others[i].id } : { kind: 'pair', weapon: others[i].id, enemy: side.id })} />
    </article>
  );
}
