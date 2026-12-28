/** A phone, nothing chosen: the warning, a list of enemies or of weapons to choose from, then what to know. */
import type { ReactNode } from 'react';
import shared from '../story/Story.module.css';
import { Line } from './Line';
import { count, median, order } from './model';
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
      <Older result={result} gameId={gameId} />
      <div className={s.views} role="group" aria-label="Choose by">
        {(['enemy', 'weapon'] as const).map((k) => (
          <button key={k} type="button" className={shared.chip} aria-pressed={by === k} onClick={() => changeView(gameId, { by: k })}>{k === 'enemy' ? 'An enemy first' : 'A weapon first'}</button>
        ))}
      </div>
      <p className={shared.muted}>The number is the middle time to kill.</p>
      <ul className={s.list} data-role="combat-list">
        {order(sides.map((x) => x.name), 'name', () => null).map((i) => {
          const m = median(enemies ? view.rows.map((r) => r[i]) : view.rows[i]);
          const other = shown.changes?.changes.filter((x) => (enemies ? x.enemy : x.weapon) === i).length ?? 0;
          return (
            <li key={sides[i].id}>
              <Line data-choose={sides[i].id} name={sides[i].name} under={other ? `${count(other, 'pair')} different` : undefined} value={m === null || Number.isFinite(m) ? m : 'alive'} limit={result.limit} scale={shown.scale}
                onClick={() => onPick(enemies ? { kind: 'enemy', enemy: sides[i].id } : { kind: 'weapon', weapon: sides[i].id })} />
            </li>
          );
        })}
      </ul>
      {know}
    </>
  );
}
