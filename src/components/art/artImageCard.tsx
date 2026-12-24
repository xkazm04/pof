'use client';

/** One picture of an old round: the thumbnail (click for the large view) and, under it, what was recorded. */
import { useState, type ReactNode } from 'react';
import type { ArtImage } from '@/lib/games/art/artTypes';

export function ArtImageCard({ image, onOpen, children }: { image: ArtImage; onOpen: () => void; children: ReactNode }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure data-testid="art-image" data-id={image.id}
      style={{ margin: 0, display: 'grid', gap: 6, alignContent: 'start', padding: 6, border: '1px solid var(--line)', borderRadius: 'var(--radius-s)', background: 'var(--surface)', minWidth: 0 }}>
      <button type="button" className="focus-ring" onClick={onOpen} aria-label={`View ${image.image} large`}
        style={{ padding: 0, border: 'none', background: 'var(--paper)', cursor: 'zoom-in', display: 'block', aspectRatio: '1 / 1', overflow: 'hidden' }}>
        {failed
          ? <span role="note" style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: 14, color: 'var(--ink-3)' }}>{image.image}: the file did not load</span>
          // eslint-disable-next-line @next/next/no-img-element -- a served local file, size unknown
          : <img src={image.url} alt={image.image} loading="lazy" onError={() => setFailed(true)} style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />}
      </button>
      <figcaption style={{ fontSize: 14, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
        {image.image}{image.track ? ` · ${image.track}` : ''}
      </figcaption>
      {children}
    </figure>
  );
}
