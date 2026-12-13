'use client';

/**
 * One call for the owner: the question, the lane's recommendation, three toggle chips (`NIGHT_CHOICES`) and an
 * optional note. A recorded answer is named beside the chips, and a draft that differs from it says "changed"
 * so nothing unsaved reads as saved.
 */
import { useId, useState } from 'react';
import { NIGHT_CHOICES, NIGHT_CHOICE_LABEL, NIGHT_NOTE_MAX, type NightCall, type NightChoice, type NightVerdict } from '@/lib/games/nights/nightTypes';
import { Button } from '@/components/layout-lab/ui/Button';
import { MicroLabel } from '@/components/ui/MicroLabel';
import type { NightAnswer } from './nightDraft';

export function NightCallCard({ call, answer, recorded, onChoose, onNote }: {
  call: NightCall; answer: NightAnswer | undefined; recorded: NightVerdict | undefined;
  onChoose: (c: NightChoice) => void; onNote: (note: string) => void;
}) {
  const noteId = useId();
  const note = answer?.note ?? '';
  const [noteOpen, setNoteOpen] = useState(note !== '');
  const changed = !!recorded && (recorded.choice !== answer?.choice || (recorded.note ?? '').trim() !== note.trim());
  return (
    <article data-testid="night-call" data-key={call.key}
      style={{ display: 'grid', gap: 'var(--lab-s2)', padding: 'var(--lab-s3) 0', borderTop: '1px solid var(--lab-line)' }}>
      <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-ink-deep)' }}>{call.question}</p>
      {call.recommendation && (
        <p style={{ margin: 0, fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)' }}>Recommended: {call.recommendation}</p>
      )}
      <div role="group" aria-label={`Answer: ${call.question}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lab-s2)' }}>
        {NIGHT_CHOICES.map((c) => (
          <Button key={c} active={answer?.choice === c} onClick={() => onChoose(c)} data-testid={`night-choice-${c}`}>
            {NIGHT_CHOICE_LABEL[c]}
          </Button>
        ))}
        {!noteOpen && (
          <button type="button" className="focus-ring" onClick={() => setNoteOpen(true)}
            style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)', textDecoration: 'underline' }}>
            Add a note
          </button>
        )}
        {recorded && (
          <span data-testid="night-call-recorded" style={{ fontSize: 'var(--lab-fs-xs)', color: changed ? 'var(--lab-warn)' : 'var(--lab-muted)' }}>
            {changed ? `changed — recorded: ${NIGHT_CHOICE_LABEL[recorded.choice]}` : 'recorded'}
          </span>
        )}
      </div>
      {noteOpen && (
        <div style={{ display: 'grid', gap: 'var(--lab-s1)' }}>
          <label htmlFor={noteId}><MicroLabel tone="muted">Note (optional)</MicroLabel></label>
          <textarea id={noteId} className="focus-ring-inset" value={note} maxLength={NIGHT_NOTE_MAX} rows={2}
            onChange={(e) => onNote(e.target.value)}
            style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: 'var(--lab-s2)', fontSize: 'var(--lab-fs-sm)', fontFamily: 'var(--lab-font-body)', color: 'var(--lab-ink-deep)', background: 'var(--lab-panel)', border: '1px solid var(--lab-line)', borderRadius: 'var(--lab-r-sm)' }} />
        </div>
      )}
    </article>
  );
}
