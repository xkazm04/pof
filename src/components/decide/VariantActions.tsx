'use client';

/**
 * A variant's compact action row: Pick (one per decision; pressing the picked one clears it), Keep / Drop toggles,
 * the note toggle and Focus. Every state is a word on the control as well as its look (aria-pressed / aria-expanded).
 */
import { Maximize2, PenLine } from 'lucide-react';
import type { VariantVerdict } from '@/lib/decision-studio/types';

export interface VariantActionsProps {
  label: string;
  picked: boolean;
  pickLocked: boolean;
  verdict: VariantVerdict;
  hasNote: boolean;
  noteOpen?: boolean;
  onPick: () => void;
  onVerdict: (v: 'keep' | 'drop') => void;
  onNoteToggle?: () => void;
  onFocus?: () => void;
}

export function VariantActions(p: VariantActionsProps) {
  return (
    <div className="dc-actions" role="group" aria-label={`Your verdict on ${p.label}`}>
      <button
        type="button"
        className="dc-btn dc-pick focus-ring"
        data-action="pick"
        aria-pressed={p.picked}
        disabled={p.pickLocked}
        title={p.pickLocked ? 'Picking is closed on this decision' : p.picked ? 'Clear the pick' : `Pick ${p.label} as the answer`}
        onClick={p.onPick}
      >
        <span className="dc-pick-dot" aria-hidden="true" />{p.picked ? 'Picked' : 'Pick'}
      </button>
      <span className="dc-seg">
        <button type="button" className="dc-btn dc-btn-quiet focus-ring" data-action="keep" aria-pressed={p.verdict === 'keep'} onClick={() => p.onVerdict('keep')}>
          Keep
        </button>
        <button type="button" className="dc-btn dc-btn-quiet focus-ring" data-action="drop" aria-pressed={p.verdict === 'drop'} onClick={() => p.onVerdict('drop')}>
          Drop
        </button>
      </span>
      {p.onNoteToggle && (
        <button type="button" className="dc-btn dc-btn-quiet dc-btn-icon focus-ring" data-action="note" aria-expanded={!!p.noteOpen}
          data-filled={p.hasNote || undefined} onClick={p.onNoteToggle} title={`A note on ${p.label}`}>
          <PenLine size={14} aria-hidden /><span className="dc-btn-text">{p.hasNote ? 'Note ✓' : 'Note'}</span>
        </button>
      )}
      {p.onFocus && (
        <button type="button" className="dc-btn dc-btn-quiet dc-btn-icon dc-focus-btn focus-ring" data-action="focus" onClick={p.onFocus}
          aria-label={`Focus ${p.label}: open it full size`} title="Open full size">
          <Maximize2 size={14} aria-hidden /><span className="dc-btn-text">Focus</span>
        </button>
      )}
    </div>
  );
}
