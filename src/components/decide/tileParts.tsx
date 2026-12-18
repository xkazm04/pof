/**
 * What every variant tile shares (the gallery tile and the text option card): the props, the seat text, and the quiet
 * tag row (your pick, the answer, recommended, kept / dropped, who made it). Each tag is a glyph plus a word.
 */
import type { Variant, VariantVerdict } from '@/lib/decision-studio/types';

export interface VariantTileProps {
  variant: Variant;
  url: (file: string) => string;
  verdict: VariantVerdict;
  note: string;
  picked: boolean;
  /** The exploration's written pick (state `picked`). */
  chosen: boolean;
  pickLocked: boolean;
  onPick: () => void;
  /** Pick without toggling (a click on an option card); falls back to `onPick`. */
  onChoose?: () => void;
  onVerdict: (v: 'keep' | 'drop') => void;
  onNote: (note: string) => void;
  onFocus: () => void;
  /** The variant's place in the round (0 = A); the number key that picks it is `index + 1`. */
  index?: number;
}

export function sourceText(v: Variant): string | null {
  return v.source ? `${v.source.model.replace(/^claude-/, '')}${v.source.effort ? ` ${v.source.effort}` : ''}` : null;
}

export function TileTags(p: Pick<VariantTileProps, 'variant' | 'picked' | 'chosen' | 'verdict'> & { hideRecommended?: boolean }) {
  const { variant: v } = p;
  const source = sourceText(v);
  return (
    <span className="dc-tile-tags">
      {p.picked && !p.chosen && <span className="dc-tag" data-tone="pick" data-testid="pick-tag"><span aria-hidden>✓</span> Your pick</span>}
      {p.chosen && <span className="dc-tag" data-tone="ok"><span aria-hidden>◆</span> The answer</span>}
      {v.recommended && !p.hideRecommended && (
        <span className="dc-tag" data-tone="rec" data-testid="recommended-badge" title="The agent recommends this option">
          <span aria-hidden>★</span> Recommended
        </span>
      )}
      {p.verdict === 'keep' && <span className="dc-tag" data-tone="ink"><span aria-hidden>↻</span> Kept</span>}
      {p.verdict === 'drop' && <span className="dc-tag" data-tone="muted"><span aria-hidden>✕</span> Dropped</span>}
      {source && <span className="dc-source" data-testid="variant-source" title={`Seat ${v.source?.seat}: ${v.source?.model}`}>{source}</span>}
    </span>
  );
}
