'use client';

/** One round: its direction, who made it, a blind badge until the pick, and its variants side by side. */
import type { Exploration, Round } from '@/lib/decision-studio/types';
import { noteOf, toggleVerdict, togglePick, verdictOf, type Draft } from './draft';
import { VariantCard } from './VariantCard';

const BY: Record<Round['by'], string> = { agent: 'my agent', council: 'the council', owner: 'you' };

interface RoundViewProps {
  gameId: string;
  exploration: Exploration;
  round: Round;
  draft: Draft;
  onDraft: (d: Draft) => void;
}

export function RoundView({ gameId, exploration: ex, round, draft, onDraft }: RoundViewProps) {
  const blind = round.blind && ex.state !== 'picked';
  const by = BY[round.by];
  return (
    <section className="dc-round" aria-labelledby={`dc-round-${round.id}`} data-round={round.id}>
      <header className="dc-round-head">
        <h3 id={`dc-round-${round.id}`}>Round {round.n}</h3>
        <span className="dc-muted">by {by}</span>
        {blind && <span className="dc-mark" data-tone="accent" data-testid="blind-badge"><span aria-hidden>◌</span> blind until pick</span>}
      </header>
      <p className="dc-direction">{round.direction}</p>
      <div className="dc-variants" data-count={Math.min(round.variants.length, 4)}>
        {round.variants.map((v) => (
          <VariantCard
            key={v.id}
            gameId={gameId}
            explorationId={ex.id}
            roundId={round.id}
            variant={blind ? { ...v, source: undefined } : v}
            verdict={verdictOf(draft, v)}
            note={noteOf(draft, v)}
            picked={draft.pick === v.id}
            chosen={ex.pickedVariantId === v.id}
            pickLocked={ex.state !== 'exploring'}
            onPick={() => onDraft(togglePick(draft, v.id))}
            onVerdict={(k) => onDraft(toggleVerdict(draft, v, k))}
            onNote={(note) => onDraft({ ...draft, notes: { ...draft.notes, [v.id]: note } })}
          />
        ))}
      </div>
    </section>
  );
}
