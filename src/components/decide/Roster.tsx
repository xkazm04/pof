'use client';

/**
 * The roster: decisions grouped by area ("x of y answered" per area), one button per decision, with an "exploring
 * only" filter.
 */
import { useState } from 'react';
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Exploration } from '@/lib/decision-studio/types';
import { answerCount, buildRoster, rowState, type SeenMap } from './rosterModel';
import { StateMark } from './StateMark';

interface RosterProps {
  snap: StatusSnapshot | null;
  explorations: Exploration[];
  seen: SeenMap;
  selected?: string;
  onSelect: (dimension: string) => void;
}

export function Roster({ snap, explorations, seen, selected, onSelect }: RosterProps) {
  const [exploringOnly, setExploringOnly] = useState(false);
  const groups = buildRoster(snap, explorations, seen, exploringOnly);
  return (
    <nav className="dc-roster" aria-label="Decisions">
      <label className="dc-filter">
        <input type="checkbox" checked={exploringOnly} onChange={(e) => setExploringOnly(e.target.checked)} />
        Exploring only
      </label>
      {groups.length === 0 && (
        <p className="dc-muted">{exploringOnly ? 'No decision is being explored yet.' : 'This game has no decisions yet.'}</p>
      )}
      {groups.map((gr) => {
        const c = answerCount(gr.rows);
        return (
          <section key={gr.id} className="dc-area" data-area={gr.id} aria-labelledby={`dc-area-${gr.id}`}>
            <h2 id={`dc-area-${gr.id}`} className="dc-area-title">
              {gr.label}
              {c.total > 0 && <span className="dc-area-count" data-testid="dc-area-count">{c.answered} of {c.total} answered</span>}
            </h2>
            <ul>
              {gr.rows.map((r) => {
                const s = rowState(r);
                return (
                  <li key={r.dimension}>
                    <button
                      type="button"
                      className="dc-row focus-ring"
                      data-dimension={r.dimension}
                      data-exploring={r.exploration ? 'true' : 'false'}
                      aria-current={selected === r.dimension ? 'true' : undefined}
                      onClick={() => onSelect(r.dimension)}
                    >
                      <span className="dc-row-label">{r.label}</span>
                      <StateMark state={s.key} word={s.word} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </nav>
  );
}
