/**
 * The story line's own header: the parts of the story (act band) and one strip per event, drawn by its state, with
 * the open and proposed marks above it. The board's sticky head and a full record's slice share it, so an event is
 * the same shape in both. Strips are the board's column buttons; every event is also a full-width row in its part's
 * reader list.
 */
import type { Board } from './model';
import { useHot, type HotStore } from './hot';
import { actLabel, timelineWord } from './words';
import { cx } from './select';
import s from './LoreBoard.module.css';

export function ActBand({ b, on }: { b: Board; on: string | null }) {
  return (
    <div className={cx(s, 'lx-tl', 'lx-actband')}>
      {b.runs.map((r) => {
        const w = r.ix.filter((i) => b.ev[i].state === 'written').length;
        const [short, long] = actLabel(r.act);
        return (
          <button key={r.act} type="button" className={cx(s, 'lx-act', on === r.act && 'on')} style={{ gridColumn: `span ${r.n}` }} data-act={r.act} aria-pressed={on === r.act}
            aria-label={`${long}: ${w} of ${r.n} events written`} title={`${long} \u00B7 ${w} of ${r.n} events written`}>
            <span>{short}</span>{r.n > 1 && <small>{w}/{r.n}</small>}
          </button>
        );
      })}
    </div>
  );
}

export interface StripMarks {
  csel: ReadonlySet<number>;
  lit: ReadonlySet<number>;
  rel: ReadonlySet<number>;
  found: ReadonlySet<number>;
  /** The strip that holds the tab stop (-1: none). */
  tab: number;
}

export function Strips({ b, m, hot }: { b: Board; m: StripMarks; hot: HotStore }) {
  const col = useHot(hot).col;
  return (
    <div className={s['lx-tl']}>
      {b.ev.map((t, i) => (
        <button key={t.id} type="button" tabIndex={m.tab === i ? 0 : -1} data-z="h" data-i={i} data-role="lore-story-strip"
          data-hole={t.state === 'missing' ? `h:${i}` : undefined}
          className={cx(s, 'lx-e', 'lx-strip', `t-${t.state}`, b.first.has(i) && 'a0', i === b.ink && 'ink', col === i && 'hot', m.csel.has(i) && 'csel', m.lit.has(i) && 'lit',
            m.rel.has(i) && 'rel', m.found.has(i) && 'found')}
          aria-label={`#${t.order} ${actLabel(t.act)[1]}: ${t.label} (${timelineWord(t.state)}${t.open ? ', open question' : ''}${t.proposal ? ', only proposed' : ''})`}>
          <b className={t.open ? s['fg-open'] : s['fg-prop']}>{t.open ? '\u25C6' : t.proposal ? '+' : ''}</b>
          <span>{t.order}</span>
        </button>
      ))}
    </div>
  );
}
