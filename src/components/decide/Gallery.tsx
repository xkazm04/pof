'use client';

/**
 * One round's variants as the page's gallery: large tiles filling the space (spikes side by side up to four, text and
 * images two to a row from four up), and Focus to open one full size. A blind round hides who made each variant until
 * the decision is picked (the API already omits `source`; the page drops it too, so a stale read cannot leak it).
 */
import { useState } from 'react';
import type { Exploration, Round } from '@/lib/decision-studio/types';
import { decideUrls } from './api';
import { noteOf, toggleVerdict, togglePick, verdictOf, type Draft } from './draft';
import { FocusModal } from './FocusModal';
import { VariantTile } from './VariantTile';

interface GalleryProps {
  gameId: string;
  exploration: Exploration;
  round: Round;
  draft: Draft;
  onDraft: (d: Draft) => void;
}

export function Gallery({ gameId, exploration: ex, round, draft, onDraft }: GalleryProps) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const blind = round.blind && ex.state !== 'picked';
  const variants = round.variants.map((v) => (blind ? { ...v, source: undefined } : v));
  const url = (f: string) => decideUrls.file(gameId, ex.id, round.id, f);
  const pickLocked = ex.state !== 'exploring';
  const kind = variants.every((v) => v.kind === 'spike') ? 'spike' : variants.every((v) => v.kind === 'image') ? 'image' : 'text';
  const focus = variants.find((v) => v.id === focusId) ?? null;
  const handlers = (id: string) => {
    const v = variants.find((x) => x.id === id);
    if (!v) throw new Error(`variant ${id} is not in round ${round.id}`);
    return {
      onPick: () => onDraft(togglePick(draft, v.id)),
      onVerdict: (k: 'keep' | 'drop') => onDraft(toggleVerdict(draft, v, k)),
      onNote: (note: string) => onDraft({ ...draft, notes: { ...draft.notes, [v.id]: note } }),
    };
  };

  if (!variants.length) return <p className="dc-empty">Round {round.n} has no variants yet.</p>;
  return (
    <div className="dc-gallery" data-round={round.id}>
      <div className="dc-tiles" data-count={Math.min(variants.length, 6)} data-kind={kind}>
        {variants.map((v) => (
          <VariantTile
            key={v.id}
            variant={v}
            url={url}
            verdict={verdictOf(draft, v)}
            note={noteOf(draft, v)}
            picked={draft.pick === v.id}
            chosen={ex.pickedVariantId === v.id}
            pickLocked={pickLocked}
            onFocus={() => setFocusId(v.id)}
            {...handlers(v.id)}
          />
        ))}
      </div>
      <FocusModal
        variant={focus}
        url={url}
        verdict={focus ? verdictOf(draft, focus) : 'none'}
        note={focus ? noteOf(draft, focus) : ''}
        picked={!!focus && draft.pick === focus.id}
        pickLocked={pickLocked}
        onClose={() => setFocusId(null)}
        {...(focus ? handlers(focus.id) : { onPick: () => {}, onVerdict: () => {}, onNote: () => {} })}
      />
    </div>
  );
}
