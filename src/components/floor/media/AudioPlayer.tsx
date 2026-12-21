'use client';

/**
 * One audio player for the Floor Plan (port seam stub, Director): owned by the L2 package, used by L2 voice stages
 * and the Hall's auditions. `peaks` are precomputed at ingest (never decoded in the browser); `linkedTime` lets a
 * parent keep several players at the same position (the Hall's linked-time compare).
 */
export interface AudioPlayerProps {
  src: string;
  label: string;
  /** e.g. 'TEMP', 'Cast', 'Candidate' - shown as a tag, never as colour alone. */
  tag?: string;
  transcript?: string;
  peaks?: number[];
  durationS?: number;
  linkedTime?: { t: number; onSeek: (t: number) => void };
  onPlay?: () => void;
}

export default function AudioPlayer({ src, label }: AudioPlayerProps) {
  return <audio data-testid="floor-audio" src={src} aria-label={label} controls preload="metadata" />;
}
