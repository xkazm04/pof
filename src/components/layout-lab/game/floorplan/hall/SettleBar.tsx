'use client';

/**
 * What the owner can settle in an open room, in one line across the top of its hall: the problems on it (each opens
 * its decision), the questions asked of them, the drafts with Review, and "All decisions" (every decision of the room
 * as chips, in the third layer). Replaces the side column that took a third of every hall.
 */
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { Keynote, MarkGlyph } from '../DecisionMark';
import { decisionClick, moverOf } from '../model';
import type { Room } from '../planModel';
import { FpModal } from '../production/FpModal';
import { DecisionChips } from './DecisionChips';

export function SettleBar({ snap, room, onOpen, onReview, decisionsButton = true }: {
  snap: StatusSnapshot; room: Room; onOpen: (dimension: string) => void; onReview: (area: string) => void; decisionsButton?: boolean;
}) {
  const [all, setAll] = useState(false);
  const { area } = room;
  const questions = area.decisions.filter((d) => d.state === 'open' || d.state === 'asked');
  const drafts = area.decisions.filter((d) => d.state === 'proposed').length;
  const pending = new Set(area.decisions.filter((d) => decisionClick(snap, d.id, d.label)?.state === 'pending').map((d) => d.id));
  if (!area.decisions.length && !area.problems.length) return null;
  return (
    <div className="fp-settle" data-testid="fp-settle">
      {area.problems.map((b) => (
        <button key={b.id} type="button" className="fp-settle-item focus-ring" onClick={() => onOpen(b.dimension)} title={b.title}
          aria-label={`Problem ${b.rank}: ${b.title}. ${moverOf(b).label}`}>
          <Keynote n={b.rank} severity={b.severity} mover={moverOf(b)} /><span>{b.title}</span>
        </button>
      ))}
      {questions.map((d) => (
        <button key={d.id} type="button" className="fp-settle-item fp-settle-q focus-ring" onClick={() => onOpen(d.id)} title={d.question}>
          <MarkGlyph kind={d.mark} size={15} /><span>{d.label}: answer</span>
        </button>
      ))}
      <span className="fp-settle-right">
        {drafts > 0 && (
          <button type="button" className="fp-btn fp-btn-sm focus-ring" onClick={() => onReview(area.id)}>
            <MarkGlyph kind="proposed" size={15} />{drafts} {drafts === 1 ? 'draft' : 'drafts'} · Review<ArrowRight size={14} aria-hidden />
          </button>
        )}
        {decisionsButton && area.decisions.length > 0 && (
          <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" onClick={() => setAll(true)}>All decisions ({area.decisions.length})</button>
        )}
      </span>
      {all && (
        <FpModal open onClose={() => setAll(false)} title={`${area.label}: all decisions`}>
          <DecisionChips decisions={area.decisions} pending={pending} onOpen={(id) => { setAll(false); onOpen(id); }} title="Decisions" />
        </FpModal>
      )}
    </div>
  );
}
