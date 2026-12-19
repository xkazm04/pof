'use client';

/**
 * The completion sheet: the end of onboarding in /decide. Opens by itself when the owner runs out of decisions waiting
 * on them, or from the top bar's "Finish onboarding" / "Finish (n open)". Per area: settled of total, with a check when
 * the area is complete; the open decisions (each opens in /decide); then "Move to the Floor Plan" (`POST
 * .../studio/handoff`: phase, the planned room fill, the agent's request; then the Floor Plan opens) or "Keep
 * deciding". Moving with open decisions is allowed: they stay open on the Floor Plan. A game already past onboarding
 * (phase set and not `concept`, or the fill run logged) gets "Open the Floor Plan", which only navigates.
 * The shared `ui/Modal`: focus trapped, Escape closes, focus returns to the trigger.
 */
import { useState } from 'react';
import { Check } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { MARK_LABEL, type MarkKind } from '@/components/layout-lab/game/floorplan/model';
import type { Completion } from '@/lib/decision-studio/completion';
import { decideUrls, postHandoff } from './api';

export interface CompletionSheetProps {
  open: boolean;
  onClose: () => void;
  gameId: string;
  completion: Completion;
  /** The game is past onboarding: the primary button only opens the Floor Plan. */
  handedOff: boolean;
  /** Open one decision in this page (the sheet closes). */
  onOpenDecision: (dimension: string) => void;
}

const stateWord = (state: string) => (MARK_LABEL[state as MarkKind] ?? state).toLowerCase();

export function CompletionSheet({ open, onClose, gameId, completion, handedOff, onOpenDecision }: CompletionSheetProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { total, settled, open: openList, byArea } = completion;
  const areaLabel = new Map(byArea.map((a) => [a.area, a.label]));

  const move = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await postHandoff(gameId);
    if (r.ok) { window.location.assign(r.data.floorPlanUrl); return; }
    setBusy(false);
    setError(`Nothing was moved: ${r.error}`);
  };

  return (
    <Modal open={open} onClose={onClose} title="Finish onboarding" className="dc-complete max-w-[min(94vw,720px)]">
      <div className="dc-complete-body" data-testid="dc-complete">
        <p className="dc-complete-lead">
          {openList.length === 0
            ? <>Every decision is settled: <b>{settled} of {total}</b>.</>
            : <><b>{settled} of {total}</b> decisions settled, {openList.length} still open.{' '}
              {handedOff ? 'They stay open on the Floor Plan.' : 'You can move now; open decisions stay open on the Floor Plan.'}</>}
        </p>
        <ul className="dc-complete-areas" aria-label="Decisions per area">
          {byArea.map((a) => {
            const done = a.settled === a.total;
            return (
              <li key={a.area} data-area={a.area} data-complete={done || undefined}>
                <span className="dc-complete-area">{a.label}</span>
                <span className="dc-complete-count">{a.settled} of {a.total}</span>
                <span className="dc-complete-check">{done && <Check size={16} aria-label="complete" />}</span>
              </li>
            );
          })}
        </ul>
        {openList.length > 0 && (
          <section aria-labelledby="dc-complete-open">
            <h3 id="dc-complete-open" className="dc-complete-head">Still open ({openList.length})</h3>
            <ul className="dc-complete-open">
              {openList.map((d) => (
                <li key={d.dimension} data-dimension={d.dimension}>
                  <a className="dc-link focus-ring" href={decideUrls.decide(gameId, d.dimension)}
                    onClick={(e) => { e.preventDefault(); onOpenDecision(d.dimension); }}>{d.label}</a>
                  <span className="dc-complete-sub">{areaLabel.get(d.area) ?? d.area} · {stateWord(d.state)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {error && <p className="dc-error-text" role="alert">{error}</p>}
        <div className="dc-complete-actions">
          <button type="button" className="dc-btn dc-btn-quiet focus-ring" onClick={onClose}>Keep deciding</button>
          {handedOff ? (
            <a className="dc-btn dc-btn-primary focus-ring" href={decideUrls.floorPlan(gameId)} data-testid="dc-complete-go">Open the Floor Plan</a>
          ) : (
            <button type="button" className="dc-btn dc-btn-primary focus-ring" data-testid="dc-complete-go" disabled={busy} aria-busy={busy || undefined}
              onClick={move}>
              {busy ? 'Moving…' : 'Move to the Floor Plan'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
