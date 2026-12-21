'use client';

/**
 * Pictures on the plan: a drawn symbol (`ArtImg`, falls back once to the universal set) and one of the game's own
 * pictures (`GameImg`, a vacant tile when the file cannot be read: the plan never shows a broken image).
 */
import { useState } from 'react';
import type { ArtResolver, ArtVariant } from './symbols';

export function ArtImg({ art, symbol, variant = '', className }: { art: ArtResolver; symbol: string; variant?: ArtVariant; className?: string }) {
  const { src, fallback } = art(symbol, variant);
  const [failed, setFailed] = useState<string | null>(null);
  const use = failed === src && fallback ? fallback : src;
  // eslint-disable-next-line @next/next/no-img-element -- a drawn symbol from a theme's art set or public/floor/art; sized by its tile, no layout shift to optimise
  return <img className={className} src={use} alt="" draggable={false} onError={() => { if (fallback && failed !== src) setFailed(src); }} />;
}

export function GameImg({ src, alt, vacantClass, loading = 'lazy' }: { src: string; alt: string; vacantClass?: string; loading?: 'lazy' | 'eager' }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) return <span className={vacantClass} role="img" aria-label={alt ? `${alt}: picture not served` : 'Picture not served'}>?</span>;
  // eslint-disable-next-line @next/next/no-img-element -- the game's own picture through the media route; sizes come from the room's grid
  return <img src={src} alt={alt} loading={loading} decoding="async" onError={() => setFailed(src)} />;
}
