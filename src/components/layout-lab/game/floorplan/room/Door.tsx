'use client';

/**
 * A room's door in the middle of the wall that faces the hall (clear of the label on the top wall): closed at rest
 * (the leaf along the wall, its swing dashed), drawn open into the hall when the room is active (leaf turned out, swing
 * solid). Bottom-row rooms open upward (mirrored). `wall`
 * is the wall's thickness in px: the gap covers exactly the wall, so the door never paints over the room's content.
 */
export function Door({ row, open, wall }: { row: 'top' | 'bottom'; open: boolean; wall: number }) {
  // Small enough to stay inside the corridor's padding, so it never covers what the hall shows.
  const h = 16;
  const y = wall / 2;
  // Absolute offsets start at the padding edge, which is where the wall begins.
  const style = row === 'top' ? { bottom: -h } : { top: -h };
  return (
    <svg className="fp-door" data-row={row} data-open={open || undefined} aria-hidden="true" width="24" height={h}
      viewBox={`0 0 24 ${h}`} fill="none" style={style}>
      <rect x="0" y="0" width="20" height={wall} className="fp-door-gap" />
      {open ? <>
        <path d={`M2 ${y}V${y + 13}`} className="fp-door-leaf" />
        <path d={`M18 ${y}A16 16 0 0 1 2 ${y + 16}`} className="fp-door-swing" />
      </> : <>
        <path d={`M2 ${y}H18`} className="fp-door-leaf" />
        <path d={`M18 ${y}A16 16 0 0 1 2 ${y + 16}`} className="fp-door-swing" strokeDasharray="3 3" />
      </>}
    </svg>
  );
}
