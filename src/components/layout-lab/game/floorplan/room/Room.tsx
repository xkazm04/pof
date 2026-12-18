'use client';

/**
 * One area drawn as a room at rest: a compact tile with its name, what waits on the owner in words ("1 needs you",
 * "4 to confirm", nothing when nothing waits), and ONE graphical block, the most visual one the agent wrote
 * (`restBlockOf`: progress toward the scope, a designed-vs-built tally, a measured trend, figure, steps, bars, swatches,
 * images, a checklist as a meter, portraits); Ship draws the milestone line Poof derives from the meta when there is
 * one. Text, facts, chips and the agent's asks never draw at rest:
 * opening the room shows them in the hall. A room with nothing to draw shows its decisions' marks. Walls: heavy when
 * nothing is open or drafted, pencil otherwise; the active room is walled in heavy navy with its door open into the
 * hall, and the others dim. The whole room is one button (an overlay, so the drawing stays plain content).
 */
import { Block } from '../blocks/Block';
import { useBlockEnv } from '../blocks/blockContext';
import { MilestoneLine } from '../blocks/MilestoneLine';
import { badgesOf, type Room as RoomModel } from '../planModel';
import { Door } from './Door';
import { RoomFallback } from './RoomFallback';
import { StatusStrip, segmentSentence } from './StatusStrip';

export function Room({ room, row, active, dimmed, onOpen }: {
  room: RoomModel; row: 'top' | 'bottom'; active: boolean; dimmed: boolean; onOpen: (area: string) => void;
}) {
  const { area } = room;
  const { asOf } = useBlockEnv();
  const id = `fp-room-h-${area.id}`;
  const problems = area.problems.length ? `; ${area.problems.length} ${area.problems.length === 1 ? 'problem' : 'problems'}` : '';
  const waiting = badgesOf(room).map((b) => `; ${b.text}`).join('');
  return (
    <section className="fp-room" data-row={row} data-walls={room.settled ? 'heavy' : 'pencil'} data-active={active || undefined}
      data-dimmed={dimmed || undefined} data-testid={`fp-room-${area.id}`} aria-labelledby={id}>
      <div className="fp-room-head">
        <h4 id={id} className="fp-room-name">{area.label}</h4>
        <StatusStrip room={room} />
      </div>
      <div className="fp-room-body" data-rest={room.timeline && asOf ? 'milestones' : room.rest?.type}>
        {room.timeline && asOf ? <MilestoneLine t={room.timeline} asOf={asOf} density="room" />
          : room.rest ? <Block b={room.rest} density="room" /> : <RoomFallback decisions={area.decisions} drawn={!!room.view?.room} />}
      </div>
      <button type="button" className="fp-room-hit focus-ring" aria-expanded={active} aria-controls="fp-hall"
        aria-label={`${active ? 'Close' : 'Open'} ${area.label}: ${area.decisions.length} decisions, ${segmentSentence(room.segments)}${problems}${waiting}`}
        onClick={() => onOpen(area.id)} />
      <Door row={row} open={active} wall={active ? 6 : room.settled ? 4 : 1.3} />
    </section>
  );
}
