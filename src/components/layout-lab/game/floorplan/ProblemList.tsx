'use client';

/**
 * The ranked problems (the tested band under the plan): the count is the number of lines, the ranking rule is
 * printed beside it, and every problem is one line in rank order: keynote, severity, title, the mover chip, and the
 * way into its decision. The problems the spotlight already sets out keep their line, lighter. `ProblemsView` is the
 * filtered sheet ("Show only problems"): every problem as a full panel, with its cause, mover and choices.
 */
import { ArrowLeft, ArrowRight, Filter, ListOrdered } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { Keynote, MarkGlyph } from './DecisionMark';
import { MoverChip, ProblemPanel } from './ProblemPanel';
import { moverOf, spotlightOf } from './model';
import type { GameStatus } from './useGameStatus';

const heading = (snap: StatusSnapshot) => `${snap.meta.launchAt ? 'Before launch' : 'Open problems'}: ${snap.blockers.length}`;

export function RankingRule({ rule }: { rule: string }) {
  return (
    <p className="fp-ranking" data-testid="fp-ranking">
      <ListOrdered size={16} aria-hidden /><b className="fp-caps">Ranked</b> {rule.replace(/^./, (c) => c.toLowerCase())}
    </p>
  );
}

export function ProblemList({ snap, onOpen, onOnlyProblems }: {
  snap: StatusSnapshot; onOpen: (dimension: string) => void; onOnlyProblems: () => void;
}) {
  const n = snap.blockers.length;
  if (n === 0) {
    return (
      <section className="fp-band fp-band-calm" aria-label="Open problems" data-testid="fp-problems">
        <MarkGlyph kind="evidenced" size={28} />Nothing is in the way.
      </section>
    );
  }
  const spot = spotlightOf(snap);
  const echo = new Set([spot?.card.id, spot?.rankOne?.id].filter(Boolean));
  return (
    <section className="fp-band" aria-labelledby="fp-problems-h" data-testid="fp-problems">
      <div className="fp-band-head">
        <h3 id="fp-problems-h">{heading(snap)}</h3>
        <RankingRule rule={snap.ranking} />
        <button type="button" className="fp-btn focus-ring fp-push" onClick={onOnlyProblems}>
          <Filter size={15} aria-hidden />Show only problems ({n})
        </button>
      </div>
      <ol className="fp-rows">
        {snap.blockers.map((b) => {
          const d = snap.dimensions[b.dimension];
          return (
            <li key={b.id} data-echo={echo.has(b.id) || undefined}>
              <button type="button" className="fp-row focus-ring" onClick={() => onOpen(b.dimension)}
                aria-label={`Problem ${b.rank}: ${b.title}. ${moverOf(b).label}. Open ${d?.label ?? b.dimension}`}>
                <Keynote n={b.rank} severity={b.severity} mover={moverOf(b)} />
                <MarkGlyph kind={b.severity === 'blocked' ? 'blocked' : 'attention'} size={18} />
                <span className="fp-row-title">{b.title}</span>
                <span className="fp-leader" aria-hidden="true" />
                <MoverChip b={b} />
                <ArrowRight size={16} aria-hidden />
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function ProblemsView({ snap, act, onOpen, onBack }: {
  snap: StatusSnapshot; act: GameStatus['act']; onOpen: (dimension: string) => void; onBack: () => void;
}) {
  return (
    <section className="fp-sheet-page" aria-labelledby="fp-problems-only" data-testid="fp-problems-view">
      <div className="fp-nav">
        <button type="button" className="fp-btn focus-ring" onClick={onBack}><ArrowLeft size={16} aria-hidden />Show the whole plan again</button>
      </div>
      <div className="fp-band-head">
        <h3 id="fp-problems-only">{heading(snap)}</h3>
      </div>
      <RankingRule rule={snap.ranking} />
      {snap.blockers.length === 0 && <p className="fp-band-calm"><MarkGlyph kind="evidenced" size={28} />Nothing is in the way.</p>}
      {snap.blockers.map((b) => <ProblemPanel key={b.id} b={b} snap={snap} act={act} onOpenDecision={onOpen} />)}
    </section>
  );
}
