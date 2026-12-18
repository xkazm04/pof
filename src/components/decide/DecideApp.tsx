'use client';

/**
 * The Decision Studio page (`/decide?g=<gameId>[&d=<dimension>]`): one decision per screen, fitted to the window.
 * The slim top bar (game, area › decision, state, "n of N" stepping, the jump menu), then the sheet: the question as
 * the title, the round switcher, the newest round's variants as a gallery, and the feedback dock. With no `d`, the
 * first explored decision opens. The URL is the state: `g` / `d` are pushed (Next folds `history.pushState` into
 * `useSearchParams`, so Back works). Light Blueprint look from the lab tokens, in the Floor Plan hall's style.
 * Question mode: after a submit or "Skip for now" the page says what was saved ("Saved: Animation -> B") and goes to
 * the next decision still exploring, in area order; the top bar counts "Answered x of N".
 */
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { labFontVars } from '@/components/layout-lab/fonts';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { StudioSubmit } from '@/lib/decision-studio/types';
import { DecisionBar } from './DecisionBar';
import { savedText } from './draft';
import { JumpMenu } from './JumpMenu';
import { answerCount, buildRoster, newestRound, nextExploring, stepRows } from './rosterModel';
import { Stage } from './Stage';
import { useGames, useStudio } from './useStudio';
import './decide.css';
import './decide-gallery.css';
import './decide-option.css';

function pushParams(next: Record<string, string | null>) {
  const params = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(next)) { if (v) params.set(k, v); else params.delete(k); }
  window.history.pushState(null, '', `?${params.toString()}`);
}

export function DecideApp() {
  const params = useSearchParams();
  const { games, error: gamesError } = useGames();
  const gameId = params.get('g') ?? games?.find((x) => !x.problem)?.id ?? null;
  const { read, presets, seen, reload, markSeen } = useStudio(gameId);

  const groups = read.kind === 'ok' ? buildRoster(read.snap, read.studio.explorations, seen) : [];
  const rows = groups.flatMap((gr) => gr.rows);
  const steps = stepRows(groups);
  const dimension = params.get('d') ?? steps[0]?.dimension ?? null;
  const row = dimension ? rows.find((r) => r.dimension === dimension) : undefined;

  // The open decision's rounds count as seen once on screen (also when the URL opened it, or a round landed while open).
  const openEx = row?.exploration;
  const openNewest = openEx ? newestRound(openEx) : 0;
  useEffect(() => { if (openEx) markSeen(openEx.id, openNewest); }, [openEx, openNewest, markSeen]);

  const select = useCallback((d: string) => pushParams({ d }), []);
  const question = openEx?.question ?? row?.question ?? row?.label;

  // The fast flow: after a submit (or "Skip for now"), confirm in one line and go to the next open decision.
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), UI_TIMEOUTS.toast);
    return () => window.clearTimeout(t);
  }, [flash]);
  const moveOn = (saved: string | null) => {
    if (!row) return;
    const next = nextExploring(groups, row.dimension);
    setFlash(saved ?? (next ? null : 'No other decision is waiting'));
    if (next) select(next.dimension);
  };
  const onSaved = (sent: StudioSubmit) => {
    if (row?.exploration) moveOn(savedText(row.exploration, sent, row.label));
  };
  const answered = answerCount(rows);

  return (
    <div className={`dc-root ${labFontVars}`} data-theme="blueprint" data-lab-root>
      <DecisionBar
        games={games}
        gameId={gameId}
        onGame={(g) => pushParams({ g, d: null })}
        areaLabel={row ? groups.find((gr) => gr.id === row.area)?.label : undefined}
        row={row}
        steps={steps}
        onStep={select}
        answered={read.kind === 'ok' ? answered : undefined}
        flash={flash}
        jump={read.kind === 'ok' && (
          <JumpMenu snap={read.snap} explorations={read.studio.explorations} seen={seen} selected={dimension ?? undefined}
            total={rows.length} onSelect={select} />
        )}
      />
      {gamesError && <InlineErrorRetry message={`Games list unavailable: ${gamesError}`} onRetry={() => window.location.reload()} />}
      <main className="dc-sheet" aria-labelledby={question ? 'dc-question' : undefined}>
        {!gameId && games && <p className="dc-empty">No game is registered yet.</p>}
        {gameId && read.kind === 'loading' && <div className="dc-empty"><LoadingRow label="Loading the decisions…" /></div>}
        {gameId && read.kind === 'error' && <div className="dc-empty"><InlineErrorRetry message={read.message} onRetry={reload} /></div>}
        {read.kind === 'ok' && read.statusError && <InlineErrorRetry message={`Project status unavailable: ${read.statusError}`} onRetry={reload} dense />}
        {gameId && read.kind === 'ok' && (row ? (
          <>
            <div className="dc-head">
              <h1 id="dc-question" className="dc-question">{question}</h1>
              {(row.answer || row.proposal) && (
                <p className="dc-answer" title={row.answer ?? row.proposal}>
                  <b>{row.answer ? 'Answer now' : 'Drafted answer'}</b> {row.answer ?? row.proposal}
                </p>
              )}
              {openEx?.ownerNote && <p className="dc-answer" title={openEx.ownerNote}><b>Your note</b> {openEx.ownerNote}</p>}
            </div>
            <Stage key={`${gameId}:${row.dimension}`} gameId={gameId} row={row} presets={presets} councilRuns={read.studio.councilRuns}
              onChanged={reload} onSaved={onSaved} onSkip={() => moveOn(null)} />
          </>
        ) : (
          <p className="dc-empty">{dimension ? `This game has no decision ${dimension}.` : 'No decision is being explored yet. Open one from All decisions.'}</p>
        ))}
      </main>
    </div>
  );
}
