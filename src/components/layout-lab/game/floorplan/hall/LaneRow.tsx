'use client';

/**
 * One problem in a lane: keynote and title (its room and decision are its hover text and part of its name). An owner row carries its move as buttons (one per choice, posting
 * answer + choice exactly as a problem panel does; "Open" when the move has no choices); an agent row is one button
 * that opens the decision the problem sits on.
 */
import { ArrowRight } from 'lucide-react';
import type { Blocker, StatusSnapshot } from '@pof-std/contracts';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { Keynote } from '../DecisionMark';
import { isAgentChoice, moverOf, problemClick } from '../model';
import { areaLabel } from '../planModel';
import { useActionRunner } from '../useActionRunner';
import type { GameStatus } from '../useGameStatus';

export function LaneRow({ b, snap, act, onOpen, top }: {
  b: Blocker; snap: StatusSnapshot; act: GameStatus['act']; onOpen: (dimension: string) => void; top: boolean;
}) {
  const runner = useActionRunner(act);
  const m = moverOf(b);
  const d = snap.dimensions[b.dimension];
  const where = `${areaLabel(snap, b.area)}${d ? ` · ${d.label}` : ''}`;
  const pending = problemClick(snap, b) !== null;
  if (!m.needsHuman) {
    return (
      <li className="fp-lane-row" data-mover="agent">
        <button type="button" className="fp-lane-hit focus-ring" onClick={() => onOpen(b.dimension)} title={where}
          aria-label={`Problem ${b.rank}: ${b.title}. ${m.label}. Open ${d?.label ?? b.dimension}`}>
          <Keynote n={b.rank} severity={b.severity} mover={m} />
          <span className="fp-lane-text"><b>{b.title}</b><span>{where}</span></span>
          <ArrowRight size={16} aria-hidden />
        </button>
      </li>
    );
  }
  const choices = b.action?.choices ?? [];
  const lead = Math.max(0, choices.findIndex(isAgentChoice));
  return (
    <li className="fp-lane-row" data-mover={m.kind} data-top={top || undefined}>
      <div className="fp-lane-line">
        <Keynote n={b.rank} severity={b.severity} mover={m} />
        <button type="button" className="fp-lane-text fp-lane-title focus-ring" onClick={() => onOpen(b.dimension)} title={where}
          aria-label={`Problem ${b.rank}: ${b.title}. ${m.label}. Open ${d?.label ?? b.dimension}`}>
          <b>{b.title}</b><span>{where}{m.kind === 'person' ? ` · ${m.label}` : ''}</span>
          {pending && <em className="fp-lane-pending">your click waits for Claude Code</em>}
        </button>
        <span className="fp-lane-actions" role="group" aria-label={`${m.label}: ${b.action?.what ?? b.title}`}>
          {choices.length === 0 ? (
            <button type="button" className="fp-btn fp-btn-sm fp-btn-primary focus-ring" onClick={() => onOpen(b.dimension)}>
              Open<ArrowRight size={14} aria-hidden />
            </button>
          ) : choices.slice(0, 2).map((c, i) => (
            <button key={c.label} type="button" className={`fp-btn fp-btn-sm focus-ring${i === (lead < 2 ? lead : 0) ? ' fp-btn-primary' : ''}`}
              disabled={runner.busy !== null} title={c.then}
              onClick={() => { void runner.run(`choice:${c.label}`, { kind: 'answer', problemId: b.id, choice: c.label }); }}>
              {runner.busy === `choice:${c.label}` ? 'Sending…' : c.label}
            </button>
          ))}
        </span>
      </div>
      {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
    </li>
  );
}
