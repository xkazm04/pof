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
 *
 * The scrubber shows the clip's own timing: one segment per frame, as wide as the frame is long. The clock stops while
 * the tab is hidden or the clip is out of view, and goes on where it was.
 */
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { Glyph } from './Glyph';
import { Icon } from './Icon';
import { frameAt, frameStart, two } from './format';
import { useImageState } from './useImageState';
import { useReducedMotion } from './useReducedMotion';
import { useShown } from './useShown';
import { useSteady } from './useSteady';
import styles from './ClipPlayer.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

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
  /** `onPlay`: the clip's own play button starts or stops the whole group. */
  syncGroup?: { t: number; playing: boolean; onSeek: (t: number) => void; onPlay?: (playing: boolean) => void };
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

const SPEEDS = [1, 0.5, 0.25] as const;
/** Beyond this the segments would be slivers: the scrubber is a plain rail. */
const MAX_SEGMENTS = 32;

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
  const [speed, setSpeed] = useState<number>(1);
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const inSight = useShown(box);
  const stripState = useImageState(strip?.src);

  const playing = syncGroup ? syncGroup.playing : running && (touched || !reduced);
  const clip = useSteady(src, playing && kind === 'video');
  const shown = syncGroup && stepping ? frameAt(syncGroup.t * 1000, ms.length ? ms : Array(n).fill(100)) : i;

  /* the clock: one timeout per frame, at the frame's own duration */
  useEffect(() => {
    if (!stepping || !playing || syncGroup || !inSight) return;
    const d = (ms[shown] ?? 100) / speed;
    const id = window.setTimeout(() => setI((x) => (x + 1) % n), d);
    return () => window.clearTimeout(id);
  }, [stepping, playing, syncGroup, shown, speed, n, ms, inSight]);

  const report = useRef(onFrame);
  useEffect(() => { report.current = onFrame; });
  useEffect(() => { report.current?.(shown, playing); }, [shown, playing]);

  /* video follows the sync group */
  useEffect(() => {
    const v = video.current;
    if (!v || kind !== 'video') return;
    if (syncGroup && Math.abs(v.currentTime - syncGroup.t) > 0.15) v.currentTime = syncGroup.t;
    const go = playing && inSight;
    if (go && v.paused) v.play().catch(() => setRunning(false));
    if (!go && !v.paused) v.pause();
    v.playbackRate = speed;
  }, [kind, playing, syncGroup, speed, inSight]);

  function run(yes: boolean) {
    setTouched(true);
    if (syncGroup?.onPlay) syncGroup.onPlay(yes);
    else if (syncGroup) syncGroup.onSeek(syncGroup.t);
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
    ? <video ref={video} className={styles.media} src={clip} poster={poster} muted playsInline preload="none" loop aria-label={label} />
    : frames?.length
      // Frames are plain files; next/image would re-encode them. Media facts come from ingest.
      // eslint-disable-next-line @next/next/no-img-element
      ? <img className={styles.media} src={frames[shown]?.src} alt={label} draggable={false} />
      : strip
        ? <span className={styles.fit} data-state={stripState}>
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
            {stripState === 'failed' ? <span className={styles.lost} role="status">The frames of this clip could not be read.</span> : null}
          </span>
        : playing || !poster
          // A GIF reel must animate as a raw file; next/image would re-encode it.
          // eslint-disable-next-line @next/next/no-img-element
          ? (playing ? <img className={styles.media} src={src} alt={label} draggable={false} /> : <span className={styles.still}>{label}</span>)
          // eslint-disable-next-line @next/next/no-img-element
          : <img className={styles.media} src={poster} alt={label} draggable={false} />;

  return (
    <div ref={box} className={styles.player} data-role={dataRole} data-kind={kind} data-playing={playing || undefined}>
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
          <Glyph name={playing ? 'pause' : 'play'} />
        </button>
        {stepping ? (
          <>
            <button type="button" onClick={() => show(shown - 1)} aria-label="Previous frame"><Icon name="left" /></button>
            <button type="button" onClick={() => show(shown + 1)} aria-label="Next frame"><Icon name="right" /></button>
            <div className={styles.scrub} style={{ ['--at' as string]: `${((shown + 1) / n) * 100}%` }} data-plain={n > MAX_SEGMENTS || undefined}>
              {n <= MAX_SEGMENTS ? Array.from({ length: n }, (_, j) => <i key={j} data-past={j < shown || undefined} data-here={j === shown || undefined} style={{ flexGrow: ms[j] ?? 1 }} />) : null}
              <input type="range" min={0} max={n - 1} value={shown} aria-label="Select frame" aria-valuetext={`Frame ${shown + 1} of ${n}`} onChange={(e) => show(Number(e.currentTarget.value))} />
            </div>
            <span className={styles.count}>{two(shown + 1)} / {two(n)}</span>
          </>
        ) : kind === 'gif' ? <span className={styles.nostep}>GIF · no frames to step</span> : null}
        {kind === 'gif' && !stepping ? null : (
          <Tooltip content="Animation speed">
          <button type="button" className={styles.speed} aria-label={`Animation speed ${speed}\u00D7, change`}
            onClick={() => setSpeed((v) => SPEEDS[(SPEEDS.findIndex((x) => x === v) + 1) % SPEEDS.length])}>
            {speed}{'\u00D7'}
          </button>
          </Tooltip>
        )}
      </div>
    </div>
  );
}
