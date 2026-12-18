'use client';

/**
 * The feedback dock, one slim row under the gallery: ONE optional note (a hint, a next direction, or the owner's own
 * answer), "Skip for now" and Submit. The tiles already show the pick and keep / drop, so the dock does not repeat
 * them. Submit sends verdicts + pick (if any) + the note as one gated `StudioSubmit`; with a note and no pick the
 * server queues the note for the agent, which works out the scope (a next round, the answer, or a question back).
 * Enter submits when something is set (not while typing).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import type { Exploration, StudioSubmit } from '@/lib/decision-studio/types';
import { postSubmit, type SubmitAck } from './api';
import { buildSubmit, draftProblem, type Draft } from './draft';
import { isControl, isPlainKey } from './keys';

interface DockProps {
  gameId: string;
  exploration: Exploration;
  draft: Draft;
  onDraft: (d: Draft) => void;
  /** Called with the server's answer and what was sent; the parent clears the draft, re-reads and moves on. */
  onSubmitted: (ack: SubmitAck, sent: StudioSubmit) => void;
  /** "Skip for now": move on without submitting. Absent = no button. */
  onSkip?: () => void;
  /** Live council runs, as thin strips over the dock's row. */
  strip?: ReactNode;
  /** Shown beside Submit (still allowed), e.g. "Your agent already has a note on this one". */
  warn?: string;
}

export const NOTE_PLACEHOLDER = 'Optional: a hint, a next direction, your own answer…';

export function Dock({ gameId, exploration: ex, draft, onDraft, onSubmitted, onSkip, strip, warn }: DockProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const body = buildSubmit(ex, draft);
  const problem = draftProblem(ex, draft);
  const ready = !!body && !problem && !busy;

  const send = async () => {
    if (!body || problem || busy) return;
    setBusy(true);
    setError(null);
    const r = await postSubmit(gameId, body);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    onSubmitted(r.data, body);
  };
  // `send` is rebuilt every render; the key handler reads the newest one.
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; });

  // Enter submits when something is set (not while typing, in a dialog, or on a button that Enter already presses).
  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey || !isPlainKey(e) || isControl(e.target)) return;
      e.preventDefault();
      void sendRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ready]);

  return (
    <section className="dc-dock" aria-label="Your feedback on this decision">
      {strip && <div className="dc-dock-strip">{strip}</div>}
      <textarea className="dc-grow dc-dock-note focus-ring" rows={1} aria-label="Note for the next step (optional)" maxLength={2000}
        placeholder={NOTE_PLACEHOLDER} value={draft.note} onChange={(e) => onDraft({ ...draft, note: e.target.value })} />
      <div className="dc-send">
        {problem && <p className="dc-send-what" role="note" data-problem="true">{problem}</p>}
        {!problem && warn && body && <p className="dc-send-what" role="note" data-warn="true" data-testid="dc-send-warn" id="dc-send-warn">{warn}</p>}
        {onSkip && (
          <button type="button" className="dc-btn dc-btn-quiet focus-ring" data-action="skip" onClick={onSkip} title="Go to the next open decision without sending">
            Skip for now
          </button>
        )}
        <button type="button" className="dc-btn dc-btn-primary focus-ring" data-action="submit" disabled={!ready} onClick={() => void send()}
          aria-keyshortcuts="Enter" aria-describedby={!problem && warn && body ? 'dc-send-warn' : undefined}
          title={ready ? `Submit (Enter)${warn ? `. ${warn}` : ''}` : 'Pick an option, mark keep / drop, or write a note first'}>
          {busy ? 'Sending…' : 'Submit'}
        </button>
      </div>
      {error && <div className="dc-dock-error"><InlineErrorRetry message={error} onRetry={() => void send()} onDismiss={() => setError(null)} dense /></div>}
    </section>
  );
}
