'use client';

/** The dimension line over a top-row room (under a bottom-row one): ticks at the walls and the room's decision count. */
export function DimensionLine({ count, row }: { count: number; row: 'top' | 'bottom' }) {
  return (
    <div className="fp-dim" data-row={row} aria-hidden="true">
      <span className="fp-dim-rule" />
      <span className="fp-dim-text">{count} {count === 1 ? 'decision' : 'decisions'}</span>
    </div>
  );
}
