'use client';

/**
 * The roster: decisions grouped by area ("x of y answered" per area), one button per decision, with an "exploring
 * only" filter. With `statuses` (`decisionStatus.ts`), each explored row says who it waits on (glyph + word: waiting
 * on you, new round, with your agent, generating, answered, decide later) and a summary line counts each status.
 */
import { useState } from 'react';
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Exploration } from '@/lib/decision-studio/types';
import { STATUS_MARK, STATUS_ORDER, type DecisionStatus } from './decisionStatus';
import { answerCount, buildRoster, rowState, type SeenMap } from './rosterModel';
import { StateMark } from './StateMark';
import { StatusMark } from './StatusMark';

interface RosterProps {
  snap: StatusSnapshot | null;
  explorations: Exploration[];
  seen: SeenMap;
  selected?: string;
  onSelect: (dimension: string) => void;
  /** Each explored decision's status, by dimension. */
  statuses?: Record<string, DecisionStatus>;
}

function StatusSummary({ statuses }: { statuses: Record<string, DecisionStatus> }) {
  const counts = new Map<string, number>();
  for (const s of Object.values(statuses)) counts.set(s.kind, (counts.get(s.kind) ?? 0) + 1);
  const parts = STATUS_ORDER.filter((k) => counts.get(k));
  if (!parts.length) return null;
  return (
    <ul className="dc-status-sum" data-testid="dc-status-summary" aria-label="Explored decisions by status">
      {parts.map((k) => (
        <li key={k} data-status={k}><StatusMark kind={k} word={`${counts.get(k)} ${STATUS_MARK[k].word}`} /></li>
      ))}
    </ul>
  );
}

export function Roster({ snap, explorations, seen, selected, onSelect, statuses }: RosterProps) {
  const [exploringOnly, setExploringOnly] = useState(false);
  const groups = buildRoster(snap, explorations, seen, exploringOnly);
  return (
    <nav className="dc-roster" aria-label="Decisions">
      {statuses && <StatusSummary statuses={statuses} />}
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
                const st = statuses?.[r.dimension];
                const s = rowState(r);
                return (
                  <li key={r.dimension}>
                    <button
                      type="button"
                      className="dc-row focus-ring"
                      data-dimension={r.dimension}
                      data-exploring={r.exploration ? 'true' : 'false'}
                      data-status={st?.kind}
                      aria-current={selected === r.dimension ? 'true' : undefined}
                      onClick={() => onSelect(r.dimension)}
                    >
                      <span className="dc-row-label">{r.label}</span>
                      {st ? <StatusMark kind={st.kind} /> : <StateMark state={s.key} word={s.word} />}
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
