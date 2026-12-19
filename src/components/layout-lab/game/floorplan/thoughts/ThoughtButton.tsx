'use client';

/**
 * "Thought" in the hall header: opens the composer. After a send it says "Sending…" with the first words until the
 * snapshot carries the new thought (the status stream re-reads after the create's `status.changed`), so the owner
 * sees the thought at once without the page guessing its state.
 */
import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { clipWords } from '../hall/clip';
import { ThoughtComposer } from './ThoughtComposer';
import { useThoughtMoves } from './useThoughtMoves';

export function ThoughtButton({ snap }: { snap: StatusSnapshot }) {
  const moves = useThoughtMoves(snap.gameId);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<{ id?: string; text: string } | null>(null);
  const arrived = pending && (snap.thoughts ?? []).some((t) => (pending.id ? t.id === pending.id : t.text === pending.text));
  const sending = pending && !arrived ? pending : null;
  return (
    <span className="fp-thought-btn-wrap">
      {sending && (
        <span className="fp-thought-sending" role="status" data-testid="fp-thought-sending" title={sending.text}>
          Sending… {clipWords(sending.text, 40).text}
        </span>
      )}
      <button type="button" className="fp-btn fp-btn-sm fp-thought-btn focus-ring" data-testid="fp-thought-btn"
        onClick={() => { moves.dismiss(); setOpen(true); }}>
        <Plus size={14} aria-hidden />Thought
      </button>
      {open && (
        <ThoughtComposer moves={moves} onClose={() => setOpen(false)}
          onSent={(text, ack) => { setPending({ id: ack.thought?.id, text }); setOpen(false); }} />
      )}
    </span>
  );
}
