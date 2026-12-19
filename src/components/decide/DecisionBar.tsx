'use client';

/**
 * The page's slim top bar: the game, where you are (area › decision) with the decision's state, the last submit's
 * confirmation, "Answered x of N" over a thin progress line, "n with your agent" (skipped by the stepping), the "All
 * decisions" jump menu, then "n of N" with previous / next through the decisions waiting on the owner (waiting on you
 * or a new round), "Finish onboarding" / "Finish (n open)" (the completion sheet) and the way back to the Floor Plan.
 * ← / → step (not while typing or in a dialog).
 */
import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { GameSummary } from '@/lib/games/gameSummary';
import { decideUrls } from './api';
import { isPlainKey, isTyping } from './keys';
import type { AnswerCount, RosterRow } from './rosterModel';
import { rowState } from './rosterModel';
import { MARK_LABEL, type MarkKind } from '@/components/layout-lab/game/floorplan/model';
import { StateMark } from './StateMark';
import type { DecisionStatus } from './decisionStatus';
import { StatusMark } from './StatusMark';


interface DecisionBarProps {
  games: GameSummary[] | null;
  gameId: string | null;
  onGame: (id: string) => void;
  areaLabel?: string;
  row?: RosterRow;
  steps: RosterRow[];
  onStep: (dimension: string) => void;
  jump?: ReactNode;
  /** Picked of explored, across the game's explorations. */
  answered?: AnswerCount;
  /** The last submit's one-line confirmation ("Saved: Animation -> B"). */
  flash?: string | null;
  /** Who the open decision waits on (replaces the exploration's own state mark). */
  status?: DecisionStatus;
  /** Decisions with the agent or generating: skipped by the stepping, counted here. */
  withAgent?: number;
  /** Decisions not yet settled across the whole game (all of them, explored or not); with `onFinish`, shows the Finish control. */
  openCount?: number;
  /** Opens the completion sheet. */
  onFinish?: () => void;
}

export function DecisionBar({ games, gameId, onGame, areaLabel, row, steps, onStep, jump, answered, flash, status, withAgent, openCount, onFinish }: DecisionBarProps) {
  const at = row ? steps.findIndex((r) => r.dimension === row.dimension) : -1;
  const prev = at > 0 ? steps[at - 1] : undefined;
  const next = at < 0 ? steps[0] : steps[at + 1];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPlainKey(e) || isTyping(e.target)) return;
      if (e.key === 'ArrowRight' && next) { e.preventDefault(); onStep(next.dimension); }
      else if (e.key === 'ArrowLeft' && prev) { e.preventDefault(); onStep(prev.dimension); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [next, prev, onStep]);

  const s = row ? rowState(row) : null;
  const { answered: done, total } = answered ?? { answered: 0, total: steps.length };
  return (
    <header className="dc-bar">
      <span className="dc-brand">Decision Studio</span>
      <select className="dc-game focus-ring" aria-label="Game" value={gameId ?? ''} disabled={!games} onChange={(e) => onGame(e.target.value)}>
        {!gameId && <option value="">Choose a game</option>}
        {(games ?? []).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
      </select>
      {row && (
        <nav className="dc-crumbs" aria-label="The open decision">
          {areaLabel && <><span>{areaLabel}</span><ChevronRight size={14} aria-hidden className="dc-crumb-sep" /></>}
          <b aria-current="page">{row.label}</b>
          {row.decisionState && <StateMark state={row.decisionState} word={`${(MARK_LABEL[row.decisionState as MarkKind] ?? row.decisionState).toLowerCase()} decision`} />}
          {status ? <StatusMark kind={status.kind} /> : s && row.exploration && <StateMark state={s.key} word={s.word} />}
        </nav>
      )}
      <span className="dc-bar-right">
        {flash && <span className="dc-flash" role="status" data-testid="dc-flash"><span aria-hidden>✓</span> {flash}</span>}
        <span className="dc-answered" data-testid="dc-answered">
          <span className="dc-progress" aria-hidden="true">
            <i style={{ width: `${total ? (100 * done) / total : 0}%` }} />
          </span>
          Answered {done} of {total}
        </span>
        {!!withAgent && (
          <span className="dc-with-agent" data-testid="dc-with-agent" title="Waiting on your agent or the council; Next skips them until they come back to you">
            <StatusMark kind="with-agent" word={`${withAgent} with your agent`} />
          </span>
        )}
        {jump}
        <span className="dc-stepper" role="group" aria-label="Step through the decisions waiting on you">
          <span className="dc-step-count" data-testid="dc-step-count" aria-live="polite">{at >= 0 ? at + 1 : '–'} of {steps.length}</span>
          <button type="button" className="dc-btn dc-btn-sm dc-btn-icon focus-ring" aria-label="Previous decision" aria-keyshortcuts="ArrowLeft"
            title="Previous (←)" disabled={!prev} onClick={() => prev && onStep(prev.dimension)}>
            <ChevronLeft size={16} aria-hidden />
          </button>
          <button type="button" className="dc-btn dc-btn-sm focus-ring" aria-label="Next decision" aria-keyshortcuts="ArrowRight"
            title="Next (→)" disabled={!next} onClick={() => next && onStep(next.dimension)}>
            Next<ChevronRight size={16} aria-hidden />
          </button>
        </span>
        {onFinish && openCount !== undefined && (
          <button type="button" className="dc-btn dc-btn-sm dc-finish focus-ring" data-testid="dc-finish" aria-haspopup="dialog"
            data-ready={openCount === 0 || undefined} onClick={onFinish}>
            {openCount === 0 ? 'Finish onboarding' : `Finish (${openCount} open)`}
          </button>
        )}
        {gameId && <Link className="dc-link focus-ring" href={decideUrls.floorPlan(gameId)}>Floor Plan</Link>}
      </span>
    </header>
  );
}
