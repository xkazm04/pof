'use client';

/**
 * A symbol or a game picture, with the universal fallback when a themed file fails to load (`plan/symbols.ts`
 * `artResolver`). A raw `img` on purpose: these are small static drawings and media-route files, served as they are
 * (no optimiser in front of the game's media route).
 */
import { useState, type ReactNode } from 'react';

/** `vacant`: what shows when the file fails and there is no fallback (a game picture the media route cannot serve). */
export function ArtImg({ src, fallback, className, alt = '', lazy, vacant }: { src: string; fallback?: string; className?: string; alt?: string; lazy?: boolean; vacant?: ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src && !fallback && vacant) return <>{vacant}</>;
  const shown = failed === src && fallback ? fallback : src;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={className} src={shown} alt={alt} loading={lazy ? 'lazy' : undefined} draggable={false} onError={() => { if ((fallback || vacant) && failed !== src) setFailed(src); }} />
  );
}
