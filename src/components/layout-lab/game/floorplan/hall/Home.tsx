'use client';

/**
 * The hall with nothing selected, "What needs you", in two columns that each scroll inside the hall: the top move with
 * what changed since the last visit and the drafts under it; beside it the two lanes of every open problem.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { draftIds, topMoveOf } from '../planModel';
import type { GameStatus } from '../useGameStatus';
import { DraftsCta } from './DraftsCta';
import { Lanes } from './Lanes';
import { SinceLastVisit } from './SinceLastVisit';
import { TopMove } from './TopMove';

export function Home({ snap, act, lastVisit, onOpen, onReview }: {
  snap: StatusSnapshot; act: GameStatus['act']; lastVisit: string | null;
  onOpen: (dimension: string) => void; onReview: (area: string | null) => void;
}) {
  const top = topMoveOf(snap);
  return (
    <div className="fp-home" data-testid="fp-home" data-lanes={snap.blockers.length > 0 || undefined}>
      <div className="fp-home-main">
        <TopMove snap={snap} act={act} onOpen={onOpen} />
        <div className="fp-hall-foot">
          <DraftsCta n={draftIds(snap).length} onReview={() => onReview(null)} />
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
