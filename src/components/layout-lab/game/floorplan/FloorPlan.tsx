'use client';

/**
 * Floor Plan v2 as the Cockpit Overview of a registered game: reads the game's project status live (`useGameStatus`)
 * and draws the plan (eight rooms around the hall). What the hall shows is component state: "What needs you" (home), an
 * open room, a decision, or the review of drafts. Escape steps back (decision or review to its room, a room to home).
 * No status yet (404): the empty state with the line to tell the agent. A failed read: the reason with Retry, over the
 * `fallback` (the registered game's facts). A failed RE-read keeps the last plan on screen and says it is stale.
 * `intro` (the Cockpit's title + "where it stands" strip) heads every state EXCEPT the drawn plan: there the app's top
 * bar already names the game, and the plan takes the height.
 */
import { useMemo, useState, type ReactNode } from 'react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { CopyButton } from '@/components/ui/CopyButton';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { useSuspendableEffect } from '@/hooks/useSuspend';
import { BlockEnvContext } from './blocks/blockContext';
import { Hall, type HallNav, type Selection } from './hall/Hall';
import { useLastVisit } from './hall/useLastVisit';
import { Legend } from './plan/Legend';
import { PlanView } from './plan/PlanView';
import { draftIds, planRooms } from './planModel';
import { useGameStatus, type GameStatus } from './useGameStatus';
import './floorplan.css';
import './floorplan-hall.css';
import './floorplan-blocks.css';
import './floorplan-sheet.css';

export const ONBOARD_LINE = 'onboard this game into Poof';

export function FloorPlanEmpty({ title }: { title: string }) {
  return (
    <section className="fp-empty" data-testid="fp-empty" aria-labelledby="fp-empty-h">
      <h3 id="fp-empty-h">No project status yet.</h3>
      <p>Tell your agent:</p>
      <p className="fp-onboard">
        <code data-testid="fp-onboard-line">{ONBOARD_LINE}</code>
        <CopyButton text={ONBOARD_LINE} size="sm" tooltip="Copy the line" aria-label="Copy the line to tell your agent" />
      </p>
      <p className="fp-muted">
        It reads {title} and fills in its plan: eight rooms with every design decision in them, what is in the way, ranked,
        and the next move. This page shows it the moment the agent writes.
      </p>
    </section>
  );
}

function activeArea(sel: Selection, snap: StatusSnapshot): string | null {
  if (sel.kind === 'room') return sel.area;
  if (sel.kind === 'decision') return snap.dimensions[sel.dimension]?.area ?? null;
  return sel.kind === 'review' ? sel.area : null;
}

function Plan({ snap, title, live, act, gameId, lastVisit, sel, setSel }: {
  snap: StatusSnapshot; title: string; live: boolean; act: GameStatus['act']; gameId: string; lastVisit: string | null;
  sel: Selection; setSel: (s: Selection) => void;
}) {
  const rooms = useMemo(() => planRooms(snap), [snap]);
  const env = useMemo(() => ({ gameId, blockers: snap.blockers }), [gameId, snap.blockers]);
  const active = activeArea(sel, snap);
  const nav: HallNav = {
    home: () => setSel({ kind: 'home' }),
    room: (area) => setSel({ kind: 'room', area }),
    open: (dimension) => setSel({ kind: 'decision', dimension }),
    review: (area) => setSel({ kind: 'review', area, ids: draftIds(snap, area ?? undefined), index: 0 }),
    step: (index) => { if (sel.kind === 'review') setSel({ ...sel, index }); },
  };
  useSuspendableEffect(() => {
    if (sel.kind === 'home') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
      if (sel.kind === 'room') setSel({ kind: 'home' });
      else setSel(active ? { kind: 'room', area: active } : { kind: 'home' });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sel, active, setSel]);
  return (
    <BlockEnvContext.Provider value={env}>
      <PlanView rooms={rooms} active={active} title={title} legend={<Legend snap={snap} />}
        onRoom={(area) => setSel(sel.kind === 'room' && sel.area === area ? { kind: 'home' } : { kind: 'room', area })}
        hall={<Hall snap={snap} title={title} live={live} act={act} sel={sel} rooms={rooms} lastVisit={lastVisit} nav={nav} />} />
    </BlockEnvContext.Provider>
  );
}

export function FloorPlan({ gameId, title, fallback, intro }: { gameId: string; title: string; fallback: ReactNode; intro?: ReactNode }) {
  const status = useGameStatus(gameId);
  const lastVisit = useLastVisit(gameId);
  const [sel, setSel] = useState<Selection>({ kind: 'home' });
  const [selGame, setSelGame] = useState(gameId);
  if (selGame !== gameId) { setSelGame(gameId); setSel({ kind: 'home' }); }
  const { read } = status;

  if (read.kind === 'loading') {
    return <>{intro}<div className="fp" data-testid="floorplan" data-state="loading"><LoadingRow label="Reading the project status…" color="var(--lab-ink)" /></div></>;
  }
  if (read.kind === 'none') return <>{intro}<div className="fp" data-testid="floorplan" data-state="none"><FloorPlanEmpty title={title} /></div></>;
  if (read.kind === 'error') {
    return (
      <>
        {intro}
        <div className="fp fp-fallback" data-testid="floorplan" data-state="error">
          <InlineErrorRetry message={`Project status unavailable: ${read.message}`} onRetry={status.reread} />
          {fallback}
        </div>
      </>
    );
  }
  return (
    <div className="fp" data-testid="floorplan" data-state="ok" data-screen={sel.kind}>
      {read.stale && <InlineErrorRetry message={`Showing the last plan read; the newest read failed: ${read.stale}`} onRetry={status.reread} />}
      <Plan snap={read.snap} title={title} live={status.live} act={status.act} gameId={gameId} lastVisit={lastVisit} sel={sel} setSel={setSel} />
    </div>
  );
}
