'use client';

/**
 * One frame-clip player for the Floor Plan (port seam stub, Director): owned by the L2 package, used by L2 motion /
 * attack / impact stages and the Hall's clip rounds. Plays a GIF, a frame strip or a video; `syncGroup` lets a parent
 * scrub several clips together; `provenance` is the honesty label ("Built from the game's sprite cells", "Game file").
 */
export interface ClipPlayerProps {
  src: string;
  kind: 'gif' | 'video' | 'frames';
  label: string;
  provenance?: string;
  poster?: string;
  frames?: { src: string; ms: number }[];
  syncGroup?: { t: number; playing: boolean; onSeek: (t: number) => void };
}

export default function ClipPlayer({ src, label, kind }: ClipPlayerProps) {
  return kind === 'video'
    ? <video data-testid="floor-clip" src={src} aria-label={label} muted playsInline />
    // A GIF reel must animate as a raw file; next/image would re-encode it. Media facts come from ingest.
    // eslint-disable-next-line @next/next/no-img-element
    : <img data-testid="floor-clip" src={src} alt={label} />;
}
