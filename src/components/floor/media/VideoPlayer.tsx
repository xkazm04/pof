'use client';

/**
 * A video of the game: a still until it is played, then play, a time slider, one frame back or on, its speed, its sound
 * and full screen. `peers` ties two of them together (a compare): what one does, both do, at the same time. It stops
 * when nobody sees it, and one sound plays at a time on the whole page. Its size and length come from the video itself.
 */
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { soundTime } from './format';
import { Glyph } from './Glyph';
import { Icon } from './Icon';
import { claimSound, releaseSound } from './soleSound';
import { useShown } from './useShown';
import { useSteady } from './useSteady';
import s from './VideoPlayer.module.css';

export type VideoPeers = Set<HTMLVideoElement>;
export interface VideoPlayerProps {
  src: string;
  /** A still of it, shown until it plays. */
  poster?: string;
  label: string;
  peers?: VideoPeers;
  /** The second of a pair starts without its sound. */
  quiet?: boolean;
  onMeasured?: (v: { w: number; h: number; seconds: number }) => void;
}

const SPEEDS = [0.25, 0.5, 1, 2] as const;
/** Until a playing video shows how long one of its frames lasts. */
const FRAME_S = 1 / 30;
/** Two videos this far apart are put back together. */
const APART_S = 0.12;

/** Videos that play together drift apart: the first one leads, and one that fell behind or ran ahead is set to its moment. */
function bringAlong(peers: ReadonlySet<HTMLVideoElement>, lead: HTMLVideoElement): void {
  if ([...peers][0] !== lead) return;
  for (const o of peers) if (o !== lead && !o.ended && Math.abs(o.currentTime - lead.currentTime) > APART_S && lead.currentTime < (o.duration || 0)) o.currentTime = lead.currentTime;
}

export default function VideoPlayer({ src, poster, label, peers, quiet = false, onMeasured }: VideoPlayerProps) {
  const video = useRef<HTMLVideoElement>(null), box = useRef<HTMLDivElement>(null), frame = useRef(FRAME_S);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [length, setLength] = useState<number>();
  const [rate, setRate] = useState(1);
  const [muted, setMuted] = useState(quiet);
  const [failed, setFailed] = useState(false);
  const shown = useShown(box);
  const address = useSteady(src, playing);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    peers?.add(v);
    return () => { peers?.delete(v); v.pause(); releaseSound(v); };
  }, [peers]);
  useEffect(() => { if (!shown) video.current?.pause(); }, [shown]);

  // How long one frame lasts, from the frames as they are shown.
  useEffect(() => {
    const v = video.current;
    if (!playing || !v || typeof v.requestVideoFrameCallback !== 'function') return;
    let first: { t: number; n: number } | undefined, id = 0;
    const look = (_: number, m: VideoFrameCallbackMetadata) => {
      first ??= { t: m.mediaTime, n: m.presentedFrames };
      const frames = m.presentedFrames - first.n, span = m.mediaTime - first.t;
      if (frames >= 12 && span > 0) { frame.current = Math.min(0.2, span / frames); return; }
      id = v.requestVideoFrameCallback(look);
    };
    id = v.requestVideoFrameCallback(look);
    return () => v.cancelVideoFrameCallback(id);
  }, [playing]);

  const all = (): HTMLVideoElement[] => (peers?.size ? [...peers] : video.current ? [video.current] : []);
  const toggle = () => {
    const on = !!video.current?.paused;
    for (const v of all()) {
      if (!on) v.pause();
      // Refused or interrupted by a pause: the video itself is fine, and its own error says when it is not.
      else void v.play().catch(() => undefined);
    }
  };
  const seek = (to: number) => { for (const v of all()) v.currentTime = Math.max(0, Math.min(to, Number.isFinite(v.duration) ? v.duration : to)); };
  const step = (by: number) => { for (const v of all()) v.pause(); seek((video.current?.currentTime ?? 0) + by * frame.current); };
  const speed = () => { const next = SPEEDS[(SPEEDS.indexOf(rate as 1) + 1) % SPEEDS.length]; for (const v of all()) v.playbackRate = next; };
  const onTime = (e: SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    setT(v.currentTime);
    if (!v.paused && peers) bringAlong(peers, v);
  };

  return (
    <div ref={box} className={s.player} data-role="video-player" data-playing={playing || undefined}>
      <div className={s.screen}>
        <video
          ref={video} src={address} poster={poster} preload="metadata" playsInline muted={muted} aria-label={label} onClick={toggle}
          onPlay={(e) => { setPlaying(true); if (!e.currentTarget.muted) claimSound(e.currentTarget); }}
          onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onTimeUpdate={onTime} onSeeked={onTime}
          onRateChange={(e) => setRate(e.currentTarget.playbackRate)}
          onLoadedMetadata={(e) => {
            const { duration, videoWidth: w, videoHeight: h } = e.currentTarget;
            setFailed(false);
            if (!Number.isFinite(duration)) return;
            setLength(duration);
            onMeasured?.({ w, h, seconds: duration });
          }}
          onEmptied={() => { setT(0); setPlaying(false); }}
          onError={() => setFailed(true)}
        />
        {failed ? <p className={s.failed} role="alert">This browser cannot play this video. An MP4 with H.264 plays everywhere.</p> : !playing && t === 0 ? <button type="button" className={s.big} aria-label={`Play ${label}`} onClick={toggle}><Glyph name="play" size={26} /></button> : null}
      </div>
      <div className={s.transport}>
        <button type="button" className={s.play} disabled={failed} aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}><Glyph name={playing ? 'pause' : 'play'} /></button>
        <button type="button" disabled={!length} aria-label="One frame back" onClick={() => step(-1)}><Icon name="left" size={15} /></button>
        <button type="button" disabled={!length} aria-label="One frame on" onClick={() => step(1)}><Icon name="right" size={15} /></button>
        <input
          type="range" min={0} max={length ?? 1} step={0.01} value={Math.min(t, length ?? 1)} disabled={!length} aria-label="Time" aria-valuetext={`${soundTime(t, length)} of ${soundTime(length, length)}`}
          style={{ ['--at' as string]: `${length ? (t / length) * 100 : 0}%` }} onChange={(e) => seek(Number(e.currentTarget.value))}
        />
        <output>{length ? `${soundTime(t, length)} / ${soundTime(length, length)}` : ''}</output>
        <button type="button" className={s.word} disabled={!length} aria-label={`Speed ${rate}\u00D7`} onClick={speed}>{rate}{'\u00D7'}</button>
        <button type="button" className={s.word} aria-pressed={!muted} onClick={() => { const v = video.current; setMuted(!muted); if (v && muted && !v.paused) claimSound(v); }}>Sound</button>
        <button type="button" aria-label="Full screen" disabled={failed} onClick={() => { void video.current?.requestFullscreen?.().catch(() => undefined); }}><Icon name="expand" size={15} /></button>
      </div>
    </div>
  );
}
