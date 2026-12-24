/**
 * The named holes, in the order to fix them: the story's own order (`rank.ts`), or grouped by what each one asks.
 * Pointing at one lights its rows and events on the board; choosing it opens the evidence.
 */
import { useMemo } from 'react';
import { HOLE_KINDS, actLabel, holeAsk, holeGlyph, holeWord, plural } from '@/lib/floor/lore/words';
import { HOLE_GROUP, rankHoles, type RankedHole } from './rank';
import { holeTitle } from '@/lib/floor/lore/holes';
import { cx } from './select';
import type { Board } from '@/lib/floor/lore/model';
import type { ReaderActions } from './proof';
import g from './LoreBoard.module.css';
import s from './LoreReader.module.css';

/** Where the hole bites: the event that placed it, then how much of the board it touches. */
function where(b: Board, h: RankedHole): string {
  const t = h.at >= 0 ? b.ev[h.at] : null;
  const on = [h.evs ? plural(h.evs, 'event') : '', h.rows ? plural(h.rows, 'row') : ''].filter(Boolean).join(', ');
  if (!t) return on || (Object.values(h.gap.about ?? {}).some((ids) => ids?.length) ? 'names something not on the board' : 'about the game as a whole');
  return `${h.group === 'story' ? '' : 'next needed in '}${actLabel(t.act)[1]} #${t.order}${on ? ` · ${on}` : ''}`;
}

function Hole({ b, h, a, first, on, ask }: { b: Board; h: RankedHole; a: ReaderActions; first?: boolean; on: boolean; ask: boolean }) {
  const x = h.gap;
  return (
    <li>
      <button type="button" className={cx(s, 'lx-hole', first && 'first')} data-hole-id={x.id} aria-current={on ? 'true' : undefined}
        onClick={() => a.hole(x.id)} onPointerEnter={() => a.preview(x.id)} onPointerLeave={() => a.preview(null)} onFocus={() => a.preview(x.id)} onBlur={() => a.preview(null)}>
        <span className={cx(s, 'lx-hg', `hk-${x.kind}`)} aria-hidden="true">{holeGlyph(x.kind)}</span>
        <span className={s['lx-ht']}>{first && <em>Start here</em>}{holeTitle(b, x)}</span>
        <small>{ask && <b>{holeAsk(x.kind)}</b>}{ask ? ' · ' : ''}{where(b, h)}</small>
      </button>
    </li>
  );
}

export function HoleList({ b, a, by, onBy, sel }: { b: Board; a: ReaderActions; by: 'order' | 'kind'; onBy: (by: 'order' | 'kind') => void; sel: string | null }) {
  const ranked = useMemo(() => rankHoles(b), [b]);
  const groups = by === 'order'
    ? (['story', 'world', 'records'] as const).map((k) => ({ k, head: HOLE_GROUP[k], glyph: '', hs: ranked.filter((h) => h.group === k) }))
    : HOLE_KINDS.map((k) => ({ k, head: holeWord(k), glyph: holeGlyph(k), hs: ranked.filter((h) => h.gap.kind === k) }));
  return (
    <>
      <div className={s['lx-rhead']}>
        <div className={s['lx-hrow2']}>
          <h2 tabIndex={-1}>Holes <b>{ranked.length}</b></h2>
          {ranked.length > 1 && (
            <div className={cx(g, 'lx-seg')} role="group" aria-label="Order the holes">
              <button type="button" aria-pressed={by === 'order'} onClick={() => onBy('order')}>Fix first</button>
              <button type="button" aria-pressed={by === 'kind'} onClick={() => onBy('kind')}>By kind</button>
            </div>
          )}
        </div>
        <p>{ranked.length ? 'A hole is something the story needs and no document settles. They stand in story order: the top one comes up first in the game.' : 'The documents name no hole. What the board shows as missing is still open.'}</p>
      </div>
      <div className={s['lx-rscroll']} data-reader-scroll="">
        {groups.filter((x) => x.hs.length).map((x, gi) => (
          <section key={x.k}>
            <h3 className={s['lx-hk']}>{x.glyph && <span className={cx(s, 'lx-hg', `hk-${x.k}`)} aria-hidden="true">{x.glyph}</span>}{x.head} <b>{x.hs.length}</b></h3>
            <ol className={s['lx-holes']}>
              {x.hs.map((h, i) => <Hole key={h.gap.id} b={b} h={h} a={a} first={by === 'order' && gi === 0 && i === 0} on={sel === h.gap.id} ask={by === 'order'} />)}
            </ol>
          </section>
        ))}
      </div>
    </>
  );
}
