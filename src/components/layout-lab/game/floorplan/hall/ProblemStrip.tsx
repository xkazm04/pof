'use client';

/** The open problems of the open room, as a short list: keynote, title, and whose move; each opens its decision. */
import type { Blocker } from '@pof-std/contracts';
import { Keynote } from '../DecisionMark';
import { moverOf } from '../model';

export function ProblemStrip({ problems, onOpen }: { problems: Blocker[]; onOpen: (dimension: string) => void }) {
  if (problems.length === 0) return null;
  const mine = problems.filter((b) => moverOf(b).needsHuman).length;
  return (
    <section className="fp-pstrip" aria-labelledby="fp-pstrip-h" data-testid="fp-room-problems">
      <div className="fp-pstrip-head">
        <h4 id="fp-pstrip-h" className="fp-side-h">{problems.length} {problems.length === 1 ? 'problem' : 'problems'} here</h4>
        <span className="fp-side-aside">{mine ? `${mine} yours, ${problems.length - mine} Claude Code’s` : 'all Claude Code’s'}</span>
      </div>
      <ul>
        {problems.map((b) => (
          <li key={b.id}>
            <button type="button" className="fp-pstrip-item focus-ring" onClick={() => onOpen(b.dimension)}
              aria-label={`Problem ${b.rank}: ${b.title}. ${moverOf(b).label}`}>
              <Keynote n={b.rank} severity={b.severity} mover={moverOf(b)} />
              <span><b>{b.title}</b><span>{moverOf(b).label}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
