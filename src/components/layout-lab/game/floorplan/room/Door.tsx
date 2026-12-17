'use client';

/**
 * A room's door in the wall that faces the hall: closed at rest (the leaf along the wall, its swing dashed), drawn open
 * into the hall when the room is active (leaf turned out, swing solid). Bottom-row rooms open upward (mirrored). `wall`
 * is the wall's thickness in px: the gap covers exactly the wall, so the door never paints over the room's content.
 */
export function Door({ row, open, wall }: { row: 'top' | 'bottom'; open: boolean; wall: number }) {
  const h = 30;
  const y = wall / 2;
  // Absolute offsets start at the padding edge, which is where the wall begins.
  const style = row === 'top' ? { bottom: -h } : { top: -h };
  return (
    <svg className="fp-door" data-row={row} data-open={open || undefined} aria-hidden="true" width="40" height={h}
      viewBox={`0 0 40 ${h}`} fill="none" style={style}>
      <rect x="0" y="0" width="34" height={wall} className="fp-door-gap" />
      {open ? <>
        <path d={`M3 ${y}V${y + 26}`} className="fp-door-leaf" />
        <path d={`M31 ${y}A28 28 0 0 1 3 ${y + 28}`} className="fp-door-swing" />
      </> : <>
        <path d={`M3 ${y}H31`} className="fp-door-leaf" />
        <path d={`M31 ${y}A28 28 0 0 1 3 ${y + 28}`} className="fp-door-swing" strokeDasharray="3 3" />
      </>}
    </svg>
  );
}
