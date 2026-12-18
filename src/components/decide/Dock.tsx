'use client';

/**
 * The feedback dock, one slim row under the gallery: what the next round should try and who makes it, or my own
 * answer, then a note on the decision that goes with any submit, then ONE Submit with what it will send in words
 * ("Pick B · keep A · 1 note"), and "Skip for now". Verdicts, notes and the pick / own answer / next round go out
 * together as one gated `StudioSubmit`. The fields are one line until focused. Enter submits when something is set.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import type { CouncilPreset, OutputKind } from '@/lib/council/types';
import type { Exploration, StudioSubmit } from '@/lib/decision-studio/types';
import { decideUrls, postSubmit, type SubmitAck } from './api';
import { buildSubmit, draftProblem, draftSummary, type Draft } from './draft';
import { isControl, isPlainKey } from './keys';

const KINDS: OutputKind[] = ['text', 'image', 'spike'];

interface DockProps {
  gameId: string;
  exploration: Exploration;
  draft: Draft;
  presets: CouncilPreset[];
  onDraft: (d: Draft) => void;
  /** Called with the server's answer and what was sent; the parent clears the draft, re-reads and moves on. */
  onSubmitted: (ack: SubmitAck, sent: StudioSubmit) => void;
  /** "Skip for now": move on without submitting. Absent = no button. */
  onSkip?: () => void;
  /** Live council runs, as thin strips over the dock's row. */
  strip?: ReactNode;
}

export function Dock({ gameId, exploration: ex, draft, presets, onDraft, onSubmitted, onSkip, strip }: DockProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<SubmitAck | null>(null);
  const locked = ex.state !== 'exploring';
  const body = buildSubmit(ex, draft);
  const problem = draftProblem(ex, draft);
  const summary = draftSummary(ex, draft, (id) => presets.find((p) => p.id === id)?.label);
  const ready = !!body && !problem && !busy;

  const send = async () => {
    if (!body || problem || busy) return;
    setBusy(true);
    setError(null);
    const r = await postSubmit(gameId, body);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setDone(r.data);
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
      <fieldset className="dc-dock-row" disabled={locked}>
        <textarea className="dc-grow dc-grow-wide focus-ring" rows={1} aria-label="What should the next round try" maxLength={4000}
          placeholder={locked ? `This decision is ${ex.state}` : 'Next round: what should it try?'} value={draft.direction}
          onChange={(e) => onDraft({ ...draft, direction: e.target.value })} />
        <select className="dc-select focus-ring" aria-label="Who makes the next round" value={draft.preset}
          onChange={(e) => onDraft({ ...draft, preset: e.target.value })}>
          <option value="">My agent</option>
          {presets.map((p) => <option key={p.id} value={p.id}>Council: {p.label}</option>)}
        </select>
        <select className="dc-select dc-select-kind focus-ring" aria-label="What kind of variants" value={draft.kind} disabled={!draft.preset}
          title={draft.preset ? undefined : 'My agent chooses the kind'} onChange={(e) => onDraft({ ...draft, kind: e.target.value as OutputKind })}>
          {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <span className="dc-dock-or" aria-hidden="true">or</span>
        <textarea className="dc-grow focus-ring" rows={1} aria-label="My own answer" maxLength={4000} placeholder="My own answer"
          value={draft.override} onChange={(e) => onDraft({ ...draft, override: e.target.value })} />
      </fieldset>
      <textarea className="dc-grow dc-dock-note focus-ring" rows={1} aria-label="A note on this decision (goes with any submit)" maxLength={2000}
        placeholder={ex.ownerNote ? `Note (last: ${ex.ownerNote})` : 'Note: goes with any submit ("B, but darker")'}
        value={draft.note} onChange={(e) => onDraft({ ...draft, note: e.target.value })} />
      <div className="dc-send">
        <p className="dc-send-what" role="note" data-problem={problem ? 'true' : undefined}>
          {problem ?? summary ?? (done ? <Done ack={done} gameId={gameId} /> : 'Nothing to send yet.')}
        </p>
        {onSkip && (
          <button type="button" className="dc-btn dc-btn-quiet focus-ring" data-action="skip" onClick={onSkip} title="Go to the next open decision without sending">
            Skip for now
          </button>
        )}
        <button type="button" className="dc-btn dc-btn-primary focus-ring" disabled={!ready} onClick={() => void send()}
          aria-keyshortcuts="Enter" title={ready ? 'Submit (Enter)' : undefined}>
          {busy ? 'Sending…' : 'Submit'}
        </button>
      </div>
      {error && <div className="dc-dock-error"><InlineErrorRetry message={error} onRetry={() => void send()} onDismiss={() => setError(null)} dense /></div>}
    </section>
  );
}

function Done({ ack, gameId }: { ack: SubmitAck; gameId: string }) {
  return (
    <span className="dc-done" role="status">
      <span aria-hidden>✓</span> Sent.{' '}
      {ack.inboxId && <>Answer written; <Link className="dc-link" href={decideUrls.floorPlan(gameId)}>Floor Plan updated</Link>. </>}
      {ack.councilRunId && <>The council is working on the next round. </>}
      {ack.requestId && <>My agent makes the next round from chat. </>}
    </span>
  );
}
