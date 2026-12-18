'use client';

/**
 * The owner's options on one decision (L2), in two rows: the decision itself (confirm: the drafted or current answer
 * becomes yours; change: type an answer; decide for me), each with the short line that says what pressing it does;
 * then the quieter housekeeping (lock / unlock, not needed, reopen), whose line is their hover text and described-by.
 * With `hotkeys` (Review), Enter confirms when focus is not on a control or a field. Every one is ONE `POST .../status/actions`; nothing on screen moves until the snapshot
 * does. Not needed and reopen clear what is there, so they ask first (`ConfirmDialog`, which keeps a refusal open
 * with its reason); the rest show a refusal inline (`InlineErrorRetry`) and keep the control as it was.
 */
import { useId, useState, type ReactNode } from 'react';
import { Check, Lock, LockOpen, Pencil, RotateCcw, Sparkles, X } from 'lucide-react';
import type { DecisionView } from '@pof-std/contracts';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { useSuspendableEffect } from '@/hooks/useSuspend';
import { isSettled } from './model';
import { useActionRunner } from './useActionRunner';
import type { GameStatus, OwnerActionBody } from './useGameStatus';

type Dialog = { title: string; description: string; confirm: string; body: OwnerActionBody } | null;

function Option({ then, children }: { then: string; children: ReactNode }) {
  return <div className="fp-choice">{children}<span className="fp-then">{then}</span></div>;
}

/** A housekeeping control: its line is its hover text and its described-by, not a paragraph under it. */
function Minor({ then, children }: { then: string; children: (describedBy: string) => ReactNode }) {
  const id = useId();
  return <span className="fp-minor" title={then}>{children(id)}<span id={id} className="fp-sr">{then}</span></span>;
}

const typing = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, button, a, [contenteditable="true"], [role="dialog"]');

/** `onConfirmed` runs after a confirm the server took (Review uses it to step to the next draft). */
export function DecisionControls({ dimension, d, act, onConfirmed, hotkeys = false }: {
  dimension: string; d: DecisionView; act: GameStatus['act']; onConfirmed?: () => void; hotkeys?: boolean;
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
  const canConfirm = !!draft && !isSettled(d.state);
  const confirm = () => { void send('confirm', { kind: 'move', dimension, value: 'confirmed' }).then((ok) => { if (ok) onConfirmed?.(); }); };
  useSuspendableEffect(() => {
    if (!hotkeys || !canConfirm || editing || dialog || off) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || typing(e.target)) return;
      e.preventDefault();
      confirm();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [hotkeys, canConfirm, editing, dialog, off, dimension, onConfirmed, runner.run]);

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
        <>
          <div className="fp-options">
            {canConfirm && (
              <Option then={d.answer ? 'it becomes settled' : 'Claude Code’s draft becomes your answer'}>
                <button type="button" className="fp-btn fp-btn-primary focus-ring" disabled={off} onClick={confirm}
                  aria-keyshortcuts={hotkeys ? 'Enter' : undefined}>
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
          </div>
          <div className="fp-options-minor">
            {locked ? (
              <Minor then="agents may change it again">{(id) => (
                <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" disabled={off} aria-describedby={id}
                  onClick={() => { void send('unlock', { kind: 'move', dimension, value: 'confirmed' }); }}>
                  <LockOpen size={14} aria-hidden />{label('unlock', 'Unlock')}
                </button>)}
              </Minor>
            ) : draft && (
              <Minor then="then agents cannot change it">{(id) => (
                <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" disabled={off} aria-describedby={id}
                  onClick={() => { void send('lock', { kind: 'move', dimension, value: 'locked' }); }}>
                  <Lock size={14} aria-hidden />{label('lock', 'Lock')}
                </button>)}
              </Minor>
            )}
            {d.state !== 'na' && (
              <Minor then="leaves readiness, with your reason">{(id) => (
                <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" disabled={off} aria-describedby={id}
                  onClick={() => setDialog({ title: `Mark ${d.label} not needed?`, confirm: 'Mark not needed',
                    description: 'The answer and any draft are cleared and the decision leaves the readiness count. You can reopen it later.',
                    body: { kind: 'move', dimension, value: 'na' } })}>
                  <X size={14} aria-hidden />Not needed
                </button>)}
              </Minor>
            )}
            {d.state !== 'open' && (
              <Minor then="clears the answer; it is asked again">{(id) => (
                <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" disabled={off} aria-describedby={id}
                  onClick={() => setDialog({ title: `Reopen ${d.label}?`, confirm: 'Reopen',
                    description: 'The answer and any draft are cleared and the decision goes back to open.',
                    body: { kind: 'move', dimension, value: 'open' } })}>
                  <RotateCcw size={14} aria-hidden />Reopen
                </button>)}
              </Minor>
            )}
          </div>
        </>
      )}
      {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
      <ConfirmDialog open={dialog !== null} onClose={() => setDialog(null)} title={dialog?.title ?? ''}
        description={dialog?.description ?? ''} confirmLabel={dialog?.confirm ?? 'Confirm'} busyLabel="Sending…"
        onConfirm={() => (dialog ? act(dialog.body) : undefined)} />
    </div>
  );
}
