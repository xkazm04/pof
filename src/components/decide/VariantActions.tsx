'use client';

/**
 * A variant's compact action row: Pick (one per decision; pressing the picked one clears it), Keep / Drop as a small
 * segmented toggle, the note toggle and Focus. Every state is a word on the control as well as its look
 * (aria-pressed / aria-expanded). `compact` (the option cards) keeps Note and Focus as icons, their words for screen
 * readers and on hover; `shortcut` shows the number key that picks this option.
 */
import { Check, Maximize2, PenLine } from 'lucide-react';
import type { VariantVerdict } from '@/lib/decision-studio/types';

export interface VariantActionsProps {
  label: string;
  picked: boolean;
  pickLocked: boolean;
  verdict: VariantVerdict;
  hasNote: boolean;
  noteOpen?: boolean;
  /** Icon-only Note and Focus (their words stay for screen readers and on hover). */
  compact?: boolean;
  /** The number key that picks this option ("1" for A). */
  shortcut?: string;
  onPick: () => void;
  onVerdict: (v: 'keep' | 'drop') => void;
  onNoteToggle?: () => void;
  onFocus?: () => void;
}

export function VariantActions(p: VariantActionsProps) {
  const pickTitle = p.pickLocked ? 'Picking is closed on this decision' : p.picked ? 'Clear the pick' : `Pick ${p.label} as the answer${p.shortcut ? ` (key ${p.shortcut})` : ''}`;
  return (
    <div className="dc-actions" role="group" aria-label={`Your verdict on ${p.label}`} data-compact={p.compact || undefined}>
      <button
        type="button"
        className="dc-btn dc-pick focus-ring"
        data-action="pick"
        aria-pressed={p.picked}
        aria-keyshortcuts={p.shortcut}
        disabled={p.pickLocked}
        title={pickTitle}
        onClick={p.onPick}
      >
        {p.picked ? <Check size={15} strokeWidth={3} aria-hidden /> : <span className="dc-pick-dot" aria-hidden="true" />}
        {p.picked ? 'Picked' : 'Pick'}
        {p.shortcut && !p.pickLocked && !p.picked && <kbd className="dc-kbd" aria-hidden="true">{p.shortcut}</kbd>}
      </button>
      <span className="dc-seg" role="group" aria-label={`Keep or drop ${p.label} for the next round`}>
        <button type="button" className="dc-btn dc-btn-quiet focus-ring" data-action="keep" aria-pressed={p.verdict === 'keep'} onClick={() => p.onVerdict('keep')}
          title={`Keep ${p.label}: the next round builds on it`}>
          Keep
        </button>
        <button type="button" className="dc-btn dc-btn-quiet focus-ring" data-action="drop" aria-pressed={p.verdict === 'drop'} onClick={() => p.onVerdict('drop')}
          title={`Drop ${p.label}: the next round leaves it out`}>
          Drop
        </button>
      </span>
      {p.onNoteToggle && (
        <button type="button" className="dc-btn dc-btn-quiet dc-btn-icon focus-ring" data-action="note" aria-expanded={!!p.noteOpen}
          data-filled={p.hasNote || undefined} onClick={p.onNoteToggle} title={p.hasNote ? `Your note on ${p.label}` : `A note on ${p.label}`}>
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
