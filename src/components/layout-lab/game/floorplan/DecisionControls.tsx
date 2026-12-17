'use client';

/**
 * The owner's options on one decision (L2), each with the line that says what pressing it does:
 * confirm (the drafted or current answer becomes yours), change (type an answer), decide for me, lock / unlock,
 * mark not needed, reopen. Every one is ONE `POST .../status/actions`; nothing on screen moves until the snapshot
 * does. Not needed and reopen clear what is there, so they ask first (`ConfirmDialog`, which keeps a refusal open
 * with its reason); the rest show a refusal inline (`InlineErrorRetry`) and keep the control as it was.
 */
import { useState, type ReactNode } from 'react';
import { Check, Lock, LockOpen, Pencil, RotateCcw, Sparkles, X } from 'lucide-react';
import type { DecisionView } from '@pof-std/contracts';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { isSettled } from './model';
import { useActionRunner } from './useActionRunner';
import type { GameStatus, OwnerActionBody } from './useGameStatus';

type Dialog = { title: string; description: string; confirm: string; body: OwnerActionBody } | null;

function Option({ then, children }: { then: string; children: ReactNode }) {
  return <div className="fp-choice">{children}<span className="fp-then">{then}</span></div>;
}

/** `onConfirmed` runs after a confirm the server took (Review uses it to step to the next draft). */
export function DecisionControls({ dimension, d, act, onConfirmed }: {
  dimension: string; d: DecisionView; act: GameStatus['act']; onConfirmed?: () => void;
}) {
  const runner = useActionRunner(act);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [dialog, setDialog] = useState<Dialog>(null);
  const locked = d.state === 'locked';
  const draft = d.answer ?? d.proposal;
  const off = runner.busy !== null;
  const send = (key: string, body: OwnerActionBody) => runner.run(key, body);
  const label = (key: string, idle: string) => (runner.busy === key ? 'Sending…' : idle);

  return (
    <div className="fp-controls" role="group" aria-label={`Your options on ${d.label}`} data-testid="fp-controls">
      {editing ? (
        <form className="fp-own" onSubmit={(e) => {
          e.preventDefault();
          const v = text.trim();
          if (v) void send('change', { kind: 'answer', dimension, value: v }).then((ok) => { if (ok) { setEditing(false); setText(''); } });
        }}>
          <label className="fp-sr" htmlFor={`fp-answer-${dimension}`}>Your answer to {d.label}</label>
          <input id={`fp-answer-${dimension}`} value={text} onChange={(e) => setText(e.target.value)} className="focus-ring-inset"
            placeholder={draft ?? 'Your own words'} />
          <button type="submit" className="fp-btn fp-btn-primary focus-ring" disabled={off || !text.trim()}>{label('change', 'Save answer')}</button>
          <button type="button" className="fp-btn focus-ring" onClick={() => { setEditing(false); setText(''); }} disabled={off}>
            <X size={15} aria-hidden />Cancel
          </button>
        </form>
      ) : (
        <div className="fp-options">
          {draft && !isSettled(d.state) && (
            <Option then={d.answer ? 'it becomes settled' : 'Claude Code’s draft becomes your answer'}>
              <button type="button" className="fp-btn fp-btn-primary focus-ring" disabled={off}
                onClick={() => { void send('confirm', { kind: 'move', dimension, value: 'confirmed' }).then((ok) => { if (ok) onConfirmed?.(); }); }}>
                <Check size={15} aria-hidden />{label('confirm', 'Confirm')}
              </button>
            </Option>
          )}
          <Option then={locked ? 'stays locked with your new words' : 'your words become the answer'}>
            <button type="button" className="fp-btn focus-ring" disabled={off} onClick={() => setEditing(true)}>
              <Pencil size={15} aria-hidden />{d.answer ? 'Change' : 'Answer'}
            </button>
          </Option>
          {!locked && (
            <Option then={d.proposal ? 'Claude Code’s draft is confirmed for you' : 'Claude Code drafts it on your next message'}>
              <button type="button" className="fp-btn focus-ring" disabled={off}
                onClick={() => { void send('decide', { kind: 'decide-for-me', dimension }); }}>
                <Sparkles size={15} aria-hidden />{label('decide', 'Decide for me')}
              </button>
            </Option>
          )}
          {locked ? (
            <Option then="agents may change it again">
              <button type="button" className="fp-btn focus-ring" disabled={off}
                onClick={() => { void send('unlock', { kind: 'move', dimension, value: 'confirmed' }); }}>
                <LockOpen size={15} aria-hidden />{label('unlock', 'Unlock')}
              </button>
            </Option>
          ) : draft && (
            <Option then="then agents cannot change it">
              <button type="button" className="fp-btn focus-ring" disabled={off}
                onClick={() => { void send('lock', { kind: 'move', dimension, value: 'locked' }); }}>
                <Lock size={15} aria-hidden />{label('lock', 'Lock')}
              </button>
            </Option>
          )}
          {d.state !== 'na' && (
            <Option then="leaves readiness, with your reason">
              <button type="button" className="fp-btn fp-btn-quiet focus-ring" disabled={off}
                onClick={() => setDialog({ title: `Mark ${d.label} not needed?`, confirm: 'Mark not needed',
                  description: 'The answer and any draft are cleared and the decision leaves the readiness count. You can reopen it later.',
                  body: { kind: 'move', dimension, value: 'na' } })}>
                <X size={15} aria-hidden />Not needed
              </button>
            </Option>
          )}
          {d.state !== 'open' && (
            <Option then="clears the answer; it is asked again">
              <button type="button" className="fp-btn fp-btn-quiet focus-ring" disabled={off}
                onClick={() => setDialog({ title: `Reopen ${d.label}?`, confirm: 'Reopen',
                  description: 'The answer and any draft are cleared and the decision goes back to open.',
                  body: { kind: 'move', dimension, value: 'open' } })}>
                <RotateCcw size={15} aria-hidden />Reopen
              </button>
            </Option>
          )}
        </div>
      )}
      {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
      <ConfirmDialog open={dialog !== null} onClose={() => setDialog(null)} title={dialog?.title ?? ''}
        description={dialog?.description ?? ''} confirmLabel={dialog?.confirm ?? 'Confirm'} busyLabel="Sending…"
        onConfirm={() => (dialog ? act(dialog.body) : undefined)} />
    </div>
  );
}
