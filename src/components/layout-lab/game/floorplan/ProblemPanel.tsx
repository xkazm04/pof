'use client';

/**
 * A problem and its move (the tested "problems and moves" screen): what is wrong, its CAUSE, the ONE statement of who
 * has the move (the mover chip: "Your move", "<name>’s move", "Claude Code’s move"), and, when the move is a person's,
 * one button per way of making it with its `then` line (what happens next) under it; the way the agent can take is the
 * filled one. A click posts `answer` + `choice`; a refusal stays on the panel (InlineErrorRetry) and nothing moves.
 */
import { Network, Sparkles, User } from 'lucide-react';
import type { Blocker, StatusSnapshot } from '@pof-std/contracts';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { Keynote, MarkGlyph, PencilGlyph } from './DecisionMark';
import { isAgentChoice, openFor, moverOf, problemClick, sevShort, sevWord, type ClickNote } from './model';
import { useActionRunner, type ActionRunner } from './useActionRunner';
import type { GameStatus } from './useGameStatus';

/** Who has the move, by form as well as words: filled for you, outlined for a person, pale with the pencil for the agent. */
export function MoverChip({ b, first = false }: { b: Blocker; first?: boolean }) {
  const m = moverOf(b);
  const label = m.kind === 'you' && first ? 'Your first move' : m.label;
  return (
    <span className="fp-mover" data-mover={m.kind} data-testid="fp-mover">
      {m.kind === 'you' ? <User size={14} strokeWidth={2.2} aria-hidden /> : m.kind === 'agent' ? <PencilGlyph size={14} />
        : <span className="fp-initial" aria-hidden="true">{m.who.charAt(0).toUpperCase()}</span>}
      <span className="fp-mover-label">{label}</span>
    </span>
  );
}

export function CauseLine({ b }: { b: Blocker }) {
  if (!b.cause) return null;
  return (
    <p className="fp-cause" data-testid="fp-cause">
      <Network size={15} strokeWidth={1.8} aria-hidden />
      <span><b className="fp-caps">Cause</b> {b.cause}</span>
    </p>
  );
}

/** Where the owner's last click stands: waiting for the agent, applied, refused, or expired. */
export function ClickNoteLine({ note }: { note: ClickNote | null }) {
  if (!note) return null;
  const text = note.state === 'pending' ? `${note.what}. Claude Code will apply it on your next message.`
    : note.state === 'applied' ? note.what : note.state === 'expired' ? note.what : `${note.what}.`;
  return <p className="fp-click" data-click={note.state} role="status" data-testid="fp-click-note">{text}</p>;
}

/** The ways of making a person's move, each with its `then` line. */
export function ChoiceButtons({ b, runner, compact = false }: { b: Blocker; runner: ActionRunner; compact?: boolean }) {
  const choices = b.action?.choices ?? [];
  if (!moverOf(b).needsHuman || choices.length === 0) return null;
  const leadIdx = Math.max(0, choices.findIndex(isAgentChoice));
  const order = compact ? [choices[leadIdx], ...choices.filter((_, i) => i !== leadIdx)] : choices;
  return (
    <div className="fp-choices" data-compact={compact || undefined} role="group" aria-label={`${moverOf(b).label}: ${b.action?.what ?? b.title}`}>
      {order.map((c) => {
        const lead = c === choices[leadIdx];
        const key = `choice:${c.label}`;
        return (
          <div key={c.label} className="fp-choice">
            <button type="button" className={`fp-btn focus-ring${lead ? ' fp-btn-primary' : ''}`} disabled={runner.busy !== null}
              aria-describedby={`fp-then-${b.id}-${choices.indexOf(c)}`}
              title={c.then}
              onClick={() => { void runner.run(key, { kind: 'answer', problemId: b.id, choice: c.label }); }}>
              {isAgentChoice(c) && <Sparkles size={15} aria-hidden />}
              {runner.busy === key ? 'Sending…' : c.label}
            </button>
            <span id={`fp-then-${b.id}-${choices.indexOf(c)}`} className="fp-then">{c.then}</span>
          </div>
        );
      })}
    </div>
  );
}

/** The move row: the mover chip, then the choices (a person's move) or what the agent is doing. */
export function MoveRow({ b, runner, first = false, compact = false }: { b: Blocker; runner: ActionRunner; first?: boolean; compact?: boolean }) {
  const m = moverOf(b);
  const hasChoices = m.needsHuman && (b.action?.choices.length ?? 0) > 0;
  return (
    <div className="fp-move" data-compact={compact || undefined}>
      <MoverChip b={b} first={first} />
      {hasChoices ? <ChoiceButtons b={b} runner={runner} compact={compact} />
        : m.what ? <span className="fp-doing">{m.what}</span> : null}
    </div>
  );
}

export function ProblemPanel({ b, snap, act, onOpenDecision }: {
  b: Blocker; snap: StatusSnapshot; act: GameStatus['act']; onOpenDecision?: (dimension: string) => void;
}) {
  const runner = useActionRunner(act);
  const m = moverOf(b);
  const decision = snap.dimensions[b.dimension];
  return (
    <article className="fp-problem" data-severity={b.severity} data-testid={`fp-problem-${b.id}`} aria-labelledby={`fp-p-${b.id}`}>
      <span className="fp-problem-mark"><MarkGlyph kind={b.severity === 'blocked' ? 'blocked' : 'attention'} size={34} /></span>
      <div className="fp-problem-body">
        <div className="fp-problem-head">
          <Keynote n={b.rank} severity={b.severity} mover={m} />
          <span className="fp-caps">{sevWord(b.severity)} · Problem {b.rank} of {snap.blockers.length}</span>
          <span className="fp-age">{openFor(b.openedAt, snap.asOf)}</span>
        </div>
        <h4 id={`fp-p-${b.id}`} className="fp-problem-title">{b.title}</h4>
        {b.detail && <p className="fp-detail">{b.detail}</p>}
        <CauseLine b={b} />
        {onOpenDecision && decision && (
          <button type="button" className="fp-link focus-ring" onClick={() => onOpenDecision(b.dimension)}
            aria-label={`Open ${decision.label} (${sevShort(b.severity)} on this decision)`}>
            On the decision: {decision.label}
          </button>
        )}
        <MoveRow b={b} runner={runner} />
        {m.needsHuman && (
          <button type="button" className="fp-btn fp-btn-quiet focus-ring" disabled={runner.busy !== null}
            onClick={() => { void runner.run('decide', { kind: 'decide-for-me', problemId: b.id }); }}>
            {runner.busy === 'decide' ? 'Sending…' : 'Let Claude Code decide'}
          </button>
        )}
        <ClickNoteLine note={problemClick(snap, b)} />
        {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
      </div>
    </article>
  );
}
