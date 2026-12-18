'use client';

/**
 * The round switcher over the gallery: one compact tab per round, newest first ("Round 2 · council · 4"), then the
 * shown round's direction as a quiet subtitle (full text on hover), the blind mark while the round is blind, and a
 * small key to the bullet markers when the shown round's options use them.
 */
import type { Round } from '@/lib/decision-studio/types';
import { markerTones } from './optionLines';

const BY: Record<Round['by'], string> = { agent: 'my agent', council: 'council', owner: 'you' };
const TONE_WORD = { pro: 'In its favour', con: 'Cost or risk' } as const;

interface RoundBarProps {
  rounds: Round[];
  shown: Round;
  blind: boolean;
  onShow: (roundId: string) => void;
}

export function RoundBar({ rounds, shown, blind, onShow }: RoundBarProps) {
  const tones = shown.variants.some((v) => v.kind === 'text') ? markerTones(shown.variants.map((v) => v.body)) : [];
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
      {tones.length > 0 && (
        <ul className="dc-legend" aria-label="Bullet markers" data-testid="marker-legend">
          {tones.map((t) => <li key={t} data-tone={t}>{TONE_WORD[t]}</li>)}
        </ul>
      )}
    </div>
  );
}
