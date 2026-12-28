'use client';

/**
 * A take / preview player: the native `<audio controls>` (stock controls are the right controls here), plus
 * a visible reason when the source fails, instead of a dead player that looks merely silent (registry
 * `media-playback`: sources fail routinely, the response is designed, not discovered), and `onHeard` once the
 * listener has played it through (`wasHeard`), saying which of the two sources that was.
 */
import { useState } from 'react';

const MEDIA_ERROR: Record<number, string> = {
  1: 'playback aborted',
  2: 'network error',
  3: 'the file could not be decoded',
  4: 'the server has no playable file for it',
};

/** This much of a clip, really played, counts as heard (the last words of a line may trail into silence). */
export const HEARD_FRACTION = 0.8;

/** Has it been heard? Counts the parts that were played: moving the position to the end is not hearing it. */
export function wasHeard(a: Pick<HTMLMediaElement, 'played' | 'duration' | 'currentTime' | 'ended'>): boolean {
  // A clip whose length the browser does not know has none until it ended.
  const whole = Number.isFinite(a.duration) ? a.duration : a.ended ? a.currentTime : 0;
  let sum = 0;
  for (let i = 0; i < a.played.length; i += 1) sum += a.played.end(i) - a.played.start(i);
  return whole > 0 && sum / whole >= HEARD_FRACTION;
}

/** `fallbackSrc`: played instead when `src` fails (once), with `fallbackNote` saying what the owner now hears. */
export function VoiceAudio({ src, label, onHeard, fallbackSrc, fallbackNote }: {
  src: string; label: string; onHeard?: (played: 'src' | 'fallback') => void; fallbackSrc?: string; fallbackNote?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const [fellBack, setFellBack] = useState(false);
  const playing = fellBack && fallbackSrc ? fallbackSrc : src;
  const heard = (e: { currentTarget: HTMLAudioElement }) => { if (onHeard && wasHeard(e.currentTarget)) onHeard(playing === src ? 'src' : 'fallback'); };
  return (
    <>
      <audio controls preload="none" src={playing} style={{ width: '100%' }} aria-label={label}
        onError={(e) => {
          if (fallbackSrc && !fellBack) { setFellBack(true); return; }
          setFailed(MEDIA_ERROR[e.currentTarget.error?.code ?? 0] ?? 'unknown media error');
        }}
        onCanPlay={() => setFailed(null)}
        onTimeUpdate={heard} onEnded={heard} />
      {fellBack && fallbackNote && !failed && (
        <span role="status" data-testid="voice-audio-fallback" style={{ fontSize: 14, color: 'var(--ink-3)' }}>{fallbackNote}</span>
      )}
      {failed && (
        <span role="alert" data-testid="voice-audio-error" style={{ fontSize: 14, color: 'var(--signal-bad-ink)' }}>
          Audio did not load: {failed}. Nothing was judged; generate a fresh take if the file is gone.
        </span>
      )}
    </>
  );
}
