'use client';

/**
 * The Art or Sound room at rest: up to three groups, each a short label and its coverage track; then how many items are
 * done across the room. More groups than fit are counted, never dropped silently.
 */
import type { Production } from '@pof-std/contracts';
import { EMPTY_TALLY, addTally, inventoryOf } from '../productionModel';
import { CoverageBar, ratio } from './CoverageBar';

const SHOWN = 3;

export function InventoryGlyph({ p, room }: { p: Production | undefined; room: 'art' | 'sound' }) {
  const groups = inventoryOf(p, room);
  if (!groups.length) return <p className="fp-rest-empty">Nothing tracked yet</p>;
  const all = groups.reduce((t, g) => addTally(t, g.tally), EMPTY_TALLY);
  return (
    <div className="fp-invglyph">
      <ul>
        {groups.slice(0, SHOWN).map((g) => (
          <li key={g.g.id}><span>{g.g.label}</span><CoverageBar t={g.tally} label={g.g.label} size="sm" /></li>
        ))}
      </ul>
      <span className="fp-rest-cap"><b>{ratio(all)}</b> done{groups.length > SHOWN ? ` · ${groups.length - SHOWN} more groups` : ''}</span>
    </div>
  );
}
