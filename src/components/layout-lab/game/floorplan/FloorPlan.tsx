'use client';

/**
 * Floor Plan v2 as the Cockpit Overview of a registered game: reads the game's project status live (`useGameStatus`)
 * and draws the plan (seven rooms around the hall, `PLAN_ROOMS`). What the hall shows is component state: "What needs you" (home), an
 * open room, a decision, the review of drafts, or an owner's thought. Escape steps back (decision or review to its
 * room, a thought to where it was opened from, a room to home).
 * No status yet (404): the empty state with the line to tell the agent. A failed read: the reason with Retry, over the
 * `fallback` (the registered game's facts). A failed RE-read keeps the last plan on screen and says it is stale.
 * `intro` (the Cockpit's title + "where it stands" strip) heads every state EXCEPT the drawn plan: there the app's top
 * bar already names the game, and the plan takes the height.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { roomOfDecision, type StatusSnapshot } from '@pof-std/contracts';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { CopyButton } from '@/components/ui/CopyButton';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { useSuspendableEffect } from '@/hooks/useSuspend';
import { BlockEnvContext } from './blocks/blockContext';
import { Hall, type HallNav, type Selection } from './hall/Hall';
import { useLastVisit } from './hall/useLastVisit';
import { PlanView } from './plan/PlanView';
import { draftIds, planRooms } from './planModel';
import { useDevFlags, useDevModule } from './useDevStatus';
import { useGameStatus, type GameStatus } from './useGameStatus';
import { err } from '@/types/result';
import './floorplan.css';
import './floorplan-hall.css';
import './floorplan-blocks.css';
import './floorplan-sheet.css';
import './floorplan-content.css';
import './floorplan-production.css';
import './floorplan-shelves.css';
import './floorplan-thoughts.css';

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
        It reads {title} and fills in its plan: seven rooms with every design decision, character and asset in them, what is in the way, ranked,
        and the next move. This page shows it the moment the agent writes.
      </p>
    </section>
  );
}

function activeArea(sel: Selection, snap: StatusSnapshot): string | null {
  if (sel.kind === 'room') return sel.area;
  if (sel.kind === 'decision') { const d = snap.dimensions[sel.dimension]; return d ? roomOfDecision(sel.dimension, d.area) : null; }
  if (sel.kind === 'thought') return snap.thoughts?.find((t) => t.id === sel.id)?.room ?? (sel.back.kind === 'room' ? sel.back.area : null);
  return sel.kind === 'review' ? sel.area : null;
}

function Plan({ snap, title, live, act, gameId, lastVisit, sel, setSel }: {
  snap: StatusSnapshot; title: string; live: boolean; act: GameStatus['act']; gameId: string; lastVisit: string | null;
  sel: Selection; setSel: (s: Selection) => void;
}) {
  const rooms = useMemo(() => planRooms(snap), [snap]);
  const env = useMemo(() => ({ gameId, blockers: snap.blockers, asOf: snap.asOf }), [gameId, snap.blockers, snap.asOf]);
  const active = activeArea(sel, snap);
  const nav: HallNav = {
    home: () => setSel({ kind: 'home' }),
    room: (area) => setSel({ kind: 'room', area }),
    open: (dimension) => setSel({ kind: 'decision', dimension }),
    review: (area) => setSel({ kind: 'review', area, ids: draftIds(snap, area ?? undefined), index: 0 }),
    step: (index) => { if (sel.kind === 'review') setSel({ ...sel, index }); },
    thought: (id) => setSel({ kind: 'thought', id, back: sel.kind === 'room' ? { kind: 'room', area: sel.area } : { kind: 'home' } }),
  };
  useSuspendableEffect(() => {
    if (sel.kind === 'home') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
      // A third-layer dialog is open but focus fell to the page: Escape is the dialog's, not the room's.
      if (document.querySelector('.fp-pop [role="dialog"]')) return;
      if (sel.kind === 'room') setSel({ kind: 'home' });
      else if (sel.kind === 'thought') setSel(sel.back);
      else setSel(active ? { kind: 'room', area: active } : { kind: 'home' });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sel, active, setSel]);
  return (
    <BlockEnvContext.Provider value={env}>
      <PlanView rooms={rooms} snap={snap} active={active} title={title}
        onRoom={(area) => setSel(sel.kind === 'room' && sel.area === area ? { kind: 'home' } : { kind: 'room', area })}
        hall={<Hall snap={snap} title={title} live={live} act={act} sel={sel} rooms={rooms} lastVisit={lastVisit} nav={nav} />} />
    </BlockEnvContext.Provider>
  );
}

/** Development only: what the deep projection / preview flags show over the plan (`useDevStatus`). */
const DEEP_NOTE = 'Synthetic projection, about eight months in: every number is invented to test the page at depth. Clicks are off.';
const PREVIEW_NOTE = 'Preview: the rooms show the views the game’s agent would write under the new guide. Nothing is stored.';
const offline: GameStatus['act'] = async () => err('This is the synthetic deep projection: clicks are off.');

export function FloorPlan({ gameId, title, fallback, intro }: { gameId: string; title: string; fallback: ReactNode; intro?: ReactNode }) {
  const live = useGameStatus(gameId);
  const lastVisit = useLastVisit(gameId);
  const [sel, setSel] = useState<Selection>({ kind: 'home' });
  const [selGame, setSelGame] = useState(gameId);
  if (selGame !== gameId) { setSelGame(gameId); setSel({ kind: 'home' }); }
  const flags = useDevFlags();
  const dev = useDevModule(flags.deep || flags.preview);
  const deep = useMemo(() => (flags.deep && dev ? dev.deepSnapshot() : null), [flags.deep, dev]);
  const status: GameStatus = deep ? { ...live, read: { kind: 'ok', snap: deep, stale: null }, act: offline } : live;
  const read: GameStatus['read'] = flags.deep && !deep ? { kind: 'loading' }
    : status.read.kind === 'ok' && flags.preview && dev ? { ...status.read, snap: dev.withPreviewViews(status.read.snap) } : status.read;
  const note = deep ? DEEP_NOTE : flags.preview && dev ? PREVIEW_NOTE : null;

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
    <div className="fp" data-testid="floorplan" data-state="ok" data-screen={sel.kind} data-dev={deep ? 'deep' : note ? 'preview' : undefined}>
      {note && <p className="fp-dev-note" role="note" data-testid="fp-dev-note">{note}</p>}
      {read.stale && <InlineErrorRetry message={`Showing the last plan read; the newest read failed: ${read.stale}`} onRetry={status.reread} />}
      <Plan snap={read.snap} title={title} live={status.live} act={status.act} gameId={gameId} lastVisit={lastVisit} sel={sel} setSel={setSel} />
    </div>
  );
}
