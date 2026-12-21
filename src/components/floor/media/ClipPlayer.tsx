'use client';

/**
 * One frame-clip player for the Floor Plan (port of the prototype's reel player, Q0 C87 / D17): plays a GIF, a frame
 * strip or a video, with frame stepping, a frame slider, `NN / NN`, speed, a sync group and the provenance label
 * ("Built from the game's sprite cells", "Game file"). Media facts (frame times, strip, size) come from ingest; the
 * browser never decodes or probes a file to learn them, and nothing loads a video before play.
 *
 * Frame-accurate when it has frames: `frames` (one image each) or `strip` (one image holding the frames top to
 * bottom, the prototype's reels). A bare GIF has no frames to step: it animates natively while playing and shows its
 * poster (or nothing) while paused. Reduced motion: nothing starts on its own.
 *
 * `syncGroup` hands the clock to the parent: the clip shows the frame at `t` (seconds) and follows `playing`; a step
 * or a scrub reports through `onSeek`.
 *
 * Optional props added by the L2 package (2026-12-21): `strip`, `frameMs`, `aspect`, `compact`, `autoPlay`,
 * `onInspect`, `onFrame`, `dataRole`, and a `ref` handle (`show(i)`, `run(playing)`) for the frame sheet.
 */
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { Icon } from './Icon';
import { frameAt, frameStart, two } from './format';
import { useReducedMotion } from './useReducedMotion';
import styles from './ClipPlayer.module.css';

export interface ClipHandle {
  /** Freeze on frame `i` (pauses). */
  show(i: number): void;
  run(playing: boolean): void;
}

export interface ClipPlayerProps {
  src: string;
  kind: 'gif' | 'video' | 'frames';
  label: string;
  provenance?: string;
  poster?: string;
  frames?: { src: string; ms: number }[];
  syncGroup?: { t: number; playing: boolean; onSeek: (t: number) => void };
  /** A vertical strip of `count` frames (the clip's frames, cut at ingest). */
  strip?: { src: string; count: number };
  /** Per-frame durations in ms (with `strip`, or a GIF's known timing). */
  frameMs?: number[];
  /** Width / height of a frame, so a strip keeps its shape. */
  aspect?: number;
  /** The slim transport of a stage column (slider on its own line). */
  compact?: boolean;
  /** Start playing when shown (default: yes, unless the user asks for reduced motion). */
  autoPlay?: boolean;
  /** Opens the clip large; the picture becomes a button. */
  onInspect?: () => void;
  /** Every frame change, for a frame sheet that follows the clip. */
  onFrame?: (i: number, playing: boolean) => void;
  dataRole?: string;
  ref?: Ref<ClipHandle>;
}

const SPEEDS = [0.25, 0.5, 1] as const;

