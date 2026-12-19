'use client';

/**
 * A decided item's winning variant from the Decision Studio: its first image as a 16:9 cover thumbnail (96 px tall on
 * the decision page, 40 px in a row), a "Live" chip for a spike with no still, the label chip ("Picked B · round 3")
 * and "Open in Decide" (/decide on that decision). Text variants show the chip and the link alone.
 */
import { ExternalLink } from 'lucide-react';
import type { DimensionMedia } from '@/lib/decision-studio/media';
import { decideUrls } from '@/components/decide/api';
import { plainInline } from '@/components/decide/inlineMarkdown';
import '../floorplan-studio.css';

export type Picked = NonNullable<DimensionMedia['picked']>;

export function pickedLabel(p: Picked): string {
  return `Picked ${p.label} · round ${p.round}`;
}

export function StudioThumb({ gameId, dimension, name, picked: p, size = 'lg' }: {
  gameId: string; dimension: string; name?: string; picked: Picked; size?: 'lg' | 'sm';
}) {
  const label = pickedLabel(p);
  return (
    <div className="fp-sthumb" data-size={size} data-testid={`fp-sthumb-${dimension}`} data-kind={p.kind}>
      {p.thumb ? (
        // eslint-disable-next-line @next/next/no-img-element -- a Studio file served by the file route, not an optimisable asset
        <img className="fp-sthumb-img" src={p.thumb} alt={`${label}: ${plainInline(p.summary)}`} loading="lazy" />
      ) : p.kind === 'spike' ? (
        <span className="fp-sthumb-live" title="A live spike: open it in Decide to play it">Live</span>
      ) : null}
      <span className="fp-sthumb-chip" title={plainInline(p.summary)}>{label}</span>
      <a className="fp-sthumb-link focus-ring" href={decideUrls.decide(gameId, dimension)}
        aria-label={size === 'sm' ? `Open ${name ?? dimension} in Decide` : undefined}>
        {size === 'lg' ? 'Open in Decide' : null}<ExternalLink size={size === 'lg' ? 13 : 12} aria-hidden />
      </a>
    </div>
  );
}
