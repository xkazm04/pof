'use client';

/**
 * The hall with a room open: the breadcrumb (with "N drafts in this room" + Review, and close), the room's problems as a
 * strip, the room's full view at hall size (`openBlocksOf`: the room blocks the hall does not already draw, then the hall
 * blocks), and its decisions as a chip row. The body scrolls inside the hall; the page never does.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { HallBlocks } from '../blocks/Block';
import { decisionClick } from '../model';
import { draftIds, openBlocksOf, type Room } from '../planModel';
import { NOT_DRAWN } from '../room/RoomFallback';
import { Breadcrumb } from './Breadcrumb';
import { DecisionChips } from './DecisionChips';
import { DraftsCta } from './DraftsCta';
import { ProblemStrip } from './ProblemStrip';

export function RoomHall({ snap, room, onHome, onOpen, onReview }: {
  snap: StatusSnapshot; room: Room; onHome: () => void; onOpen: (dimension: string) => void; onReview: (area: string) => void;
}) {
  const { area } = room;
  const blocks = openBlocksOf(room.view);
  const drafts = draftIds(snap, area.id).length;
  const pending = new Set(area.decisions.filter((d) => decisionClick(snap, d.id, d.label)?.state === 'pending').map((d) => d.id));
  const meta = `${area.decisions.length} decisions${area.problems.length ? ` · ${area.problems.length} ${area.problems.length === 1 ? 'problem' : 'problems'} here` : ''}`;
  return (
    <div className="fp-roomhall" data-testid="fp-room-hall" data-area={area.id}>
      <Breadcrumb crumbs={[{ label: 'What needs you', onClick: onHome }, { label: area.label }]} meta={meta}
        right={<DraftsCta n={drafts} where="in this room" onReview={() => onReview(area.id)} />}
        onClose={onHome} closeLabel={`Close ${area.label}`} />
      <div className="fp-hall-pad fp-hall-scroll">
        <ProblemStrip problems={area.problems} onOpen={onOpen} />
        {blocks.length > 0 ? <HallBlocks blocks={blocks} /> : <p className="fp-not-drawn" data-testid="fp-hall-not-drawn">{NOT_DRAWN}</p>}
        <DecisionChips decisions={area.decisions} pending={pending} onOpen={onOpen} />
      </div>
    </div>
  );
}
