/**
 * A room with no records yet (the prototype's `catalog.js` `empty`): its symbol, wing and honesty word, title, what
 * that state means, and the room's own note. No table, no number: an unmeasured room is not an empty one.
 */
import type { AreaState } from '@/lib/floor/states';
import { ArtImg } from './parts/ArtImg';
import { Icon } from './parts/Icon';
import c from './punchcard/controls.module.css';
import s from './empty.module.css';

const MEANING: Readonly<Partial<Record<AreaState, string>>> = {
  'no-source': 'No measurement yet',
  'not-in-genre': 'Outside this genre',
  proposed: 'Proposed area',
  'decision-only': 'Design decisions only',
};

export function EmptyRoom({ group, eyebrow, title, state, note, symbol, onFind }: {
  group: string | null;
  eyebrow: string;
  title: string;
  state: AreaState | null;
  note: string;
  symbol: { src: string; fallback?: string } | null;
  onFind?: () => void;
}) {
  return (
    <div className={s.empty} data-wing={group ?? undefined} data-testid="room-empty">
      <div className={s.hero}>{symbol && <ArtImg src={symbol.src} fallback={symbol.fallback} />}</div>
      <div className={s.eyebrow}>{eyebrow}</div>
      <h1 tabIndex={-1}>{title}</h1>
      <h2>{(state && MEANING[state]) ?? 'No collection available'}</h2>
      {note && <p>{note}</p>}
      {onFind && <button type="button" className={c.quiet} onClick={onFind}><Icon name="search" />Find another area</button>}
    </div>
  );
}
