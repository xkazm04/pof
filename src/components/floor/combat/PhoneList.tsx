/** A phone, nothing chosen: the warning, a list of enemies or of weapons to choose from, then what to know. */
import type { ReactNode } from 'react';
import shared from '../story/Story.module.css';
import { median, order, shortValue } from './model';
import type { Chosen } from './place';
import { changeView } from './session';
import { Older } from './Know';
import type { Shown } from './useCombatShown';
import s from './Combat.module.css';

export function PhoneList({ shown, gameId, by, onPick, know }: { shown: Shown; gameId: string; by: 'enemy' | 'weapon'; onPick: (c: Chosen) => void; know: ReactNode }) {
  const { result, view } = shown;
  const enemies = by === 'enemy';
  const sides = enemies ? result.enemies : result.weapons;
  return (
    <>
      <Older result={result} />
      <div className={s.views} role="group" aria-label="Choose by">
        {(['enemy', 'weapon'] as const).map((k) => (
          <button key={k} type="button" className={shared.chip} aria-pressed={by === k} onClick={() => changeView(gameId, { by: k })}>{k === 'enemy' ? 'An enemy first' : 'A weapon first'}</button>
        ))}
      </div>
      <ul className={s.list} data-role="combat-list">
        {order(sides.map((x) => x.name), 'name', () => null).map((i) => {
          const m = median(enemies ? view.rows.map((r) => r[i]) : view.rows[i]);
          return (
            <li key={sides[i].id}>
              <button type="button" className={shared.row} data-choose={sides[i].id} onClick={() => onPick(enemies ? { kind: 'enemy', enemy: sides[i].id } : { kind: 'weapon', weapon: sides[i].id })}>
                <span><b>{sides[i].name}</b><small>{m === null ? 'not measured' : `middle time ${shortValue(Number.isFinite(m) ? m : 'alive', result.limit)}`}</small></span>
              </button>
            </li>
          );
        })}
      </ul>
      {know}
    </>
  );
}
