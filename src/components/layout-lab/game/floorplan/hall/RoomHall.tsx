'use client';

/**
 * The hall with a room open: the breadcrumb (with "N drafts in this room" + Review, and close), then two columns that
 * each scroll inside the hall. The side column leads with what the owner can settle here: the room's open questions
 * (answer in place, or let Claude Code decide; an answer lands in the inbox and tells the agent what to fill in), its
 * problems, its drafts with quick Confirm / Change, and every decision as a chip. The main column is the room's full
 * view at hall size (`openBlocksOf`: the room blocks the hall does not already draw, then the hall blocks).
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { HallBlocks } from '../blocks/Block';
import { decisionClick } from '../model';
import { openBlocksOf, type Room } from '../planModel';
import { NOT_DRAWN } from '../room/RoomFallback';
import type { GameStatus } from '../useGameStatus';
import { Breadcrumb } from './Breadcrumb';
import { DecisionChips } from './DecisionChips';
import { DraftList } from './DraftList';
import { DraftsCta } from './DraftsCta';
import { ProblemStrip } from './ProblemStrip';

export function RoomHall({ snap, room, act, onHome, onOpen, onReview }: {
  snap: StatusSnapshot; room: Room; act: GameStatus['act']; onHome: () => void; onOpen: (dimension: string) => void; onReview: (area: string) => void;
}) {
  const { area } = room;
  const blocks = openBlocksOf(room.view);
  const asks = area.decisions.filter((d) => d.state === 'open' || d.state === 'asked');
  const drafts = area.decisions.filter((d) => d.state === 'proposed');
  const pending = new Set(area.decisions.filter((d) => decisionClick(snap, d.id, d.label)?.state === 'pending').map((d) => d.id));
  const meta = `${area.decisions.length} decisions${area.problems.length ? ` · ${area.problems.length} ${area.problems.length === 1 ? 'problem' : 'problems'}` : ''}`;
  return (
    <div className="fp-roomhall" data-testid="fp-room-hall" data-area={area.id}>
      <Breadcrumb crumbs={[{ label: 'What needs you', onClick: onHome }, { label: area.label }]} meta={meta}
        right={<DraftsCta n={drafts.length} where="in this room" onReview={() => onReview(area.id)} />}
        onClose={onHome} closeLabel={`Close ${area.label}`} />
      <div className="fp-split">
        <div className="fp-split-main fp-hall-pad">
          {blocks.length > 0 ? <HallBlocks blocks={blocks} /> : <p className="fp-not-drawn" data-testid="fp-hall-not-drawn">{NOT_DRAWN}</p>}
        </div>
        <aside className="fp-split-side" aria-label={`What you can settle in ${area.label}`}>
          <DraftList snap={snap} decisions={asks} act={act} onOpen={onOpen} ask showArea={false} limit={4} clip={110}
            title={asks.length === 1 ? 'A question for you' : `${asks.length} questions for you`} />
          <ProblemStrip problems={area.problems} onOpen={onOpen} />
          <DraftList snap={snap} decisions={drafts} act={act} onOpen={onOpen} showArea={false} limit={4} clip={110}
            title={`${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'} to confirm`} />
          <DecisionChips decisions={area.decisions} pending={pending} onOpen={onOpen} title="All decisions here" />
        </aside>
      </div>
    </div>
  );
}
