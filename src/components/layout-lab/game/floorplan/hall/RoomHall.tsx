'use client';

/**
 * The hall with a room open: one breadcrumb row (with Review and Decisions at its right: `HallActions`), then the
 * room's own content at full width, by what draws the room (`PlanRoomDef.source`, the same for every game):
 *  - Vision: the charter (`CharterHall`), every decision of the areas it gathers, one line each;
 *  - Story: the act spine and the chosen act's beats (`StoryHall`);
 *  - Characters: the cast per act (`CastHall`); Art, Sound: the inventory by kind (`InventoryHall`);
 *  - Tech: the measured indicators (`TechHall`); Daily run: the work runs and the activity (`RunHall`).
 * Long lists and checklists open in the third layer (`FpModal`), so a hall reads at a glance.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Room } from '../planModel';
import { CastHall } from '../production/CastHall';
import { InventoryHall } from '../production/InventoryHall';
import { RunHall } from '../production/RunHall';
import { StoryHall } from '../production/StoryHall';
import { TechHall } from '../production/TechHall';
import { Breadcrumb } from './Breadcrumb';
import { CharterHall } from './CharterHall';
import { HallActions } from './HallActions';

function Body({ snap, room, onOpen }: { snap: StatusSnapshot; room: Room; onOpen: (dimension: string) => void }) {
  const p = snap.production;
  switch (room.area.def.source) {
    case 'story': return <StoryHall p={p} />;
    case 'characters':
      return p && p.characters.length ? <CastHall p={p} />
        : <p className="fp-not-drawn" data-testid="fp-cast-empty">No cast is tracked yet: Claude Code writes the characters with setProduction.</p>;
    case 'art': return <InventoryHall p={p} room="art" label="Art" />;
    case 'sound': return <InventoryHall p={p} room="sound" label="Sound" />;
    case 'tech': return <TechHall p={p} asOf={snap.asOf} />;
    case 'run': return <RunHall snap={snap} />;
    default: return <CharterHall snap={snap} room={room} onOpen={onOpen} />;
  }
}

export function RoomHall({ snap, room, onHome, onOpen, onReview }: {
  snap: StatusSnapshot; room: Room; onHome: () => void; onOpen: (dimension: string) => void; onReview: (area: string) => void;
}) {
  const { area } = room;
  return (
    <div className="fp-roomhall" data-testid="fp-room-hall" data-area={area.id} data-source={area.def.source}>
      <Breadcrumb crumbs={[{ label: 'What needs you', onClick: onHome }, { label: area.label }]}
        right={<HallActions snap={snap} room={room} onOpen={onOpen} onReview={onReview} />}
        onClose={onHome} closeLabel={`Close ${area.label}`} />
      <div className="fp-roomhall-body fp-hall-pad">
        <Body snap={snap} room={room} onOpen={onOpen} />
      </div>
    </div>
  );
}
