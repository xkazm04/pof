'use client';

/**
 * The composer for a new thought, in the third layer (`FpModal`): the kind as a radio group of chips (`THOUGHT_KINDS`,
 * character first), what Claude Code should work on, and Send (off while empty or in flight). A refusal stays in the
 * dialog with the server's reason and Retry; on success the dialog closes and the caller shows "Sending…" until the
 * snapshot carries the thought.
 */
import { useId, useState } from 'react';
import { Send } from 'lucide-react';
import { THOUGHT_KINDS, THOUGHT_KIND_LABEL, type ThoughtKind } from '@pof-std/contracts';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { FpModal } from '../production/FpModal';
import type { ThoughtAck, ThoughtMoves } from './useThoughtMoves';

export const COMPOSER_LABEL = 'What should Claude Code work on?';

export function ThoughtComposer({ moves, onClose, onSent }: {
  moves: ThoughtMoves; onClose: () => void; onSent: (text: string, ack: ThoughtAck) => void;
}) {
  const [kind, setKind] = useState<ThoughtKind>('character');
  const [text, setText] = useState('');
  const id = useId();
  const busy = moves.busy === 'create';
  const send = async () => {
    const body = { kind, text: text.trim() };
    if (!body.text || busy) return;
    const r = await moves.create(body);
    if (r.ok) onSent(body.text, r.data);
  };
  return (
    <FpModal open onClose={onClose} title="A new thought">
      <form className="fp-tc" data-testid="fp-thought-composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <fieldset className="fp-tc-kinds">
          <legend className="fp-tc-label">Kind</legend>
          <div role="radiogroup" aria-label="Kind of thought" className="fp-tc-chips">
            {THOUGHT_KINDS.map((k) => (
              <label key={k} className="fp-tc-chip" data-on={k === kind || undefined}>
                <input type="radio" name={`${id}-kind`} value={k} checked={k === kind} onChange={() => setKind(k)} className="focus-ring" />
                {THOUGHT_KIND_LABEL[k]}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="fp-tc-label" htmlFor={`${id}-text`}>{COMPOSER_LABEL}</label>
        <textarea id={`${id}-text`} className="fp-tc-text focus-ring-inset" rows={6} maxLength={4000} value={text}
          onChange={(e) => setText(e.target.value)} placeholder="A knight who switches sides in Act 2, with his own sword and a voice" />
        {moves.error && <InlineErrorRetry message={moves.error} onRetry={() => { void send(); }} onDismiss={moves.dismiss} />}
        <div className="fp-tc-actions">
          <button type="button" className="fp-btn fp-btn-quiet focus-ring" onClick={onClose}>Cancel</button>
          <button type="submit" className="fp-btn fp-btn-primary focus-ring" disabled={!text.trim() || busy}>
            <Send size={15} aria-hidden />{busy ? 'Sending…' : 'Send'}
          </button>
        </div>
      </form>
    </FpModal>
  );
}
