'use client';

/**
 * One audio player for the Floor Plan (port of the prototype's `.voice2`, Q0 C88 / D15 / D16): play, a waveform
 * scrubber drawn from `peaks` precomputed at ingest (never decoded in the browser), the time, the tag in words, and
 * the transcript. Nothing is fetched until the user presses play (`preload="none"`: no probing at boot). One
 * recording plays at a time across the page. `linkedTime` lets a parent keep several players at the same position
 * (the Hall's linked-time compare): playback starts at `t`, and every position change is reported through `onSeek`.
 *
 * Without peaks it draws a plain progress rail: a recording nobody measured never gets an invented waveform. A
 * recording stops when the browser tab is hidden or its page is put in the background.
 *
 * Optional props added by the L2 package (2026-12-21): `onInfo` (a "Take info" button), `dataRole`, `size`,
 * `autoPlay` (this player was put up by a click or key press on that very sound: read once, at mount, so give each sound
 * its own `key`; never set it for a page that opened or for a step to the next record), `ref` (play or pause it).
 */
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { fitPeaks, soundTime } from './format';
import { claimSound, releaseSound } from './soleSound';
import { Glyph } from './Glyph';
import { useSteady } from './useSteady';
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
  /** `large`: the sound is what the page is about. */
  size?: 'large';
  autoPlay?: boolean;
  /** Playback speed (1 = as recorded). */
  rate?: number;
  ref?: Ref<AudioHandle>;
}

export interface AudioHandle { toggle: () => void }

/** Bars the scrubber draws: more would be thinner than a pixel in a stage column. */
const BARS = 72;
const BARS_LARGE = 144;

export default function AudioPlayer({ src, label, tag, transcript, peaks, durationS, linkedTime, onPlay, onInfo, dataRole, size, autoPlay, rate = 1, ref }: AudioPlayerProps) {
  const audio = useRef<HTMLAudioElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pos, setPos] = useState(0);
  const [time, setTime] = useState(0);
  const [measured, setMeasured] = useState<number | undefined>(undefined);
  const duration = durationS ?? measured;
  const live = useRef({ linkedTime, onPlay, duration });
  useEffect(() => { live.current = { linkedTime, onPlay, duration }; });
  const wanted = useRef(autoPlay);
  const address = useSteady(src, playing);

  useEffect(() => {
    const a = audio.current;
    const stop = () => { if (a && !a.paused) a.pause(); };
    const onTab = () => { if (document.visibilityState === 'hidden') stop(); };
    document.addEventListener('visibilitychange', onTab);
    // Not laid out any more (a cached page behind another one): scrolling away keeps the sound, hiding stops it.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(([e]) => { if (e && !e.target.isConnected) stop(); else if (e && e.contentRect.width === 0 && e.contentRect.height === 0) stop(); });
    if (box.current) ro?.observe(box.current);
    return () => { document.removeEventListener('visibilitychange', onTab); ro?.disconnect(); stop(); releaseSound(a); };
  }, []);

  useEffect(() => {
    // The default as well: loading the file sets the speed back to it.
    if (audio.current) { audio.current.defaultPlaybackRate = rate; audio.current.playbackRate = rate; }
  }, [rate]);

  const bars = useMemo(() => fitPeaks(peaks ?? [], size === 'large' ? BARS_LARGE : BARS), [peaks, size]);

  const start = useCallback((a: HTMLAudioElement) => {
    const { linkedTime: link, duration: d } = live.current;
    const t = link?.t;
    if (t !== undefined && Number.isFinite(t) && t > 0) a.currentTime = d ? Math.min(t, d) : t;
    // Interrupted by a pause, or refused because nobody pressed anything: the recording itself is fine.
    return a.play().then(() => setFailed(false), (e: unknown) => setFailed(!(e instanceof DOMException && (e.name === 'AbortError' || e.name === 'NotAllowedError'))));
  }, []);
  const toggle = useCallback(() => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) { a.pause(); return; }
    setWaiting(true);
    start(a).finally(() => setWaiting(false));
  }, [start]);
  useImperativeHandle(ref, () => ({ toggle }), [toggle]);
  // After the effect that stops the sound, so React's double mount in development ends playing, not paused.
  useEffect(() => { if (wanted.current && audio.current) void start(audio.current); }, [start]);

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
    <div ref={box} className={styles.voice} data-role={dataRole} data-size={size} data-playing={playing || undefined}>
      {tag ? <div className={styles.lineType}>{tag}</div> : null}
      <audio
        ref={audio}
        src={address}
        preload="none"
        onPlay={(e) => {
          claimSound(e.currentTarget);
          setPlaying(true);
          live.current.onPlay?.();
        }}
        onPause={() => setPlaying(false)}
        onEnded={(e) => { e.currentTarget.currentTime = 0; sync(e.currentTarget); }}
        onTimeUpdate={(e) => sync(e.currentTarget)}
        onLoadedMetadata={(e) => { if (Number.isFinite(e.currentTarget.duration)) setMeasured(e.currentTarget.duration); }}
        onError={() => setFailed(true)}
      />
      <div className={styles.playVoice}>
        <button type="button" className={styles.play} onClick={toggle} data-wait={waiting || undefined} aria-label={`${failed ? 'Try again:' : playing ? 'Pause' : 'Play'} ${tag ?? label}`}>
          <Glyph name={failed ? 'retry' : playing ? 'pause' : 'play'} />
        </button>
        <div className={styles.scrub} style={{ ['--pos' as string]: `${pos / 10}%` }}>
          {bars.length ? (
            <div className={styles.peaks} aria-hidden="true">
              {bars.map((v, i) => <i key={i} data-past={(i + 0.5) / bars.length <= pos / 1000 || undefined} style={{ height: `${Math.max(4, v)}%` }} />)}
            </div>
          ) : (
            <div className={styles.flat} aria-hidden="true" />
          )}
          <input type="range" min={0} max={1000} step={10} value={pos} aria-label="Seek audio" aria-valuetext={`${soundTime(time, duration)}${duration ? ` of ${soundTime(duration, duration)}` : ''}`} disabled={!duration} onChange={(e) => seek(Number(e.currentTarget.value))} />
        </div>
      </div>
      <div className={styles.time}>
        <span>{soundTime(time, duration)}</span>
        {onInfo ? <button type="button" className={styles.textBtn} onClick={onInfo}>Take info</button> : null}
        <span>{soundTime(duration, duration)}</span>
      </div>
      {transcript ? <p className={styles.transcript}>{'\u201C'}{transcript}{'\u201D'}</p> : <p className={styles.note}>{label}</p>}
      {failed ? <p className={styles.note} role="status">The recording could not be played.</p> : null}
    </div>
  );
}
