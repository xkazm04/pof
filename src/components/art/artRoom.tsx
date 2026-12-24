'use client';

/** The old art rounds: the list on the left (dated ones first), the picked round's pictures on the right. Look only. */
import { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { useApiRead } from '@/components/workroom/apiRead';
import { Roster } from '@/components/workroom/Roster';
import { artUrls, isArtBoard, isArtRound } from './artData';
import { ArtRoundView } from './artRoundView';

export function ArtRoom({ gameId }: { gameId: string }) {
  const board = useApiRead(artUrls.board(gameId), isArtBoard);
  const [picked, setPicked] = useState<string | null>(null);
  const rounds = board.read.kind === 'ok' ? board.read.data.rounds : [];
  const round = picked ?? rounds[0]?.round ?? null;
  const detail = useApiRead(round ? artUrls.round(gameId, round) : null, isArtRound);

  if (board.read.kind === 'loading') return <LoadingRow variant="inline" label="Reading the art rounds…" />;
  if (board.read.kind === 'error') return <InlineErrorRetry message={`art rounds unavailable (${board.read.message})`} onRetry={board.reread} />;
  const b = board.read.data;
  if (!b.configured) return <EmptyState icon={ImageIcon} title="No art folder configured" description={b.reason ?? 'This game declares no art-direction root.'} />;
  if (rounds.length === 0) return <EmptyState icon={ImageIcon} title="No art rounds yet" description={b.reason ?? 'The art-direction folder holds no round folders.'} />;
  return (
    <div data-testid="art-room" style={{ display: 'grid', gap: 9, minWidth: 0 }}>
      {b.problems.length > 0 && <span style={{ fontSize: 14, color: 'var(--partial-ink)', overflowWrap: 'anywhere' }}>Not read: {b.problems.join(' · ')}</span>}
      <Roster label="Art rounds" testId="art-roster" selected={round} onSelect={setPicked}
        items={rounds.map((r) => ({
          id: r.round, title: r.title ?? r.round,
          line: [r.title ? r.round : '', r.date ?? ''].filter(Boolean).join(' · ') || undefined,
          meta: r.images === 1 ? '1 picture' : `${r.images} pictures`,
        }))}>
        {detail.read.kind === 'loading' && <LoadingRow variant="inline" label={`Reading ${round}…`} />}
        {detail.read.kind === 'error' && <InlineErrorRetry message={`round ${round} unavailable (${detail.read.message})`} onRetry={detail.reread} />}
        {detail.read.kind === 'ok' && <ArtRoundView key={detail.read.data.round} gameId={gameId} round={detail.read.data} />}
      </Roster>
    </div>
  );
}
