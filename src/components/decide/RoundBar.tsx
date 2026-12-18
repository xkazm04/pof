'use client';

/**
 * The round switcher over the gallery: one compact tab per round, newest first ("Round 2 · council · 4"), then the
 * shown round's direction on one line (full text on hover) and the blind mark while the round is blind.
 */
import type { Round } from '@/lib/decision-studio/types';

const BY: Record<Round['by'], string> = { agent: 'my agent', council: 'council', owner: 'you' };

interface RoundBarProps {
  rounds: Round[];
  shown: Round;
  blind: boolean;
  onShow: (roundId: string) => void;
}

export function RoundBar({ rounds, shown, blind, onShow }: RoundBarProps) {
  return (
    <div className="dc-roundbar">
      <div className="dc-rounds" role="tablist" aria-label="Rounds">
        {rounds.map((r) => (
          <button
            key={r.id}
            type="button"
            role="tab"
            className="dc-round-tab focus-ring"
            aria-selected={r.id === shown.id}
            data-round-tab={r.n}
            onClick={() => onShow(r.id)}
          >
            <b>Round {r.n}</b> <span>{BY[r.by]} · {r.variants.length} variant{r.variants.length === 1 ? '' : 's'}</span>
          </button>
        ))}
      </div>
      <p className="dc-round-dir" title={shown.direction}>{shown.direction}</p>
      {blind && (
        <span className="dc-tag" data-tone="ink" data-testid="blind-badge" title="Who made each variant shows after you pick">
          <span aria-hidden>◌</span> blind until you pick
        </span>
      )}
    </div>
  );
}
