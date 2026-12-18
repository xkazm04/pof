'use client';

/**
 * Designed vs built per group (quests per act): one tile per group that has something designed; a group with nothing
 * designed is not drawn. Each tile shows "built/designed" and a cell per designed thing, built cells solid and the rest
 * hatched (pattern, not hue); "of ~9" when the group's final size is estimated. Room: up to four tiles in a row with
 * cells, or a two-row grid of compact tiles (label, bar, numbers) when there are more, and the total in a caption.
 * Hall: a grid of group cards that open, one at a time, into the group's detail: every entry by name, state and note.
 */
import { useState } from 'react';
import { BlockTitle } from './BlockTitle';
import { StateGlyph, STATE_WORD } from './StateGlyph';
import type { Density } from './blockContext';
import { fmtN, tallyShown, tallyWords, type TallyB, type TallyItem } from './scopeWords';
import './floorplan-scope.css';

/** How many tiles a room fits before "+N". */
export const TALLY_REST_MAX = 8;
/** Up to this many tiles a room draws them in one row with a cell per thing; more: a compact two-row grid. */
const ROW_MAX = 4;
/** Above this many designed things a tile draws a bar to scale instead of a cell each. */
const CELL_MAX = 12;

function Cells({ it, bar }: { it: TallyItem; bar?: boolean }) {
  if (bar || it.designed > CELL_MAX) {
    return <span className="fp-tally-bar" aria-hidden="true"><i style={{ width: `${(100 * it.built) / it.designed}%` }} /></span>;
  }
  const est = Math.max(0, Math.min(CELL_MAX, (it.estimate ?? 0)) - it.designed);
  return (
    <span className="fp-tally-cells" aria-hidden="true">
      {Array.from({ length: it.designed }, (_, i) => <i key={i} data-on={i < it.built || undefined} />)}
      {Array.from({ length: est }, (_, i) => <i key={`e${i}`} data-est />)}
    </span>
  );
}

const verbOf = (b: TallyB) => b.verb ?? 'built';
const ofWords = (it: TallyItem) => (it.estimate !== undefined && it.estimate > it.designed ? ` (of ~${fmtN(it.estimate)} planned)` : '');
const tileName = (it: TallyItem, b: TallyB) =>
  `${it.label}: ${fmtN(it.built)} of ${fmtN(it.designed)}${b.unit ? ` ${b.unit}` : ''} ${verbOf(b)}${ofWords(it)}`;

/** The group the hall opens first: the first one with work in flight, else the first not finished, else the first. */
function firstOpen(items: TallyItem[]): string | undefined {
  return (items.find((i) => i.built > 0 && i.built < i.designed) ?? items.find((i) => i.built < i.designed) ?? items[0])?.label;
}

function Detail({ it, b }: { it: TallyItem; b: TallyB }) {
  return (
    <div className="fp-tally-detail" data-testid="fp-tally-detail" aria-live="polite">
      <div className="fp-tally-detail-head">
        {it.state && <StateGlyph state={it.state} size={16} />}
        <b>{it.label}</b>
        <span>{fmtN(it.built)} of {fmtN(it.designed)}{b.unit ? ` ${b.unit}` : ''} {verbOf(b)}{ofWords(it)}</span>
      </div>
      {it.note && <p className="fp-tally-note">{it.note}</p>}
      {it.entries ? (
        <ul className="fp-tally-entries">
          {it.entries.map((e) => (
            <li key={e.label} data-state={e.state}>
              <StateGlyph state={e.state ?? 'info'} size={14} />
              <span className="fp-tally-entry">{e.label}</span>
              {e.state && <span className="fp-tally-entry-state">{STATE_WORD[e.state]}</span>}
              {e.note && <span className="fp-tally-entry-note">{e.note}</span>}
            </li>
          ))}
        </ul>
      ) : <p className="fp-tally-none">Claude Code has not listed what {it.label} holds yet.</p>}
    </div>
  );
}

function HallTally({ b, shown }: { b: TallyB; shown: TallyItem[] }) {
  const [open, setOpen] = useState<string | undefined>(() => firstOpen(shown));
  const sel = shown.find((i) => i.label === open);
  return (
    <div className="fp-tally" data-density="hall" data-block="tally">
      <BlockTitle title={b.title} aside={tallyWords(b)} />
      <ul className="fp-tally-grid">
        {shown.map((it) => (
          <li key={it.label}>
            <button type="button" className="fp-tally-card focus-ring" data-complete={it.built === it.designed || undefined}
              aria-pressed={open === it.label} aria-label={tileName(it, b)} onClick={() => setOpen(open === it.label ? undefined : it.label)}>
              <span className="fp-tally-card-head">
                {it.state && <StateGlyph state={it.state} size={14} />}
                <span className="fp-tally-label">{it.label}</span>
              </span>
              <span className="fp-tally-n"><b>{fmtN(it.built)}</b>/{fmtN(it.designed)}{it.estimate !== undefined && it.estimate > it.designed ? <> of ~{fmtN(it.estimate)}</> : null}</span>
              <Cells it={it} />
            </button>
          </li>
        ))}
      </ul>
      {sel && <Detail it={sel} b={b} />}
    </div>
  );
}

export function TallyBlock({ b, density }: { b: TallyB; density: Density }) {
  const shown = tallyShown(b);
  const total = tallyWords(b);
  if (!shown.length) {
    return <p className="fp-tally-none" data-block="tally" data-density={density}>Nothing designed yet{b.unit ? ` (${b.unit})` : ''}</p>;
  }
  if (density === 'hall') return <HallTally b={b} shown={shown} />;
  const tiles = shown.length > TALLY_REST_MAX ? shown.slice(0, TALLY_REST_MAX - 1) : shown;
  const more = shown.length - tiles.length;
  const compact = tiles.length + (more > 0 ? 1 : 0) > ROW_MAX;
  return (
    <div className="fp-tally-rest" data-density="room" data-block="tally" data-compact={compact || undefined}>
      <ul className="fp-tally-row" aria-label={`${b.title ? `${b.title}: ` : ''}${total}`}>
        {tiles.map((it) => (
          <li key={it.label} className="fp-tally-tile" data-complete={it.built === it.designed || undefined} title={tileName(it, b)}>
            <span className="fp-tally-label">{it.label}</span>
            <span className="fp-tally-n"><b>{fmtN(it.built)}</b>/{fmtN(it.designed)}</span>
            <Cells it={it} bar={compact} />
            <span className="fp-sr">{tileName(it, b)}</span>
          </li>
        ))}
        {more > 0 && <li className="fp-tally-more" title={shown.slice(tiles.length).map((it) => tileName(it, b)).join('; ')}>+{more}</li>}
      </ul>
      {!compact && <span className="fp-rest-caption" aria-hidden="true">{total}</span>}
    </div>
  );
}
