'use client';

/**
 * The hall with nothing selected, "What needs you", in two columns that each scroll inside the hall: the headline (the
 * owner's top move, or plainly that nothing needs them), the drafts as a list with quick Confirm / Change, and what
 * changed since the last visit; beside it the two lanes of every open problem.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { planDecisions } from '../model';
import type { GameStatus } from '../useGameStatus';
import { DraftList } from './DraftList';
import { Lanes } from './Lanes';
import { SinceLastVisit } from './SinceLastVisit';
import { TopMove, ownerTopOf } from './TopMove';

export function Home({ snap, act, lastVisit, onOpen, onReview }: {
  snap: StatusSnapshot; act: GameStatus['act']; lastVisit: string | null;
  onOpen: (dimension: string) => void; onReview: (area: string | null) => void;
}) {
  const top = ownerTopOf(snap);
  const drafts = planDecisions(snap).filter((d) => d.state === 'proposed');
  const n = drafts.length;
  return (
    <div className="fp-home" data-testid="fp-home" data-lanes={snap.blockers.length > 0 || undefined}>
      <div className="fp-home-main">
        <TopMove snap={snap} act={act} onOpen={onOpen} />
        <DraftList snap={snap} decisions={drafts} act={act} onOpen={onOpen} onReview={() => onReview(null)} testId="fp-drafts"
          title={n ? `${n} ${n === 1 ? 'draft' : 'drafts'} to review` : 'No drafts waiting'} limit={top ? 3 : 6} empty="Claude Code has no drafts waiting for you." />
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
