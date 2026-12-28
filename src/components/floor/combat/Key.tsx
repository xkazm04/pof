/** The key of the grid: what the shades hold, and the two things that are no number. */
import { alive, secs, type Scale } from './model';
import g from './Grid.module.css';
import s from './Combat.module.css';

/** `sorted`: an order by time is on, so the key says where the two that are no number go. `since`: the test the arrows of the grid compare with. */
export function Key({ scale, limit, sorted, since }: { scale: Scale; limit: number | null; sorted: boolean; since?: string }) {
  return (
    <ul className={s.key} data-role="combat-key" aria-label="Key">
      <li>Seconds:</li>
      {scale.steps.map((x) => (
        <li key={x.step}><span className={`${g.cell} ${s.swatch}`} data-look={String(x.step)} aria-hidden="true" />{x.from === x.to ? secs(x.from) : `${secs(x.from)} to ${secs(x.to)}`}</li>
      ))}
      <li><span className={`${g.cell} ${s.swatch}`} data-look="alive" aria-hidden="true">alive</span>{alive(limit)}</li>
      <li><span className={`${g.cell} ${s.swatch}`} data-look="none" aria-hidden="true">{'\u2013'}</span>not measured</li>
      {since && <li data-role="key-changed">{'\u2193'} killed faster, {'\u2191'} slower than in {since}</li>}
      {sorted && <li data-role="sort-words">In an order by time, alive counts as the slowest and not measured comes last.</li>}
    </ul>
  );
}
