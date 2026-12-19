'use client';

/**
 * The Decision Studio page (`/decide?g=<gameId>[&d=<dimension>]`): one decision per screen, fitted to the window.
 * The slim top bar (game, area › decision, state, "n of N" stepping, the jump menu), then the sheet: the question as
 * the title, the round switcher, the newest round's variants as a gallery, and the feedback dock. With no `d`, the
 * first explored decision opens. The URL is the state: `g` / `d` are pushed (Next folds `history.pushState` into
 * `useSearchParams`, so Back works). Light Blueprint look from the lab tokens, in the Floor Plan hall's style.
 * Question mode: after a submit or "Skip for now" the page says what was sent and where ("Answer written to the Floor
 * Plan: Animation -> B", "Note sent to your agent: Animation") and goes to the next decision waiting on the owner, in
 * area order; the top bar counts "Answered x of N" and "n with your agent". Each decision's status
 * (`decisionStatus.ts`: waiting on you / new round / with your agent / generating / answered / decide later) drives
 * the stepping (only the first two), the popover's marks and the stage banner.
 * The end of onboarding: when no decision is left waiting on the owner, the completion sheet (`CompletionSheet.tsx`)
 * opens with what is settled per area and "Move to the Floor Plan"; the top bar's Finish control opens it any time.
 */
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { labFontVars } from '@/components/layout-lab/fonts';
import { UI_TIMEOUTS } from '@/lib/constants';
import { completionOf, isPastOnboarding } from '@/lib/decision-studio/completion';
import type { StudioSubmit } from '@/lib/decision-studio/types';
import { CompletionSheet } from './CompletionSheet';
import { DecisionBar } from './DecisionBar';
import { savedText, type Draft } from './draft';
import { settledDecisions } from './handoff';
import { JumpMenu } from './JumpMenu';
import { OpenWithMenu } from './OpenWithMenu';
import { isStep, statusesFor, withAgentCount } from './decisionStatus';
import { answerCount, buildRoster, newestRound, nextExploring, stepRows, type RosterRow } from './rosterModel';
import { Stage } from './Stage';
import { useGames, useStudio } from './useStudio';
import './decide.css';
import './decide-gallery.css';
import './decide-option.css';
import './decide-status.css';

function pushParams(next: Record<string, string | null>) {
  const params = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(next)) { if (v) params.set(k, v); else params.delete(k); }
  window.history.pushState(null, '', `?${params.toString()}`);
}

