'use client';

/**
 * The Art room — art-direction rounds judged in PoF (they used to be external HTML pages). The rounds on the
 * left (newest first, "judged/images"), the selected round's image grid on the right; one submit per round.
 */
import { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { cockpitUrls, isArtBoard, isArtRound, useApiRead } from '../cockpitData';
import { CockpitRoster } from '../cockpitRoster';
import { useDecisionsGate } from '../../decisions/decisionsData';
import { ArtRoundView } from './artRoundView';

export function ArtRoom({ gameId, onChanged, initialRound }: { gameId: string; onChanged?: () => void; initialRound?: string }) {
  const board = useApiRead(cockpitUrls.art(gameId), isArtBoard);
  // `initialRound` (a Studio card's binding) opens that round first; the owner can still pick another.
  const [picked, setPicked] = useState<string | null>(initialRound ?? null);
  const rounds = board.read.kind === 'ok' ? board.read.data.rounds : [];
  const round = picked ?? rounds[0]?.round ?? null;
  const detail = useApiRead(round ? cockpitUrls.artRound(gameId, round) : null, isArtRound);
  // The human gate (the Decisions room's page token) for the round's one submit.
  const gate = useDecisionsGate(gameId);

  if (board.read.kind === 'loading') return <LoadingRow variant="inline" label="Reading the art rounds…" />;
  if (board.read.kind === 'error') return <InlineErrorRetry message={`art rounds unavailable (${board.read.message})`} onRetry={board.reread} />;
  const b = board.read.data;
  if (!b.configured) return <EmptyState icon={ImageIcon} title="No art folder configured" description={b.reason ?? 'This game declares no art-direction root.'} />;
  if (rounds.length === 0) return <EmptyState icon={ImageIcon} title="No art rounds yet" description={b.reason ?? 'The art-direction folder holds no round folders.'} />;
  return (
    <div data-testid="art-room" style={{ display: 'grid', gap: 'var(--lab-s3)', minWidth: 0 }}>
      {b.problems.length > 0 && <span style={{ fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-warn)' }}>Not read: {b.problems.join(' · ')}</span>}
      <CockpitRoster label="Art rounds" testId="art-roster" selected={round} onSelect={setPicked}
        items={rounds.map((r) => ({ id: r.round, title: r.title ?? r.round, line: r.title ? r.round : undefined, meta: `${r.judged ?? '?'}/${r.images}` }))}>
        {detail.read.kind === 'loading' && <LoadingRow variant="inline" label={`Reading ${round}…`} />}
        {detail.read.kind === 'error' && <InlineErrorRetry message={`round ${round} unavailable (${detail.read.message})`} onRetry={detail.reread} />}
        {detail.read.kind === 'ok' && detail.read.stale && <InlineErrorRetry dense message={`This round may be out of date (${detail.read.stale})`} onRetry={detail.reread} />}
        {detail.read.kind === 'ok' && (
          <ArtRoundView key={`${detail.read.data.round}@${detail.read.data.readAt}`} gameId={gameId} round={detail.read.data} gate={gate}
            onSubmitted={() => { detail.reread(); board.reread(); onChanged?.(); }} />
        )}
      </CockpitRoster>
    </div>
  );
}
