'use client';

/**
 * What a game nothing has been written about says on its plan: that, and the request to hand its agent. It shows only
 * when both the plan and the Hall were read and hold nothing, so a game that could not be read is never taken for an
 * empty one, and it leaves by itself with the first fact.
 */
import { useEffect, useRef } from 'react';
import s from '../home/HomeNotice.module.css';
import n from './NewGame.module.css';
import { CopyRequest } from '../home/HomeNotice';
import { useHallRead } from '../shell/needsYou';
import { useGamesList } from '@/stores/gamesListStore';
import type { FloorL0 } from '@/lib/floor/types';
import type { HallWaiting } from './types';

/** The plan holds no room, problem, decision or word about the game, and no agent is at work on it. */
export function planIsBlank(l0: FloorL0): boolean {
  return !l0.areas.length && !l0.blockers?.length && !l0.decisionAreas?.length && !l0.readiness && !l0.meta.genre && !l0.meta.pitch
    && l0.hall.pendingDecisions.state === 'no-source' && !l0.hall.workingAgents.value && l0.structure.source === 'derived';
}

export function NewGame({ gameId, l0, waiting }: { gameId: string; l0: FloorL0; waiting?: HallWaiting }) {
  const { state, empty } = useHallRead(gameId);
  const { games } = useGamesList();
  const box = useRef<HTMLElement>(null);
  const show = planIsBlank(l0) && empty && state !== 'unread' && waiting?.count === 0;
  // The stage zooms on the wheel; over this panel the wheel scrolls it.
  useEffect(() => {
    const el = box.current;
    const keep = (e: WheelEvent) => e.stopPropagation();
    el?.addEventListener('wheel', keep);
    return () => el?.removeEventListener('wheel', keep);
  }, [show]);
  if (!show) return null;
  return (
    <section ref={box} className={n.panel} data-plate-ui aria-label="Nothing written yet" data-testid="floor-new-game">
      <div className={s.page}>
        <p className={n.lead}>Nothing has been written about {l0.meta.title} yet. This plan fills in by itself as your agent writes.</p>
        <CopyRequest folder={games.find((g) => g.id === gameId)?.root} />
      </div>
    </section>
  );
}
