'use client';

/**
 * The hall's headline when nothing is selected: the top move as one big line with its action buttons. The first
 * problem only a person can move (its choices post as on every problem panel); else rank 1 (what Claude Code is doing);
 * else the decision asked now (accept Claude Code's pick, decide for me, or open it).
 */
import { ArrowRight } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { Keynote, MarkGlyph } from '../DecisionMark';
import { ChoiceButtons, ClickNoteLine } from '../ProblemPanel';
import { decisionClick, moverOf, problemClick } from '../model';
import { areaLabel, topMoveOf } from '../planModel';
import { useActionRunner } from '../useActionRunner';
import type { GameStatus } from '../useGameStatus';

export function TopMove({ snap, act, onOpen }: { snap: StatusSnapshot; act: GameStatus['act']; onOpen: (dimension: string) => void }) {
  const runner = useActionRunner(act);
  const top = topMoveOf(snap);
  if (!top) {
    return <p className="fp-top-calm" data-testid="fp-top-move"><MarkGlyph kind="evidenced" size={32} />Nothing waits on you. Nothing is in the way.</p>;
  }
  const off = runner.busy !== null;
  const dim = top.kind === 'problem' ? top.b.dimension : top.q.dimension;
  const d = snap.dimensions[dim];
  const area = areaLabel(snap, d?.area ?? dim.split('.')[0]);
  const open = (
    <button type="button" className="fp-btn focus-ring" onClick={() => onOpen(dim)}>Open {d?.label ?? dim}<ArrowRight size={15} aria-hidden /></button>
  );
  if (top.kind === 'question') {
    const q = top.q;
    return (
      <section className="fp-top" data-testid="fp-top-move" aria-labelledby="fp-top-h">
        <p className="fp-kicker"><MarkGlyph kind="asked" size={16} />What needs you <span>· a question for you · {area}</span></p>
        <h3 id="fp-top-h" className="fp-headline">{q.title}</h3>
        {q.proposal && <p className="fp-top-text"><b>Claude Code’s pick:</b> {q.proposal}{q.reason ? ` (${q.reason})` : ''}</p>}
        <div className="fp-top-actions">
          {q.proposal && (
            <button type="button" className="fp-btn fp-btn-primary focus-ring" disabled={off}
              onClick={() => { void runner.run('accept', { kind: 'answer', dimension: q.dimension, value: q.proposal }); }}>
              {runner.busy === 'accept' ? 'Sending…' : 'Accept Claude Code’s pick'}
            </button>
          )}
          <button type="button" className="fp-btn focus-ring" disabled={off}
            onClick={() => { void runner.run('decide', { kind: 'decide-for-me', dimension: q.dimension }); }}>
            {runner.busy === 'decide' ? 'Sending…' : 'Decide for me'}
          </button>
          {open}
        </div>
        <ClickNoteLine note={d ? decisionClick(snap, q.dimension, d.label) : null} />
        {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
      </section>
    );
  }
  const b = top.b;
  const m = moverOf(b);
  const hasChoices = m.needsHuman && (b.action?.choices.length ?? 0) > 0;
  return (
    <section className="fp-top" data-testid="fp-top-move" data-mover={m.kind} aria-labelledby="fp-top-h">
      <p className="fp-kicker">
        <Keynote n={b.rank} severity={b.severity} mover={m} />What needs you
        <span>· {m.needsHuman ? (m.kind === 'you' ? 'your top move' : m.label) : `rank 1 · ${m.label}`} · {area}</span>
      </p>
      <h3 id="fp-top-h" className="fp-headline">{b.title}</h3>
      <div className="fp-top-row">
        <div className="fp-top-actions">
          {hasChoices ? <ChoiceButtons b={b} runner={runner} /> : open}
          {m.needsHuman && (
            <button type="button" className="fp-btn fp-btn-quiet focus-ring" disabled={off}
              onClick={() => { void runner.run('decide', { kind: 'decide-for-me', problemId: b.id }); }}>
              {runner.busy === 'decide' ? 'Sending…' : 'Let Claude Code decide'}
            </button>
          )}
        </div>
        {(() => {
          const text = [m.what !== b.title ? m.what : '', b.detail ?? b.cause ?? ''].filter(Boolean).join('. ');
          return text ? <p className="fp-top-text">{text}</p> : null;
        })()}
      </div>
      <ClickNoteLine note={problemClick(snap, b)} />
      {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
    </section>
  );
}
