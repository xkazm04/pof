'use client';

/**
 * A question the thread asked (`pof_studio_ask`): the ask lives on the game's decisions board (lane `studio-<slug>`),
 * so this card IS the Decisions room's own card for it — options with trade-offs, the default marked, and the answer
 * saved through the same gated POST (`/api/games/<id>/decisions`). A saved answer starts the thread's next turn
 * server-side; nothing here starts a turn itself.
 */
import { LoadingRow } from '@/components/ui/LoadingRow';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { DecisionCard } from '@/components/layout-lab/game/decisions/decisionCard';
import { useDecisionsBoard } from '@/components/layout-lab/game/decisions/decisionsData';
import type { CardProps } from './cardTypes';

export function AskCard({ t, gameId, params, gate }: CardProps<'ask'>) {
  const { read, reread } = useDecisionsBoard(gameId);
  if (read.kind === 'loading') return <LoadingRow variant="inline" label="Reading the question…" />;
  if (read.kind === 'error') return <InlineErrorRetry message={`the decisions board is unavailable (${read.message})`} onRetry={reread} />;
  const d = [...read.data.open, ...read.data.answered].find((x) => x.id === params.askId);
  if (!d) {
    return (
      <p data-testid="studio-ask-missing" style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: t.muted }}>
        The question {params.askId} is not on the decisions board{read.data.configured ? '' : ` (${read.data.reason ?? 'not configured'})`}.
      </p>
    );
  }
  return <DecisionCard t={t} gameId={gameId} d={d} gate={gate} onSaved={reread} />;
}
