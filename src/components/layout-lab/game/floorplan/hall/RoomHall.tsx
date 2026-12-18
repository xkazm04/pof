'use client';

/**
 * The hall with a room open: the breadcrumb (with "N drafts in this room" + Review, and close), the room's pulse that
 * Poof derives itself (decisions, problems, evidence, changes), then two columns that each scroll inside the hall.
 * The main column grows the room's resting picture into its detail: the LEAD block first at full width (Ship: the
 * milestone line Poof draws from the meta), then the rest of the room's view in two columns (`hallLayoutOf`). The side
 * column leads with what the agent needs from the owner to estimate this room (its `asks`, each opening the decision to
 * answer), then the room's open questions (answer in place), its problems, its drafts with quick Confirm / Change, and
 * every decision as a chip.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { AsksBlock } from '../blocks/AsksBlock';
import { Block, HallBlocks } from '../blocks/Block';
import { MilestoneLine } from '../blocks/MilestoneLine';
import { decisionClick } from '../model';
import { hallLayoutOf, type Room } from '../planModel';
import { NOT_DRAWN } from '../room/RoomFallback';
import type { GameStatus } from '../useGameStatus';
import { Breadcrumb } from './Breadcrumb';
import { DecisionChips } from './DecisionChips';
import { DraftList } from './DraftList';
import { DraftsCta } from './DraftsCta';
import { ProblemStrip } from './ProblemStrip';
import { PulseBand } from './PulseBand';

export function RoomHall({ snap, room, act, onHome, onOpen, onReview }: {
  snap: StatusSnapshot; room: Room; act: GameStatus['act']; onHome: () => void; onOpen: (dimension: string) => void; onReview: (area: string) => void;
}) {
  const { area } = room;
  const { lead, rest, asks } = hallLayoutOf(room.view);
  const questions = area.decisions.filter((d) => d.state === 'open' || d.state === 'asked');
  const drafts = area.decisions.filter((d) => d.state === 'proposed');
  const pending = new Set(area.decisions.filter((d) => decisionClick(snap, d.id, d.label)?.state === 'pending').map((d) => d.id));
  const drawn = !!lead || rest.length > 0 || !!room.timeline;
  const updated = room.view ? `drawn by ${room.view.by} ${new Date(room.view.updatedAt).toISOString().slice(0, 10)}` : 'not drawn yet';
  return (
    <div className="fp-roomhall" data-testid="fp-room-hall" data-area={area.id}>
      <Breadcrumb crumbs={[{ label: 'What needs you', onClick: onHome }, { label: area.label }]} meta={`${area.decisions.length} decisions · ${updated}`}
        right={<DraftsCta n={drafts.length} where="in this room" onReview={() => onReview(area.id)} />}
        onClose={onHome} closeLabel={`Close ${area.label}`} />
      <PulseBand snap={snap} area={area} />
      <div className="fp-split">
        <div className="fp-split-main fp-hall-pad">
          {room.timeline && <div className="fp-hall-lead"><MilestoneLine t={room.timeline} asOf={snap.asOf} density="hall" /></div>}
          {lead && <div className="fp-hall-lead" data-testid="fp-hall-lead"><Block b={lead} density="hall" /></div>}
          {rest.length > 0 && <HallBlocks blocks={rest} />}
          {!drawn && <p className="fp-not-drawn" data-testid="fp-hall-not-drawn">{NOT_DRAWN}</p>}
        </div>
        <aside className="fp-split-side" aria-label={`What you can settle in ${area.label}`}>
          {asks.map((b, i) => <AsksBlock key={i} b={b} decisions={snap.dimensions} onOpen={onOpen} />)}
          <DraftList snap={snap} decisions={questions} act={act} onOpen={onOpen} ask showArea={false} limit={4} clip={110}
            title={questions.length === 1 ? 'A question for you' : `${questions.length} questions for you`} />
          <ProblemStrip problems={area.problems} onOpen={onOpen} />
          <DraftList snap={snap} decisions={drafts} act={act} onOpen={onOpen} showArea={false} limit={4} clip={110}
            title={`${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'} to confirm`} />
          <DecisionChips decisions={area.decisions} pending={pending} onOpen={onOpen} title="All decisions here" />
        </aside>
      </div>
    </div>
  );
}
