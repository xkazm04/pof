'use client';

/**
 * The hall between the two rows of rooms: its header strip (title, pitch, readiness, countdown), then by selection
 * "What needs you" (nothing open), an open room, a decision, or the review of drafts.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Room } from '../planModel';
import type { GameStatus } from '../useGameStatus';
import { DecisionHall } from './DecisionHall';
import { HallHeader } from './HallHeader';
import { Home } from './Home';
import { Review } from './Review';
import { RoomHall } from './RoomHall';

export type Selection =
  | { kind: 'home' }
  | { kind: 'room'; area: string }
  | { kind: 'decision'; dimension: string }
  | { kind: 'review'; area: string | null; ids: string[]; index: number };

export interface HallNav {
  home: () => void;
  room: (area: string) => void;
  open: (dimension: string) => void;
  review: (area: string | null) => void;
  step: (index: number) => void;
}

export function Hall({ snap, title, live, act, sel, rooms, lastVisit, nav }: {
  snap: StatusSnapshot; title: string; live: boolean; act: GameStatus['act']; sel: Selection; rooms: Room[];
  lastVisit: string | null; nav: HallNav;
}) {
  const room = sel.kind === 'room' ? rooms.find((r) => r.area.id === sel.area) : undefined;
  return (
    <section id="fp-hall" className="fp-hall" data-testid="fp-hall" data-view={sel.kind} aria-label={`${title}: the hall`}>
      <HallHeader snap={snap} title={title} live={live} />
      {sel.kind === 'home' || (sel.kind === 'room' && !room) ? (
        <Home snap={snap} act={act} lastVisit={lastVisit} onOpen={nav.open} onReview={nav.review} />
      ) : sel.kind === 'room' && room ? (
        <RoomHall snap={snap} room={room} onHome={nav.home} onOpen={nav.open} onReview={nav.review} />
      ) : sel.kind === 'decision' ? (
        <DecisionHall snap={snap} dimension={sel.dimension} act={act} onHome={nav.home} onRoom={nav.room} onOpen={nav.open} />
      ) : sel.kind === 'review' ? (
        <Review snap={snap} area={sel.area} ids={sel.ids} index={sel.index} act={act} onIndex={nav.step} onHome={nav.home} onRoom={nav.room} />
      ) : null}
    </section>
  );
}
