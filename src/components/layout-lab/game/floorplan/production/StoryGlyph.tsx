'use client';

/**
 * The Story room at rest: the spine as a row of act cells in play order, each filled by how far its beats are built
 * (solid done, hatched partial, outlined to do, dashed when no beats are written), then the beats built overall and
 * the act being worked on.
 */
import type { Production } from '@pof-std/contracts';
import { EMPTY_TALLY, addTally, currentAct, shareOf, spineOf } from '../productionModel';

export function StoryGlyph({ p }: { p: Production | undefined }) {
  const spine = spineOf(p);
  if (!spine.length) return <p className="fp-rest-empty">No acts tracked yet</p>;
  const all = spine.reduce((t, a) => addTally(t, a.tally), EMPTY_TALLY);
  const cur = currentAct(spine);
  return (
    <div className="fp-storyglyph">
      <ol aria-label="Acts in play order">
        {spine.map((a) => (
          <li key={a.act.id} data-s={a.state} data-cur={a === cur || undefined} title={`${a.act.label}: ${a.beats.length ? `${a.tally.done}/${a.tally.total} built` : 'no beats yet'}`}>
            <span>{a.act.label}</span>
            <i style={{ width: `${a.beats.length ? Math.round(100 * shareOf(a.tally)) : 0}%` }} />
          </li>
        ))}
      </ol>
      <span className="fp-rest-cap"><b>{all.done}/{all.total}</b> beats built{cur ? ` · now ${cur.act.label}` : ''}</span>
    </div>
  );
}
