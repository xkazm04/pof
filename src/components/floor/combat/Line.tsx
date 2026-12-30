/** One line of a list: a name, what stands under it, and its time in the shade the grid gives it. */
import type { CombatValue } from '@/lib/floor/model/combat';
import { shortValue, type Scale } from './model';
import { cellLook } from './shade';
import g from './Grid.module.css';
import s from './Combat.module.css';

export function Line({ name, under, value, limit, scale, onClick, ...data }: {
  name: string; under?: string; value: CombatValue; limit: number | null; scale: Scale; onClick: () => void;
  'data-ranked'?: string; 'data-choose'?: string; 'data-changed'?: string;
}) {
  return (
    <button type="button" className={s.line} onClick={onClick} {...data}>
      <span><b>{name}</b>{under ? <small>{under}</small> : null}</span>
      <span className={`${g.cell} ${s.time}`} data-look={cellLook(value, scale)}>{shortValue(value, limit)}</span>
    </button>
  );
}
