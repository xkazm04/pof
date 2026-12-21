'use client';

/**
 * One audio player for the Floor Plan (port of the prototype's `.voice2`, Q0 C88 / D15 / D16): play, a waveform
 * scrubber drawn from `peaks` precomputed at ingest (never decoded in the browser), the time, the tag in words, and
 * the transcript. Nothing is fetched until the user presses play (`preload="none"`: no probing at boot). One
 * recording plays at a time across the page. `linkedTime` lets a parent keep several players at the same position
 * (the Hall's linked-time compare): playback starts at `t`, and every position change is reported through `onSeek`.
 *
 * Optional props added by the L2 package (2026-12-21): `onInfo` (a "Take info" button), `dataRole`.
 */
import { useEffect, useRef, useState } from 'react';
import { clock } from './format';
import styles from './AudioPlayer.module.css';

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
  /** Opens the take's record (source file, note); renders a "Take info" button. */
  onInfo?: () => void;
  /** Style-contract hook (`data-role`). */
  dataRole?: string;
}

let current: HTMLAudioElement | null = null;

export default function AudioPlayer({ src, label, tag, transcript, peaks, durationS, linkedTime, onPlay, onInfo, dataRole }: AudioPlayerProps) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pos, setPos] = useState(0);
  const [time, setTime] = useState(0);
  const [measured, setMeasured] = useState<number | undefined>(undefined);
  const live = useRef({ linkedTime, onPlay });
  useEffect(() => { live.current = { linkedTime, onPlay }; });

  useEffect(() => () => {
    const a = audio.current;
    if (a && current === a) current = null;
  }, []);

  const duration = durationS ?? measured;

  function toggle() {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) { a.pause(); return; }
    const t = live.current.linkedTime?.t;
    if (t !== undefined && Number.isFinite(t) && t > 0) a.currentTime = duration ? Math.min(t, duration) : t;
    a.play().then(() => setFailed(false), () => setFailed(true));
  }

  function seek(v: number) {
    const a = audio.current;
    const d = duration ?? (a && Number.isFinite(a.duration) ? a.duration : undefined);
    if (!a || !d) return;
    a.currentTime = (v / 1000) * d;
    sync(a);
  }

  function sync(a: HTMLAudioElement) {
    const d = durationS ?? (Number.isFinite(a.duration) ? a.duration : undefined);
    setTime(a.currentTime);
    setPos(d ? Math.min(1000, Math.round((a.currentTime / d) * 1000)) : 0);
    live.current.linkedTime?.onSeek(a.currentTime);
  }

  return (
    <div className={styles.voice} data-role={dataRole} data-playing={playing || undefined}>
      {tag ? <div className={styles.lineType}>{tag}</div> : null}
      <audio
        ref={audio}
        src={src}
        preload="none"
        onPlay={(e) => {
          if (current && current !== e.currentTarget) current.pause();
          current = e.currentTarget;
          setPlaying(true);
          live.current.onPlay?.();
        }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => sync(e.currentTarget)}
        onLoadedMetadata={(e) => { if (Number.isFinite(e.currentTarget.duration)) setMeasured(e.currentTarget.duration); }}
        onError={() => setFailed(true)}
      />
      <div className={styles.playVoice}>
        <button type="button" className={styles.play} onClick={toggle} aria-label={`${playing ? 'Pause' : 'Play'} ${tag ?? label}`}>
          {failed ? 'Retry' : playing ? '\u2161' : '\u25B6'}
        </button>
        <div className={styles.scrub} style={{ ['--pos' as string]: `${pos / 10}%` }}>
          {peaks?.length ? (
            <div className={styles.peaks} aria-hidden="true">
              {peaks.map((v, i) => <i key={i} style={{ height: `${Math.max(4, v)}%` }} />)}
            </div>
          ) : (
            <div className={styles.flat} aria-hidden="true" />
          )}
          <input type="range" min={0} max={1000} value={pos} aria-label="Seek audio" onChange={(e) => seek(Number(e.currentTarget.value))} />
        </div>
      </div>
      <div className={styles.time}>
        <span>{clock(time) || '0:00'}</span>
        {onInfo ? <button type="button" className={styles.textBtn} onClick={onInfo}>Take info</button> : null}
        <span>{clock(duration)}</span>
      </div>
      {transcript ? <p className={styles.transcript}>{'\u201C'}{transcript}{'\u201D'}</p> : <p className={styles.note}>{label}</p>}
      {failed ? <p className={styles.note} role="status">The recording could not be played.</p> : null}
    </div>
  );
}
