'use client';

/**
 * The Art or Sound room at rest. Art: a filmstrip of pictures, the first of each kind (districts, props, weapons, HUD,
 * store art...), then how many items are done. Sound: up to three kinds, each a short label and its coverage track.
 * More than fit are counted, never dropped silently.
 */
import type { Production } from '@pof-std/contracts';
import { ViewImage } from '../blocks/ViewImage';
import { EMPTY_TALLY, addTally, shelvesOf } from '../productionModel';
import { CoverageBar, ratio } from './CoverageBar';

const SHOWN = 3;
const STRIP = 6;

export function InventoryGlyph({ p, room }: { p: Production | undefined; room: 'art' | 'sound' }) {
  const shelves = shelvesOf(p, room);
  if (!shelves.length) return <p className="fp-rest-empty">Nothing tracked yet</p>;
  const all = shelves.reduce((t, s) => addTally(t, s.tally), EMPTY_TALLY);
  if (room === 'art') {
    const pics = shelves.flatMap((s) => {
      const x = s.items.find((i) => i.it.image);
      return x?.it.image ? [{ kind: s.kind, label: s.label, image: x.it.image }] : [];
    }).slice(0, STRIP);
    if (pics.length) {
      return (
        <div className="fp-artglyph">
          <ul aria-label="One picture per kind">
            {pics.map((x) => <li key={x.kind} title={x.label}><ViewImage refTo={x.image} alt={x.label} width={72} height={48} /></li>)}
          </ul>
          <span className="fp-rest-cap"><b>{ratio(all)}</b> done · {shelves.length} kinds</span>
        </div>
      );
    }
  }
  return (
    <div className="fp-invglyph">
      <ul>
        {shelves.slice(0, SHOWN).map((s) => (
          <li key={s.kind}><span>{s.label}</span><CoverageBar t={s.tally} label={s.label} size="sm" /></li>
        ))}
      </ul>
      <span className="fp-rest-cap"><b>{ratio(all)}</b> done{shelves.length > SHOWN ? ` · ${shelves.length - SHOWN} more kinds` : ''}</span>
    </div>
  );
}
