'use client';

/**
 * Floor Plan v2: four rooms along the top, four along the bottom, the hall between them at full width; a dimension line
 * with each room's decision count above the top row and below the bottom row; the key under the drawing. No sidebar.
 * The room that is open (or holds the open decision) is active; the others dim.
 */
import type { CSSProperties, ReactNode } from 'react';
import type { Room as RoomModel } from '../planModel';
import { Room } from '../room/Room';
import { DimensionLine } from './DimensionLine';

function Row({ rooms, row, active, onRoom }: { rooms: RoomModel[]; row: 'top' | 'bottom'; active: string | null; onRoom: (area: string) => void }) {
  return (
    <div className="fp-row" data-row={row} style={{ '--fp-cols': Math.max(1, rooms.length) } as CSSProperties}>
      {rooms.map((r) => (
        <div key={r.area.id} className="fp-cell" data-row={row}>
          {row === 'top' && <DimensionLine count={r.area.decisions.length} row="top" />}
          <Room room={r} row={row} active={active === r.area.id} dimmed={active !== null && active !== r.area.id} onOpen={onRoom} />
          {row === 'bottom' && <DimensionLine count={r.area.decisions.length} row="bottom" />}
        </div>
      ))}
    </div>
  );
}

export function PlanView({ rooms, active, onRoom, hall, legend, title }: {
  rooms: RoomModel[]; active: string | null; onRoom: (area: string) => void; hall: ReactNode; legend: ReactNode; title: string;
}) {
  const half = Math.ceil(rooms.length / 2);
  return (
    <div className="fp-sheet" data-testid="fp-plan" data-active={active ?? undefined}>
      <div className="fp-plan" role="group" aria-label={`${title} floor plan: ${rooms.length} rooms`}>
        <Row rooms={rooms.slice(0, half)} row="top" active={active} onRoom={onRoom} />
        <div className="fp-corridor">{hall}</div>
        <Row rooms={rooms.slice(half)} row="bottom" active={active} onRoom={onRoom} />
      </div>
      {legend}
    </div>
  );
}
