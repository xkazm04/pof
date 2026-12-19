'use client';

/**
 * The hall with nothing selected, "What needs you", in two columns that each scroll inside the hall: the headline (the
 * owner's top move, or plainly that nothing needs them), "Ready for your review" (the owner's thoughts waiting on a
 * review, then stuck ones; only when something waits), the drafts as a list with quick Confirm / Change, and what
 * changed since the last visit; beside it the two lanes of every open problem.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { planDecisions } from '../model';
import type { GameStatus } from '../useGameStatus';
import { thoughtsOf, toReviewOf, troubleOf } from '../thoughts/thoughtModel';
import { ReadySection } from '../thoughts/ThoughtRow';
import { DraftList } from './DraftList';
import { Lanes } from './Lanes';
import { SinceLastVisit } from './SinceLastVisit';
import { TopMove, ownerTopOf } from './TopMove';

export function Home({ snap, act, lastVisit, onOpen, onReview, onThought }: {
  snap: StatusSnapshot; act: GameStatus['act']; lastVisit: string | null;
  onOpen: (dimension: string) => void; onReview: (area: string | null) => void; onThought: (id: string) => void;
}) {
  const top = ownerTopOf(snap);
  const drafts = planDecisions(snap).filter((d) => d.state === 'proposed');
  const n = drafts.length;
  const thoughts = thoughtsOf(snap);
  // The Ready rows take the room of a few draft rows, so the column still reads at a glance (it scrolls inside the hall).
  const ready = toReviewOf(thoughts).length + troubleOf(thoughts).length > 0;
  const limit = (top ? 3 : 6) - (ready ? 1 : 0);
  return (
    <div className="fp-home" data-testid="fp-home" data-lanes={snap.blockers.length > 0 || undefined}>
      <div className="fp-home-main">
        <TopMove snap={snap} act={act} onOpen={onOpen} />
        <ReadySection gameId={snap.gameId} thoughts={thoughts} onOpen={onThought} limit={top ? 2 : 3} />
        <DraftList snap={snap} decisions={drafts} act={act} onOpen={onOpen} onReview={() => onReview(null)} testId="fp-drafts"
          title={n ? `${n} ${n === 1 ? 'draft' : 'drafts'} to review` : 'No drafts waiting'} limit={limit} empty="Claude Code has no drafts waiting for you." />
        <div className="fp-hall-foot">
          <SinceLastVisit snap={snap} lastVisit={lastVisit} />
        </div>
      </div>
      {snap.blockers.length > 0 && (
        <div className="fp-home-side">
          <Lanes snap={snap} act={act} onOpen={onOpen} topId={top?.kind === 'problem' ? top.b.id : undefined} />
        </div>
      )}
    </div>
  );
}
