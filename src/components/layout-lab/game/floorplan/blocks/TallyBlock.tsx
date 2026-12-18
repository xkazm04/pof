'use client';

/**
 * Designed vs built per group (quests per act): one tile per group that has something designed; a group with nothing
 * designed is not drawn. Each tile shows "built/designed" and a cell per designed thing, built cells solid and the rest
 * hatched (pattern, not hue). Room: a row of compact tiles, "+N" when they do not fit, and the total in a caption. Hall:
 * a grid of larger tiles, each with its note and the things it holds by name and state.
 */
import { BlockTitle } from './BlockTitle';
import { StateGlyph, STATE_WORD } from './StateGlyph';
import type { Density } from './blockContext';
import { fmtN, tallyShown, tallyWords, type TallyB, type TallyItem } from './scopeWords';
import './floorplan-scope.css';

/** How many tiles a room fits before "+N". */
export const TALLY_REST_MAX = 5;
/** Above this many designed things a tile draws a bar to scale instead of a cell each. */
const CELL_MAX = 12;

function Cells({ it }: { it: TallyItem }) {
  if (it.designed > CELL_MAX) {
    return <span className="fp-tally-bar" aria-hidden="true"><i style={{ width: `${(100 * it.built) / it.designed}%` }} /></span>;
  }
  return (
    <span className="fp-tally-cells" aria-hidden="true">
      {Array.from({ length: it.designed }, (_, i) => <i key={i} data-on={i < it.built || undefined} />)}
    </span>
  );
}

const tileName = (it: TallyItem, unit?: string) => `${it.label}: ${fmtN(it.built)} of ${fmtN(it.designed)}${unit ? ` ${unit}` : ''} built`;

export function TallyBlock({ b, density }: { b: TallyB; density: Density }) {
  const shown = tallyShown(b);
  const total = tallyWords(b);
  if (!shown.length) {
    return <p className="fp-tally-none" data-block="tally" data-density={density}>Nothing designed yet{b.unit ? ` (${b.unit})` : ''}</p>;
  }
  if (density === 'room') {
    const tiles = shown.length > TALLY_REST_MAX ? shown.slice(0, TALLY_REST_MAX - 1) : shown;
    const more = shown.length - tiles.length;
    return (
      <div className="fp-tally-rest" data-density="room" data-block="tally">
        <ul className="fp-tally-row" aria-label={`${b.title ? `${b.title}: ` : ''}${total}`}>
          {tiles.map((it) => (
            <li key={it.label} className="fp-tally-tile" data-complete={it.built === it.designed || undefined} title={tileName(it, b.unit)}>
              <span className="fp-tally-label">{it.label}</span>
              <span className="fp-tally-n"><b>{fmtN(it.built)}</b>/{fmtN(it.designed)}</span>
              <Cells it={it} />
              <span className="fp-sr">{tileName(it, b.unit)}</span>
            </li>
          ))}
          {more > 0 && <li className="fp-tally-more" title={shown.slice(tiles.length).map((it) => tileName(it, b.unit)).join('; ')}>+{more}</li>}
        </ul>
        <span className="fp-rest-caption" aria-hidden="true">{total}</span>
      </div>
    );
  }
  return (
    <div className="fp-tally" data-density="hall" data-block="tally">
      <BlockTitle title={b.title} aside={total} />
      <ul className="fp-tally-grid">
        {shown.map((it) => (
          <li key={it.label} className="fp-tally-card" data-complete={it.built === it.designed || undefined} aria-label={tileName(it, b.unit)}>
            <div className="fp-tally-card-head">
              {it.state && <StateGlyph state={it.state} size={14} />}
              <span className="fp-tally-label">{it.label}</span>
              <span className="fp-tally-n"><b>{fmtN(it.built)}</b> of {fmtN(it.designed)} built</span>
            </div>
            <Cells it={it} />
            {it.note && <p className="fp-tally-note">{it.note}</p>}
            {it.entries && (
              <ul className="fp-tally-entries">
                {it.entries.map((e) => (
                  <li key={e.label} data-state={e.state}>
                    <StateGlyph state={e.state ?? 'info'} size={12} />
                    <span>{e.label}</span>
                    {e.state && <span className="fp-sr">: {STATE_WORD[e.state]}</span>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
