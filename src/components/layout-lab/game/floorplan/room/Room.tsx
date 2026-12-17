'use client';

/**
 * One area drawn as a room at rest (about 330 x 190): its name and key figure, the room view's other blocks drawn
 * compactly (or its decisions as chips when the agent has drawn nothing), and the status strip. Walls: heavy when
 * nothing is open or drafted, pencil otherwise; the active room is walled in heavy navy with its door open into the
 * hall, and the others dim. The whole room is one button (an overlay, so the drawing stays plain content).
 */
import { Block } from '../blocks/Block';
import { FigureBlock } from '../blocks/FigureBlock';
import type { Room as RoomModel } from '../planModel';
import { Door } from './Door';
import { RoomFallback } from './RoomFallback';
import { StatusStrip, segmentSentence } from './StatusStrip';

export function Room({ room, row, active, dimmed, onOpen }: {
  room: RoomModel; row: 'top' | 'bottom'; active: boolean; dimmed: boolean; onOpen: (area: string) => void;
}) {
  const { area } = room;
  const id = `fp-room-h-${area.id}`;
  const problems = area.problems.length ? `; ${area.problems.length} ${area.problems.length === 1 ? 'problem' : 'problems'}` : '';
  return (
    <section className="fp-room" data-row={row} data-walls={room.settled ? 'heavy' : 'pencil'} data-active={active || undefined}
      data-dimmed={dimmed || undefined} data-testid={`fp-room-${area.id}`} aria-labelledby={id}>
      <div className="fp-room-head">
        <h4 id={id} className="fp-room-name">{area.label}</h4>
        {room.figure && <FigureBlock b={room.figure} density="room" />}
      </div>
      <div className="fp-room-body">
        {room.blocks.length > 0
          ? room.blocks.map((b, i) => <Block key={i} b={b} density="room" />)
          : <RoomFallback decisions={area.decisions} drawn={!!room.view?.room} />}
      </div>
      <StatusStrip room={room} />
      <button type="button" className="fp-room-hit focus-ring" aria-expanded={active} aria-controls="fp-hall"
        aria-label={`${active ? 'Close' : 'Open'} ${area.label}: ${segmentSentence(room.segments)}${problems}`}
        onClick={() => onOpen(area.id)} />
      <Door row={row} open={active} wall={active ? 8 : room.settled ? 6 : 1.3} />
    </section>
  );
}
