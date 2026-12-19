'use client';

/**
 * The hall with a room open: the breadcrumb, the settle bar (the room's problems, questions, drafts with Review, all
 * its decisions in the third layer), then the room's own content at full width, by what draws the room:
 *  - Vision: the charter (`CharterHall`), every decision of the areas it gathers, one line each;
 *  - Story, Tech: the agent's view, the lead block grown from the room's picture, then the rest in a grid, then asks;
 *  - Characters: the cast per act (`CastHall`); Art, Sound: the inventory groups (`InventoryHall`);
 *  - Daily run: the work runs and the activity (`RunHall`).
 * Long lists and checklists open in the third layer (`FpModal`), so a hall reads at a glance.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { AsksBlock } from '../blocks/AsksBlock';
import { Block, HallBlocks } from '../blocks/Block';
import { hallLayoutOf, type Room } from '../planModel';
import { CastHall } from '../production/CastHall';
import { InventoryHall } from '../production/InventoryHall';
import { RunHall } from '../production/RunHall';
import { NOT_DRAWN } from '../room/RoomFallback';
import { Breadcrumb } from './Breadcrumb';
import { CharterHall } from './CharterHall';
import { SettleBar } from './SettleBar';

function ViewsBody({ snap, room, onOpen }: { snap: StatusSnapshot; room: Room; onOpen: (dimension: string) => void }) {
  const { lead, rest, asks } = hallLayoutOf(room.view);
  if (!lead && !rest.length && !asks.length) return <p className="fp-not-drawn" data-testid="fp-hall-not-drawn">{NOT_DRAWN}</p>;
  return (
    <>
      {lead && <div className="fp-hall-lead" data-testid="fp-hall-lead"><Block b={lead} density="hall" /></div>}
      {rest.length > 0 && <HallBlocks blocks={rest} />}
      {asks.length > 0 && <div className="fp-hall-asks">{asks.map((b, i) => <AsksBlock key={i} b={b} decisions={snap.dimensions} onOpen={onOpen} />)}</div>}
    </>
  );
}

function Body({ snap, room, onOpen }: { snap: StatusSnapshot; room: Room; onOpen: (dimension: string) => void }) {
  const p = snap.production;
  switch (room.area.def.source) {
    case 'characters':
      return p && p.characters.length ? <CastHall p={p} />
        : <p className="fp-not-drawn" data-testid="fp-cast-empty">No cast is tracked yet: Claude Code writes the characters with setProduction.</p>;
    case 'art': return <InventoryHall p={p} room="art" label="Art" />;
    case 'sound': return <InventoryHall p={p} room="sound" label="Sound" />;
    case 'run': return <RunHall snap={snap} />;
    default:
      return room.area.id === 'vision' ? <CharterHall snap={snap} room={room} onOpen={onOpen} /> : <ViewsBody snap={snap} room={room} onOpen={onOpen} />;
  }
}

export function RoomHall({ snap, room, onHome, onOpen, onReview }: {
  snap: StatusSnapshot; room: Room; onHome: () => void; onOpen: (dimension: string) => void; onReview: (area: string) => void;
}) {
  const { area } = room;
  const meta = area.decisions.length ? `${area.decisions.length} decisions` : undefined;
  return (
    <div className="fp-roomhall" data-testid="fp-room-hall" data-area={area.id} data-source={area.def.source}>
      <Breadcrumb crumbs={[{ label: 'What needs you', onClick: onHome }, { label: area.label }]} meta={meta}
        onClose={onHome} closeLabel={`Close ${area.label}`} />
      <SettleBar snap={snap} room={room} onOpen={onOpen} onReview={onReview} decisionsButton={area.id !== 'vision'} />
      <div className="fp-roomhall-body fp-hall-pad">
        <Body snap={snap} room={room} onOpen={onOpen} />
      </div>
    </div>
  );
}
