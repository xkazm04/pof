'use client';

/**
 * One room at rest: a compact tile whose name and what waits on the owner in words ("1 needs you", "4 to confirm",
 * nothing when nothing waits) sit as a label ON its top wall, so the tile below is all ONE graphical block. Rooms drawn
 * from the production or the work draw their own glyph (Story the act spine, Characters the cast, Art a filmstrip,
 * Sound its kinds, Tech the headline indicators, Daily run the live state). Vision draws the milestone line Poof
 * derives from the meta, else the most visual block the agent wrote (`restBlockOf`), else its decisions' marks.
 * Walls: heavy when nothing is open or drafted, pencil otherwise. The open room keeps its walls (a heavy outline would
 * bury the label): its label turns solid, its door opens into the hall, and the others dim. The whole room is one
 * button (an overlay, so the drawing stays plain content).
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { Block } from '../blocks/Block';
import { useBlockEnv } from '../blocks/blockContext';
import { MilestoneLine } from '../blocks/MilestoneLine';
import { badgesOf, type Room as RoomModel } from '../planModel';
import { CastGlyph } from '../production/CastGlyph';
import { InventoryGlyph } from '../production/InventoryGlyph';
import { RunGlyph } from '../production/RunGlyph';
import { StoryGlyph } from '../production/StoryGlyph';
import { TechGlyph } from '../production/TechGlyph';
import { Door } from './Door';
import { RoomFallback } from './RoomFallback';
import { StatusStrip, segmentSentence } from './StatusStrip';

/** What the room draws at rest when the production or the work draws it (every room but Vision). */
function SourceRest({ room, snap }: { room: RoomModel; snap: StatusSnapshot }) {
  const p = snap.production;
  switch (room.area.def.source) {
    case 'story': return <StoryGlyph p={p} />;
    case 'tech': return <TechGlyph p={p} />;
    case 'characters': return p && p.characters.length ? <CastGlyph p={p} /> : <p className="fp-rest-empty">No cast tracked yet</p>;
    case 'art': return <InventoryGlyph p={p} room="art" />;
    case 'sound': return <InventoryGlyph p={p} room="sound" />;
    case 'run': return <RunGlyph snap={snap} />;
    default: return null;
  }
}

export function Room({ room, snap, row, active, dimmed, onOpen }: {
  room: RoomModel; snap: StatusSnapshot; row: 'top' | 'bottom'; active: boolean; dimmed: boolean; onOpen: (area: string) => void;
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
      <div className="fp-room-body" data-rest={area.def.source !== 'views' ? area.def.source : room.timeline && asOf ? 'milestones' : room.rest?.type}>
        {area.def.source !== 'views' ? <SourceRest room={room} snap={snap} />
          : room.timeline && asOf ? <MilestoneLine t={room.timeline} asOf={asOf} density="room" />
          : room.rest ? <Block b={room.rest} density="room" /> : <RoomFallback decisions={area.decisions} drawn={!!room.view?.room} />}
      </div>
      <button type="button" className="fp-room-hit focus-ring" aria-expanded={active} aria-controls="fp-hall"
        aria-label={`${active ? 'Close' : 'Open'} ${area.label}${area.decisions.length ? `: ${area.decisions.length} decisions, ${segmentSentence(room.segments)}` : ''}${problems}${waiting}`}
        onClick={() => onOpen(area.id)} />
      <Door row={row} open={active} wall={room.settled ? 4 : 1.3} />
    </section>
  );
}