export function DecideApp() {
  const params = useSearchParams();
  const { games, error: gamesError } = useGames();
  const gameId = params.get('g') ?? games?.find((x) => !x.problem)?.id ?? null;
  const { read, presets, seen, submits, reload, markSeen, markSubmit } = useStudio(gameId);

  const groups = read.kind === 'ok' ? buildRoster(read.snap, read.studio.explorations, seen) : [];
  const rows = groups.flatMap((gr) => gr.rows);
  // Who each decision waits on; stepping and auto-advance go only through those waiting on the owner.
  const studio = read.kind === 'ok' ? read.studio : null;
  const statuses = studio ? statusesFor(rows, studio, seen, submits) : {};
  const waitsOnYou = (r: RosterRow) => isStep(statuses[r.dimension]);
  const steps = stepRows(groups, waitsOnYou);
  // With no `d`, the first step opens and stays pinned: marking it seen re-sorts the roster (unseen first), and a
  // default that followed `steps[0]` would then hop to the next decision, mark it, and so on through every one.
  const fallback = steps[0]?.dimension ?? rows.find((r) => r.exploration)?.dimension ?? null;
  const [pin, setPin] = useState<{ g: string | null; d: string } | null>(null);
  if (!params.get('d') && fallback && pin?.g !== gameId) setPin({ g: gameId, d: fallback });
  const dimension = params.get('d') ?? (pin && pin.g === gameId ? pin.d : fallback);
  const row = dimension ? rows.find((r) => r.dimension === dimension) : undefined;

  // The open decision's rounds count as seen once on screen (also when the URL opened it, or a round landed while open).
  const openEx = row?.exploration;
  const openNewest = openEx ? newestRound(openEx) : 0;
  // The open decision's seen round as it was before it opened, so its "new round" banner does not vanish on sight.
  const [frozen, setFrozen] = useState<{ exId: string; n: number } | null>(null);
  if (openEx && frozen?.exId !== openEx.id) setFrozen({ exId: openEx.id, n: seen[openEx.id] ?? 0 });
  useEffect(() => { if (openEx) markSeen(openEx.id, openNewest); }, [openEx, openNewest, markSeen]);
  const openStatus = row && studio && openEx
    ? statusesFor([row], studio, seen, submits, frozen?.exId === openEx.id ? frozen : undefined)[row.dimension]
    : undefined;

  const select = useCallback((d: string) => pushParams({ d }), []);
  const question = openEx?.question ?? row?.question ?? row?.label;

  // The fast flow: after a submit (or "Skip for now"), confirm in one line and go to the next open decision.
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), UI_TIMEOUTS.toast);
    return () => window.clearTimeout(t);
  }, [flash]);
  // The completion sheet: opened by the end of the flow (no next decision) or the top bar's Finish control.
  const [sheet, setSheet] = useState(false);
  const moveOn = (saved: string | null) => {
    if (!row) return;
    const next = nextExploring(groups, row.dimension, waitsOnYou);
    setFlash(saved);
    if (next) select(next.dimension);
    else setSheet(true);
  };
  const onSaved = (sent: StudioSubmit) => {
    if (!row?.exploration) return;
    markSubmit(row.exploration.id, new Date().toISOString());
    moveOn(savedText(row.exploration, sent, row.label));
  };
  const answered = answerCount(rows);

  // The open decision's unsent choices, so "Open with" hands over what is on screen (tagged with its exploration).
  const [live, setLive] = useState<{ exId: string; draft: Draft } | null>(null);
  const pending = openEx && live?.exId === openEx.id ? live.draft : undefined;
  const snapshot = read.kind === 'ok' ? read.snap : null;
  const completion = read.kind === 'ok' ? completionOf(snapshot) : null;
  const handoff = gameId && row && question ? {
    gameId,
    gameTitle: games?.find((x) => x.id === gameId)?.title ?? gameId,
    pitch: snapshot?.dimensions?.['vision.pitch']?.answer ?? snapshot?.meta?.pitch,
    dimension: row.dimension,
    label: row.label,
    question,
    current: row.answer ?? row.proposal,
    exploration: openEx,
    pending: pending ? { pick: pending.pick, verdicts: pending.verdicts, note: pending.note } : undefined,
    settled: settledDecisions(snapshot),
  } : null;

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
        status={openStatus}
        withAgent={withAgentCount(statuses)}
        openCount={completion?.open.length}
        onFinish={gameId && completion ? () => setSheet(true) : undefined}
        jump={read.kind === 'ok' && (
          <JumpMenu snap={read.snap} explorations={read.studio.explorations} seen={seen} selected={dimension ?? undefined}
            total={rows.length} statuses={openStatus && row ? { ...statuses, [row.dimension]: openStatus } : statuses} onSelect={select} />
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
              {handoff && <OpenWithMenu handoff={handoff} />}
              <h1 id="dc-question" className="dc-question">{question}</h1>
              {(row.answer || row.proposal) && (
                <p className="dc-answer" title={row.answer ?? row.proposal}>
                  <b>{row.answer ? 'Answer now' : 'Drafted answer'}</b> {row.answer ?? row.proposal}
                </p>
              )}
              {openEx?.ownerNote && <p className="dc-answer" title={openEx.ownerNote}><b>Your note</b> {openEx.ownerNote}</p>}
            </div>
            <Stage key={`${gameId}:${row.dimension}`} gameId={gameId} row={row} presets={presets} councilRuns={read.studio.councilRuns}
              onChanged={reload} onSaved={onSaved} onSkip={() => moveOn(null)} status={openStatus}
              onDraftChange={(d) => { if (openEx) setLive({ exId: openEx.id, draft: d }); }} />
          </>
        ) : (
          <p className="dc-empty">{dimension ? `This game has no decision ${dimension}.` : 'No decision is being explored yet. Open one from All decisions.'}</p>
        ))}
      </main>
      {gameId && completion && (
        <CompletionSheet open={sheet} onClose={() => setSheet(false)} gameId={gameId} completion={completion}
          handedOff={isPastOnboarding(snapshot)} onOpenDecision={(d) => { setSheet(false); select(d); }} />
      )}
    </div>
  );
}
