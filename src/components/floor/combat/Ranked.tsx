/** One weapon against the enemies, or the weapons against one enemy: the fastest and slowest five, or all of them. */
import type { CombatSide, CombatValue } from '@/lib/floor/model/combat';
import shared from '../story/Story.module.css';
import { Line } from './Line';
import { count, ranked, type Ranked as One, type Scale } from './model';

const FEW = 5;

export function Ranked({ title, sides, values, limit, scale, skip = -1, all = false, was, onPick }: {
  title: string; sides: readonly CombatSide[]; values: readonly CombatValue[]; limit: number | null; scale: Scale;
  /** The one being told about, left out of its own comparison. */
  skip?: number; all?: boolean;
  /** What the test before said of one, when that is different. */
  was?: (i: number) => string | undefined; onPick: (i: number) => void;
}) {
  const { measured: every, missing } = ranked(values);
  const measured = every.filter((x) => x.i !== skip);
  const absent = missing - (skip >= 0 && values[skip] === null ? 1 : 0);
  const list = (head: string, items: readonly One[]) => (
    <>
      {head ? <p className={shared.muted}>{head}</p> : null}
      {items.map((x) => (
        <Line key={sides[x.i].id} data-ranked={sides[x.i].id} name={sides[x.i].name} under={was?.(x.i) && `was ${was(x.i)}`} value={x.v} limit={limit} scale={scale} onClick={() => onPick(x.i)} />
      ))}
    </>
  );
  return (
    <section className={shared.sec} data-list={title}>
      <h3>{title}</h3>
      {!measured.length ? <p className={shared.muted}>No other pair was measured.</p>
        : all || measured.length <= FEW * 2 ? list('Fastest first', measured)
          : <>{list('Fastest five', measured.slice(0, FEW))}{list('Slowest five', measured.slice(-FEW).reverse())}</>}
      {absent > 0 && <p className={shared.muted}>{count(absent, 'pair')} not measured.</p>}
    </section>
  );
}
