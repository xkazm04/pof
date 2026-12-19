'use client';

/**
 * What the owner can settle in an open room, as two buttons at the right of the hall's breadcrumb (no line of tags
 * under it): "Review" when the room has drafts, and "Decisions" opening the third layer with the room's problems
 * (each opens its decision), the questions asked of the owner, and every decision of the room as chips.
 */
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { Keynote, MarkGlyph } from '../DecisionMark';
import { decisionClick, moverOf } from '../model';
import type { Room } from '../planModel';
import { FpModal } from '../production/FpModal';
import { DecisionChips } from './DecisionChips';

export function HallActions({ snap, room, onOpen, onReview }: {
  snap: StatusSnapshot; room: Room; onOpen: (dimension: string) => void; onReview: (area: string) => void;
}) {
  const [all, setAll] = useState(false);
  const { area } = room;
  const questions = area.decisions.filter((d) => d.state === 'open' || d.state === 'asked');
  const drafts = area.decisions.filter((d) => d.state === 'proposed').length;
  const pending = new Set(area.decisions.filter((d) => decisionClick(snap, d.id, d.label)?.state === 'pending').map((d) => d.id));
  if (!area.decisions.length && !area.problems.length) return null;
  const go = (id: string) => { setAll(false); onOpen(id); };
  const flags = [area.problems.length && `${area.problems.length} ${area.problems.length === 1 ? 'problem' : 'problems'}`,
    questions.length && `${questions.length} to answer`].filter(Boolean).join(', ');
  return (
    <span className="fp-hallacts" data-testid="fp-settle">
      {drafts > 0 && (
        <button type="button" className="fp-btn fp-btn-sm focus-ring" onClick={() => onReview(area.id)}>
          <MarkGlyph kind="proposed" size={15} />Review {drafts} {drafts === 1 ? 'draft' : 'drafts'}<ArrowRight size={14} aria-hidden />
        </button>
      )}
      <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" onClick={() => setAll(true)}
        aria-label={`All ${area.decisions.length} decisions of ${area.label}${flags ? `; ${flags}` : ''}`}>
        Decisions {area.decisions.length}
        {area.problems.length > 0 && <span className="fp-hallacts-flag" data-kind="problem">{area.problems.length}</span>}
        {questions.length > 0 && <span className="fp-hallacts-flag" data-kind="ask">{questions.length}</span>}
      </button>
      {all && (
        <FpModal open onClose={() => setAll(false)} title={`${area.label}: decisions`}>
          {(area.problems.length > 0 || questions.length > 0) && (
            <ul className="fp-settle-list">
              {area.problems.map((b) => (
                <li key={b.id}>
                  <button type="button" className="fp-settle-item focus-ring" onClick={() => go(b.dimension)}
                    aria-label={`Problem ${b.rank}: ${b.title}. ${moverOf(b).label}`}>
                    <Keynote n={b.rank} severity={b.severity} mover={moverOf(b)} /><span>{b.title}</span>
                  </button>
                </li>
              ))}
              {questions.map((d) => (
                <li key={d.id}>
                  <button type="button" className="fp-settle-item fp-settle-q focus-ring" onClick={() => go(d.id)} title={d.question}>
                    <MarkGlyph kind={d.mark} size={15} /><span>{d.label}: answer</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {area.decisions.length > 0 && <DecisionChips decisions={area.decisions} pending={pending} onOpen={go} title="Decisions" />}
        </FpModal>
      )}
    </span>
  );
}
