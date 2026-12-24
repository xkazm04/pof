/**
 * The story line's own header: the parts of the story (act band) and one strip per event, drawn by its state, with
 * the open and proposed marks above it. The board's sticky head and a full record's slice share it, so an event is
 * the same shape in both. Strips are the board's column buttons; every event is also a full-width row in its part's
 * reader list.
 */
import { memo } from 'react';
import { EVENT_COL, type Board } from '@/lib/floor/lore/model';
import { useHotCol, type HotStore } from './hot';
import { actLabel, timelineWord } from '@/lib/floor/lore/words';
import { cx } from './select';
import s from './LoreBoard.module.css';

/* Every button here sits in its own column heading: a grid row may hold cells only (WAI-ARIA `row`). */
export const ActBand = memo(function ActBand({ b, on }: { b: Board; on: string | null }) {
  return (
    <div className={cx(s, 'lx-tl', 'lx-actband')}>
      {b.runs.map((r) => {
        const w = r.ix.filter((i) => b.ev[i].state === 'written').length;
        const [short, long] = actLabel(r.act);
        return (
          <div key={r.act} role="columnheader" aria-colindex={EVENT_COL + r.from} aria-colspan={r.n} className={s['lx-hc']} style={{ gridColumn: `span ${r.n}` }}>
            <button type="button" className={cx(s, 'lx-act', on === r.act && 'on')} data-act={r.act} aria-pressed={on === r.act}
              aria-label={`${long}: ${w} of ${r.n} events written`}>
              <span>{short}</span><small data-one={r.n < 2 || undefined}>{w}/{r.n}<i> written</i></small>
            </button>
          </div>
        );
      })}
    </div>
  );
});

export interface StripMarks {
  csel: ReadonlySet<number>;
  lit: ReadonlySet<number>;
  rel: ReadonlySet<number>;
  found: ReadonlySet<number>;
  /** The strip that holds the tab stop (-1: none). */
  tab: number;
}

interface StripProps { b: Board; i: number; hot: boolean; csel: boolean; lit: boolean; rel: boolean; found: boolean; tab: boolean }

/** One event. Memoised on its own marks, so a selection redraws the strips it touches and no other. */
const Strip = memo(function Strip({ b, i, hot, csel, lit, rel, found, tab }: StripProps) {
  const t = b.ev[i];
  return (
    <div role="columnheader" aria-colindex={EVENT_COL + i} className={s['lx-hc']}>
      <button type="button" tabIndex={tab ? 0 : -1} data-z="h" data-i={i} data-role="lore-story-strip" aria-pressed={csel} data-hole={t.state === 'missing' ? `h:${i}` : undefined}
        className={cx(s, 'lx-e', 'lx-strip', `t-${t.state}`, b.first.has(i) && 'a0', i === b.ink && 'ink', hot && 'hot', csel && 'csel', lit && 'lit', rel && 'rel', found && 'found')}
        aria-label={`#${t.order} ${actLabel(t.act)[1]}: ${t.label} (${timelineWord(t.state)}${t.open ? ', open question' : ''}${t.proposal ? ', only proposed' : ''})`}>
        <b className={t.open ? s['fg-open'] : s['fg-prop']}>{t.open ? '\u25C6' : t.proposal ? '+' : ''}</b>
        <span>{t.order}</span>
      </button>
    </div>
  );
});

export function Strips({ b, m, hot }: { b: Board; m: StripMarks; hot: HotStore }) {
  const col = useHotCol(hot);
  return (
    <div className={s['lx-tl']}>
      {b.ev.map((t, i) => <Strip key={t.id} b={b} i={i} hot={col === i} csel={m.csel.has(i)} lit={m.lit.has(i)} rel={m.rel.has(i)} found={m.found.has(i)} tab={m.tab === i} />)}
    </div>
  );
}
