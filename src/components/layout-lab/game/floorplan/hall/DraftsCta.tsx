'use client';

/** "N drafts to review" (or "N drafts in this room") with the Review button that steps through them in the hall. */
import { ArrowRight } from 'lucide-react';
import { MarkGlyph } from '../DecisionMark';

export function DraftsCta({ n, where, onReview }: { n: number; where?: string; onReview: () => void }) {
  if (n === 0) return <p className="fp-drafts" data-testid="fp-drafts"><MarkGlyph kind="confirmed" size={18} />No drafts waiting{where ? ` ${where}` : ''}</p>;
  return (
    <div className="fp-drafts" data-testid="fp-drafts">
      <MarkGlyph kind="proposed" size={18} />
      <b>{n} {n === 1 ? 'draft' : 'drafts'} {where ?? 'to review'}</b>
      <button type="button" className="fp-btn focus-ring" onClick={onReview}>Review<ArrowRight size={15} aria-hidden /></button>
    </div>
  );
}
