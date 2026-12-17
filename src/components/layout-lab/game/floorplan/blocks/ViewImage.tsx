'use client';

/**
 * One picture from the game's own folder: sized (no layout shift), lazy, with a real alt, an optional tag drawn on it
 * ("in game", "art target"), and a visible dashed slot naming the picture when the file cannot be served.
 */
import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import type { ViewImageRef } from '@pof-std/contracts';
import { imageUrl, isTargetTag, useBlockEnv } from './blockContext';

export function ViewImage({ refTo, alt, width, height, tag, label }: {
  refTo: ViewImageRef; alt: string; width: number; height: number; tag?: string; label?: string;
}) {
  const { gameId } = useBlockEnv();
  const src = imageUrl(gameId, refTo);
  const [failed, setFailed] = useState<string | null>(null);
  const broken = failed === src;
  return (
    <figure className="fp-img" style={{ width, height }} data-broken={broken || undefined}>
      {broken ? (
        <span className="fp-img-missing" role="img" aria-label={`${alt} (image not found)`}>
          <ImageOff size={16} aria-hidden />
          <span>{label ?? 'Image not found'}</span>
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- served from the game folder by a route, not optimisable
        <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" onError={() => setFailed(src)} />
      )}
      {tag && <span className="fp-img-tag" data-target={isTargetTag(tag) || undefined}>{tag}</span>}
      {label && !broken && <figcaption className="fp-img-label">{label}</figcaption>}
    </figure>
  );
}