export default function ClipPlayer(props: ClipPlayerProps) {
  const { src, kind, label, provenance, poster, frames, syncGroup, strip, compact, onInspect, onFrame, dataRole, ref } = props;
  const reduced = useReducedMotion();
  const frameMs = props.frameMs;
  const ms = useMemo(() => frames?.map((f) => f.ms) ?? frameMs ?? [], [frames, frameMs]);
  const n = frames?.length ?? (strip ? (ms.length || strip.count) : 0);
  const stepping = n > 0 && kind !== 'video';
  const [i, setI] = useState(0);
  const [running, setRunning] = useState(props.autoPlay ?? true);
  const [touched, setTouched] = useState(false);
  const [speed, setSpeed] = useState(1);
  const video = useRef<HTMLVideoElement>(null);

  const playing = syncGroup ? syncGroup.playing : running && (touched || !reduced);
  const shown = syncGroup && stepping ? frameAt(syncGroup.t * 1000, ms.length ? ms : Array(n).fill(100)) : i;

  /* the clock: one timeout per frame, at the frame's own duration */
  useEffect(() => {
    if (!stepping || !playing || syncGroup) return;
    const d = (ms[shown] ?? 100) / speed;
    const id = window.setTimeout(() => setI((x) => (x + 1) % n), d);
    return () => window.clearTimeout(id);
  }, [stepping, playing, syncGroup, shown, speed, n, ms]);

  const report = useRef(onFrame);
  useEffect(() => { report.current = onFrame; });
  useEffect(() => { report.current?.(shown, playing); }, [shown, playing]);

  /* video follows the sync group */
  useEffect(() => {
    const v = video.current;
    if (!v || kind !== 'video') return;
    if (syncGroup && Math.abs(v.currentTime - syncGroup.t) > 0.15) v.currentTime = syncGroup.t;
    if (playing && v.paused) v.play().catch(() => setRunning(false));
    if (!playing && !v.paused) v.pause();
    v.playbackRate = speed;
  }, [kind, playing, syncGroup, speed]);

  function run(yes: boolean) {
    setTouched(true);
    if (syncGroup) syncGroup.onSeek(syncGroup.t);
    setRunning(yes);
  }
  function show(j: number) {
    const k = n ? ((j % n) + n) % n : 0;
    setTouched(true);
    setRunning(false);
    setI(k);
    syncGroup?.onSeek(frameStart(k, ms) / 1000);
  }
  useImperativeHandle(ref, () => ({ show, run }));

  const picture = kind === 'video'
    ? <video ref={video} className={styles.media} src={src} poster={poster} muted playsInline preload="none" loop aria-label={label} />
    : frames?.length
      // Frames are plain files; next/image would re-encode them. Media facts come from ingest.
      // eslint-disable-next-line @next/next/no-img-element
      ? <img className={styles.media} src={frames[shown]?.src} alt={label} draggable={false} />
      : strip
        ? <span className={styles.fit}>
            <span
              className={styles.strip}
              role="img"
              aria-label={label}
              data-frame={shown}
              style={{
                aspectRatio: props.aspect ? String(props.aspect) : undefined,
                ['--ar' as string]: String(props.aspect ?? 1),
                backgroundImage: `url(${JSON.stringify(strip.src)})`,
                backgroundSize: `100% ${strip.count * 100}%`,
                backgroundPosition: `0 ${strip.count > 1 ? (Math.floor((shown * strip.count) / n) / (strip.count - 1)) * 100 : 0}%`,
              }}
            />
          </span>
        : playing || !poster
          // A GIF reel must animate as a raw file; next/image would re-encode it.
          // eslint-disable-next-line @next/next/no-img-element
          ? (playing ? <img className={styles.media} src={src} alt={label} draggable={false} /> : <span className={styles.still}>{label}</span>)
          // eslint-disable-next-line @next/next/no-img-element
          : <img className={styles.media} src={poster} alt={label} draggable={false} />;

  return (
    <div className={styles.player} data-role={dataRole} data-kind={kind} data-playing={playing || undefined}>
      <div className={styles.asset}>
        {onInspect ? (
          <button type="button" className={styles.zoom} onClick={onInspect} aria-label={`Inspect ${label}`}>
            {picture}
            <span className={styles.expand}><Icon name="expand" size={15} /></span>
          </button>
        ) : <div className={styles.zoom}>{picture}</div>}
        {provenance ? <span className={styles.credit}>{provenance}</span> : null}
      </div>
      <div className={[styles.transport, compact ? styles.slim : ''].join(' ')}>
        <button type="button" className={styles.play} onClick={() => run(!playing)} aria-label={playing ? 'Pause animation' : 'Play animation'}>
          {playing ? '\u2161' : '\u25B6'}
        </button>
        {stepping ? (
          <>
            <button type="button" onClick={() => show(shown - 1)} aria-label="Previous frame"><Icon name="left" /></button>
            <input type="range" min={0} max={n - 1} value={shown} aria-label="Select frame" onChange={(e) => show(Number(e.currentTarget.value))} />
            <button type="button" onClick={() => show(shown + 1)} aria-label="Next frame"><Icon name="right" /></button>
            <span>{two(shown + 1)} / {two(n)}</span>
          </>
        ) : kind === 'gif' ? <span className={styles.nostep} title="Frame stepping needs the clip's frames, cut at ingest">GIF · no frames to step</span> : null}
        <select aria-label="Animation speed" value={speed} onChange={(e) => setSpeed(Number(e.currentTarget.value))} disabled={kind === 'gif' && !stepping}>
          {SPEEDS.map((v) => <option key={v} value={v}>{v}{'\u00D7'}</option>)}
        </select>
      </div>
    </div>
  );
}
