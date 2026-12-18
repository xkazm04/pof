'use client';

/**
 * A decision's compact strip, over its own hall view (a cast sheet for Characters): its state, where the answer came
 * from, the answer or Claude Code's draft, and Confirm (primary) + Change. Posts like the decision sheet's controls.
 */
import { useState } from 'react';
import { clipWords } from './clip';
import { Check, Pencil, X } from 'lucide-react';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { MarkGlyph } from '../DecisionMark';
import { ClickNoteLine } from '../ProblemPanel';
import { MARK_LABEL, isSettled, isYou, type ClickNote, type PlanDecision } from '../model';
import { useActionRunner } from '../useActionRunner';
import type { GameStatus } from '../useGameStatus';

export function DecisionStrip({ d, act, note }: { d: PlanDecision; act: GameStatus['act']; note: ClickNote | null }) {
  const runner = useActionRunner(act);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const p = d.provenance;
  const who = p?.decidedBy ? (isYou(p.decidedBy) ? 'you' : p.decidedBy) : null;
  const from = [who && `${d.state === 'proposed' ? 'Drafted' : 'Decided'} by ${who}`, p?.source && `from ${p.source}`].filter(Boolean).join(' ');
  const draft = d.answer ?? d.proposal;
  const c = clipWords(draft ?? '', 240);
  const off = runner.busy !== null;
  return (
    <section className="fp-dstrip" data-testid="fp-decision-strip" data-state={d.state} aria-labelledby="fp-dstrip-h">
      <div className="fp-dstrip-main">
        <p className="fp-dstrip-head">
          <MarkGlyph kind={d.mark} size={16} /><b id="fp-dstrip-h">{d.label}</b><span>· {MARK_LABEL[d.state]}</span>
        </p>
        <p className="fp-dstrip-text" data-testid="fp-answer">
          {draft ? (all ? draft : c.text) : <span className="fp-muted">Nothing decided yet. {d.question}</span>}
          {c.cut && <button type="button" className="fp-qrow-more focus-ring" aria-expanded={all} onClick={() => setAll((a) => !a)}>{all ? 'Less' : 'Show all'}</button>}
        </p>
        {from && <p className="fp-dstrip-from">{from}</p>}
      </div>
      {editing ? (
        <form className="fp-own" onSubmit={(e) => {
          e.preventDefault();
          const v = text.trim();
          if (v) void runner.run('change', { kind: 'answer', dimension: d.id, value: v }).then((ok) => { if (ok) { setEditing(false); setText(''); } });
        }}>
          <label className="fp-sr" htmlFor={`fp-strip-${d.id}`}>Your answer to {d.label}</label>
          <input id={`fp-strip-${d.id}`} value={text} onChange={(e) => setText(e.target.value)} className="focus-ring-inset" placeholder={draft ?? 'Your own words'} />
          <button type="submit" className="fp-btn fp-btn-primary focus-ring" disabled={off || !text.trim()}>{runner.busy === 'change' ? 'Sending…' : 'Save answer'}</button>
          <button type="button" className="fp-btn focus-ring" onClick={() => setEditing(false)} disabled={off}><X size={15} aria-hidden />Cancel</button>
        </form>
      ) : (
        <div className="fp-dstrip-actions">
          {draft && !isSettled(d.state) && (
            <button type="button" className="fp-btn fp-btn-primary focus-ring" disabled={off}
              onClick={() => { void runner.run('confirm', { kind: 'move', dimension: d.id, value: 'confirmed' }); }}>
              <Check size={16} aria-hidden />{runner.busy === 'confirm' ? 'Sending…' : 'Confirm'}
            </button>
          )}
          <button type="button" className="fp-btn focus-ring" disabled={off} onClick={() => setEditing(true)}>
            <Pencil size={15} aria-hidden />{draft ? 'Change' : 'Answer'}
          </button>
        </div>
      )}
      <ClickNoteLine note={note} />
      {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
    </section>
  );
}
