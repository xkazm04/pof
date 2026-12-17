'use client';

/**
 * The Floor Plan as the Cockpit Overview of a registered game (WP3): reads the game's project status live
 * (`useGameStatus`) and shows one of three screens, by component state (Back always returns to the plan):
 *  - the whole plan (L0), `FloorPlanView`;
 *  - one decision in full (L2), `DecisionSheet`;
 *  - only the problems, each with its cause, mover and choices, `ProblemsView`.
 * No status yet (404): the empty state, with the one line to tell the agent. A failed read: the reason with Retry, over
 * the `fallback` (the registered game's facts). A failed RE-read keeps the last plan on screen and says it is stale.
 */
import { useState, type ReactNode } from 'react';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { CopyButton } from '@/components/ui/CopyButton';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { DecisionSheet } from './DecisionSheet';
import { FloorPlanView } from './FloorPlanView';
import { ProblemsView } from './ProblemList';
import { useGameStatus } from './useGameStatus';
import './floorplan.css';

export const ONBOARD_LINE = 'onboard this game into Poof';

type Screen = { kind: 'plan' } | { kind: 'problems' } | { kind: 'decision'; dimension: string };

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
        It reads {title} and fills in its plan: ten rooms with every design decision as a mark, what is in the way, ranked,
        and the next move. This page shows it the moment the agent writes.
      </p>
    </section>
  );
}

export function FloorPlan({ gameId, title, fallback }: { gameId: string; title: string; fallback: ReactNode }) {
  const status = useGameStatus(gameId);
  const [screen, setScreen] = useState<Screen>({ kind: 'plan' });
  const [screenGame, setScreenGame] = useState(gameId);
  if (screenGame !== gameId) { setScreenGame(gameId); setScreen({ kind: 'plan' }); }
  const { read } = status;

  if (read.kind === 'loading') {
    return <div className="fp" data-testid="floorplan" data-state="loading"><LoadingRow label="Reading the project status…" color="var(--lab-ink)" /></div>;
  }
  if (read.kind === 'none') return <div className="fp" data-testid="floorplan" data-state="none"><FloorPlanEmpty title={title} /></div>;
  if (read.kind === 'error') {
    return (
      <div className="fp fp-fallback" data-testid="floorplan" data-state="error">
        <InlineErrorRetry message={`Project status unavailable: ${read.message}`} onRetry={status.reread} />
        {fallback}
      </div>
    );
  }
  const { snap } = read;
  const open = (dimension: string) => setScreen({ kind: 'decision', dimension });
  const back = () => setScreen({ kind: 'plan' });
  return (
    <div className="fp" data-testid="floorplan" data-state="ok" data-screen={screen.kind}>
      {read.stale && <InlineErrorRetry message={`Showing the last plan read; the newest read failed: ${read.stale}`} onRetry={status.reread} />}
      {screen.kind === 'plan' && <FloorPlanView snap={snap} title={title} live={status.live} act={status.act} onOpen={open}
        onOnlyProblems={() => setScreen({ kind: 'problems' })} />}
      {screen.kind === 'problems' && <ProblemsView snap={snap} act={status.act} onOpen={open} onBack={back} />}
      {screen.kind === 'decision' && <DecisionSheet key={screen.dimension} snap={snap} dimension={screen.dimension}
        act={status.act} onBack={back} onOpen={open} />}
    </div>
  );
}
