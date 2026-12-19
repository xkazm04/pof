'use client';

/**
 * Floor Plan v2: the rooms (`PLAN_ROOMS`) in two rows, the first half along the top, the hall between them at full width. No key under
 * the drawing: each room says what waits in words ("1 needs you", "4 to confirm"), and every mark is named on hover. The whole plan fits the page's height: the rooms are compact tiles, the hall takes the rest and scrolls
 * inside itself when what it shows is long. The room that is open (or holds the open decision) is active; the others dim.
 */
import type { CSSProperties, ReactNode } from 'react';
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Room as RoomModel } from '../planModel';
import { Room } from '../room/Room';

function Row({ rooms, snap, row, active, onRoom }: { rooms: RoomModel[]; snap: StatusSnapshot; row: 'top' | 'bottom'; active: string | null; onRoom: (area: string) => void }) {
  return (
    <div className="fp-row" data-row={row} style={{ '--fp-cols': Math.max(1, rooms.length) } as CSSProperties}>
      {rooms.map((r) => (
        <div key={r.area.id} className="fp-cell" data-row={row}>
          <Room room={r} snap={snap} row={row} active={active === r.area.id} dimmed={active !== null && active !== r.area.id} onOpen={onRoom} />
        </div>
      ))}
    </div>
  );
}

export function PlanView({ rooms, snap, active, onRoom, hall, title }: {
  rooms: RoomModel[]; snap: StatusSnapshot; active: string | null; onRoom: (area: string) => void; hall: ReactNode; title: string;
}) {
  const half = Math.ceil(rooms.length / 2);
  return (
    <div className="fp-sheet" data-testid="fp-plan" data-active={active ?? undefined}>
      <div className="fp-plan" role="group" aria-label={`${title} floor plan: ${rooms.length} rooms`}>
        <Row rooms={rooms.slice(0, half)} snap={snap} row="top" active={active} onRoom={onRoom} />
        <div className="fp-corridor">{hall}</div>
        <Row rooms={rooms.slice(half)} snap={snap} row="bottom" active={active} onRoom={onRoom} />
      </div>
    </div>
  );
}
