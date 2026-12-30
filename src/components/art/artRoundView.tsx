'use client';

/** One old art round: the pictures with what was recorded under each, and a large view (`ui/Modal`) on click. */
import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import type { ArtRound } from '@/lib/games/art/artTypes';
import { NotSent, RecordedAnswer } from './artAnswer';
import { ArtImageCard } from './artImageCard';
import { useOldDraft } from './oldDraft';

const quietLine = { margin: 0, fontSize: 14, color: 'var(--ink-3)' } as const;

export function ArtRoundView({ gameId, round }: { gameId: string; round: ArtRound }) {
  const [large, setLarge] = useState<string | null>(null);
  const { kept, dismiss } = useOldDraft(gameId, round.round);
  const open = round.images.find((im) => im.id === large);
  const none = round.images.length > 0 && round.images.every((im) => !im.verdict && !im.comment);
  const gone = round.unmatched ?? 0;
  const loose = Object.keys(kept).filter((id) => !round.images.some((im) => im.id === id));
  // With an unreadable record nothing is known, so no picture is said to have no answer.
  const unread = round.unmatched === undefined;

  return (
    <div data-testid="art-round" style={{ display: 'grid', gap: 9, minWidth: 0 }}>
      <header style={{ display: 'grid', gap: 4 }}>
        <h2 style={{ margin: 0, fontSize: 20, color: 'var(--ink)', overflowWrap: 'anywhere' }}>{round.title ?? round.round}</h2>
        {none && gone === 0 && !unread && <p data-testid="art-none" style={quietLine}>No answers were recorded for this round.</p>}
        {gone > 0 && (
          <p data-testid="art-unmatched" style={quietLine}>
            {gone === 1 ? '1 recorded answer is about a picture' : `${gone} recorded answers are about pictures`} no longer in this folder.
          </p>
        )}
        {round.problems.length > 0 && <span data-testid="art-problems" style={{ fontSize: 14, color: 'var(--partial-ink)' }}>Not read: {round.problems.join(' · ')}</span>}
      </header>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(200px, 100%), 1fr))', gap: 9 }}>
        {round.images.map((im) => (
          <ArtImageCard key={im.id} image={im} onOpen={() => setLarge(im.id)}>
            <RecordedAnswer image={im} quiet={none || unread} />
            {kept[im.id] && <NotSent name={im.image} answer={kept[im.id]} onDismiss={() => dismiss(im.id)} />}
          </ArtImageCard>
        ))}
      </div>
      {loose.map((id) => <NotSent key={id} name={id} answer={kept[id]} onDismiss={() => dismiss(id)} />)}
      <Modal open={!!open} onClose={() => setLarge(null)} title={open?.image ?? ''} className="max-w-5xl">
        {open && (
          <div style={{ display: 'grid', gap: 9, justifyItems: 'center' }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a served local file, size unknown */}
            <img src={open.url} alt={open.image} style={{ maxWidth: '100%', maxHeight: '72vh', objectFit: 'contain', display: 'block' }} />
            <RecordedAnswer image={open} quiet={unread} />
          </div>
        )}
      </Modal>
    </div>
  );
}
