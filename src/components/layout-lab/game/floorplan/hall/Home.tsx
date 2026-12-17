'use client';

/** The hall with nothing selected, "What needs you": the top move, the two lanes, then what changed and the drafts. */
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
    <div className="fp-home" data-testid="fp-home">
      <div className="fp-hall-pad">
        <TopMove snap={snap} act={act} onOpen={onOpen} />
        {snap.blockers.length > 0 && <Lanes snap={snap} act={act} onOpen={onOpen} topId={top?.kind === 'problem' ? top.b.id : undefined} />}
      </div>
      <div className="fp-hall-foot">
        <SinceLastVisit snap={snap} lastVisit={lastVisit} />
        <DraftsCta n={draftIds(snap).length} onReview={() => onReview(null)} />
      </div>
    </div>
  );
}
