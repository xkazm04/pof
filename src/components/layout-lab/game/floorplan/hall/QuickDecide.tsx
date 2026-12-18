'use client';

/**
 * The quick way to decide one decision from a list row, without opening it: a draft gets **Confirm** (the draft becomes
 * the owner's answer) and **Change** (type an answer); a decision with nothing drafted gets **Answer** and **Decide for
 * me**. Each posts the same body the decision sheet's controls post (`useActionRunner` → `act` → `/status/actions`,
 * the inbox), so a quick click and a click in the sheet are the same click. While the click waits for Claude Code the
 * row says so instead of offering the buttons again; a refusal shows inline with Retry.
 */
import { useState } from 'react';
import { Check, Pencil, Sparkles, X } from 'lucide-react';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { isSettled, type ClickNote, type PlanDecision } from '../model';
import { useActionRunner } from '../useActionRunner';
import type { GameStatus } from '../useGameStatus';

/**
 * `confirmText`: the visible word ("Confirm draft" where the row is about something else, a problem); `quiet`: outlined
 * buttons, for a list whose own subject is not the draft (Claude Code's lane).
 */
export function QuickDecide({ d, act, note, confirmText = 'Confirm', quiet = false }: {
  d: Pick<PlanDecision, 'id' | 'label' | 'state' | 'answer' | 'proposal'>; act: GameStatus['act']; note: ClickNote | null;
  confirmText?: string; quiet?: boolean;
}) {
  const runner = useActionRunner(act);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const draft = d.answer ?? d.proposal;
  const off = runner.busy !== null;
  const label = (key: string, idle: string) => (runner.busy === key ? 'Sending…' : idle);
  if (isSettled(d.state) || d.state === 'na') return null;
  if (note?.state === 'pending') {
    return <span className="fp-quick-wait" data-testid="fp-quick-wait">Waits for Claude Code</span>;
  }
  return (
    <div className="fp-quick" data-testid="fp-quick" data-editing={editing || undefined} data-tone={quiet ? 'quiet' : undefined}>
      {editing ? (
        <form className="fp-quick-own" onSubmit={(e) => {
          e.preventDefault();
          const v = text.trim();
          if (v) void runner.run('change', { kind: 'answer', dimension: d.id, value: v }).then((ok) => { if (ok) { setEditing(false); setText(''); } });
        }}>
          <label className="fp-sr" htmlFor={`fp-quick-${d.id}`}>Your answer to {d.label}</label>
          <input id={`fp-quick-${d.id}`} autoFocus value={text} onChange={(e) => setText(e.target.value)} className="focus-ring-inset"
            placeholder={draft ? 'Your own words' : 'Your answer'} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditing(false); } }} />
          <button type="submit" className="fp-btn fp-btn-sm fp-btn-primary focus-ring" disabled={off || !text.trim()}>{label('change', 'Save')}</button>
          <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" aria-label="Cancel" title="Cancel" disabled={off}
            onClick={() => { setEditing(false); setText(''); }}>
            <X size={14} aria-hidden />
          </button>
        </form>
      ) : (
        <span className="fp-quick-btns" role="group" aria-label={`Decide ${d.label}`}>
          {draft ? (
            <button type="button" className="fp-btn fp-btn-sm fp-btn-primary focus-ring" disabled={off} title={draft}
              aria-label={`Confirm ${d.label}`}
              onClick={() => { void runner.run('confirm', { kind: 'move', dimension: d.id, value: 'confirmed' }); }}>
              <Check size={14} aria-hidden />{label('confirm', confirmText)}
            </button>
          ) : (
            <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" disabled={off} aria-label={`Let Claude Code decide ${d.label}`}
              title="Claude Code drafts it on your next message"
              onClick={() => { void runner.run('decide', { kind: 'decide-for-me', dimension: d.id }); }}>
              <Sparkles size={14} aria-hidden />{label('decide', 'Decide for me')}
            </button>
          )}
          <button type="button" className="fp-btn fp-btn-sm focus-ring" disabled={off} aria-label={`${draft ? 'Change' : 'Answer'} ${d.label}`}
            onClick={() => setEditing(true)}>
            <Pencil size={13} aria-hidden />{draft ? 'Change' : 'Answer'}
          </button>
        </span>
      )}
      {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
    </div>
  );
}
