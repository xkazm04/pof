'use client';

/**
 * Media on the Desk: a still, an inspectable asset, a clip, a voice line, and the loupe and recording dialogs
 * (prototype `detail.js` `still`, `asset`, `player`, `voice`, `magnify`, `mediaNotes`). Players are the shared
 * `media/ClipPlayer` and `media/AudioPlayer`; frame facts come from `ctx.facts` (ingest), never from the browser.
 */
import { useState, type Ref } from 'react';
import type { Shown } from '@/lib/floor/model/l2/pipelineBlocks';
import type { MediaItem } from '@/lib/floor/types';
import AudioPlayer from '../media/AudioPlayer';
import ClipPlayer, { type ClipHandle } from '../media/ClipPlayer';
import { basis, cap, clipFacts, compact, isGif } from './media';
import { GamePicture } from './GamePicture';
import type { DeskContext } from './L2Page';
import { Fields, Fold, Heading, Note, plain } from './parts';
import { ShownStill, ShownView } from './show/view';
import s from './MediaView.module.css';
import d from './L2Page.module.css';

/** Drawn no wider than this, a picture is a thumbnail. */
const THUMB = 160;

/** A video or a 3D model as the shared viewer takes it; undefined for a picture, a clip of frames or a sound. */
const shownOf = (m: MediaItem): Shown | undefined => (m.type !== 'video' && m.type !== 'model' ? undefined
  : { kind: m.type, path: m.path, name: plain(cap(compact(m.label))), caption: basis(m), bytes: m.bytes, ...(m.poster && m.poster !== m.path ? { poster: m.poster } : {}) });

/** A picture (or, for a clip, its frame strip at `frame` when ingest cut one). */
export function Still({ ctx, m, frame, w, first }: { ctx: DeskContext; m: MediaItem; frame?: number; /** On the first screen: read before anything below it. */ first?: boolean; /** The width it is drawn at, CSS px (none = the full file). */ w?: number }) {
  const f = isGif(m) ? clipFacts(m, ctx.facts) : {}, shown = shownOf(m);
  if (shown) return <ShownStill ctx={ctx} x={shown} w={w} />;
  if (f.strip && frame !== undefined) {
    const n = f.strip.count;
    return (
      <span
        className={s.frameBox}
        role="img"
        aria-label={plain(m.label)}
      >
        <i
          className={s.stripFrame}
          style={{
            backgroundImage: `url(${JSON.stringify(f.strip.src)})`,
            backgroundSize: `100% ${n * 100}%`,
            backgroundPosition: `0 ${n > 1 ? (Math.min(frame, n - 1) / (n - 1)) * 100 : 0}%`,
            ['--ar' as string]: String(m.w && m.h ? m.w / m.h : 1),
          }}
        />
      </span>
    );
  }
  return <GamePicture small={w !== undefined && w <= THUMB} className={s.img} draggable={false} src={ctx.media(m.path, w && !isGif(m) ? { w } : undefined)} alt={plain(m.label)} width={m.w} height={m.h} loading={first ? 'eager' : 'lazy'} fetchPriority={first ? 'high' : undefined} decoding="async" />;
}

/** An inspectable picture; the credit says where it came from. */
export function Asset({ ctx, m, credit = true, className, group, w, first }: { ctx: DeskContext; m: MediaItem; credit?: boolean; className?: string; group?: boolean; w?: number; first?: boolean }) {
  return (
    <div className={[s.asset, className ?? ''].join(' ')}>
      <button type="button" className={s.zoom} onClick={() => magnify(ctx, m)} aria-label={`Inspect ${plain(m.label)}`}>
        <Still ctx={ctx} m={m} w={w} first={first} />
      </button>
      {credit ? <span className={s.credit}>{basis(m, { group })}</span> : null}
    </div>
  );
}

/** A clip with its transport (or a still, for a picture). */
export function Player({ ctx, m, compact, dataRole, handle, onFrame, autoPlay }: {
  ctx: DeskContext; m: MediaItem; compact?: boolean; dataRole?: string; handle?: Ref<ClipHandle>; onFrame?: (i: number, playing: boolean) => void; autoPlay?: boolean;
}) {
  const shown = shownOf(m);
  if (shown) return <div className={s.seen} data-role={dataRole}><ShownView ctx={ctx} x={shown} /></div>;
  if (!isGif(m)) return <div className={s.player} data-role={dataRole}><Asset ctx={ctx} m={m} credit={false} /></div>;
  const f = clipFacts(m, ctx.facts);
  return (
    <ClipPlayer
      ref={handle}
      src={ctx.media(m.path)}
      kind="gif"
      label={plain(m.label)}
      strip={f.strip}
      frameMs={f.frameMs}
      aspect={m.w && m.h ? m.w / m.h : undefined}
      compact={compact}
      autoPlay={autoPlay}
      onInspect={() => magnify(ctx, m)}
      onFrame={onFrame}
      dataRole={dataRole}
    />
  );
}

/** A voice line: the shared audio player, its tag in words and the transcript (`bare`: the caller shows the text). */
export function Voice({ ctx, m, bare }: { ctx: DeskContext; m: MediaItem; bare?: boolean }) {
  const f = ctx.facts?.(m.path);
  return (
    <AudioPlayer
      src={ctx.media(m.path)}
      label={plain(cap(compact(m.label)))}
      tag={basis(m)}
      transcript={bare ? undefined : m.text}
      peaks={f?.peaks}
      durationS={f?.durationS}
      onInfo={() => ctx.dialog(`Recording \u00b7 ${plain(cap(compact(m.label)))}`, <MediaNotes m={m} />)}
      dataRole="l2-voice-line"
    />
  );
}

/** Size and frames in words; the file it came from and how it was cut, folded as its sources. */
function FileFacts({ m }: { m: MediaItem }) {
  const ms = Array.isArray(m.frames) ? m.frames : undefined;
  const n = ms?.length ?? (typeof m.frames === 'number' ? m.frames : 0);
  const facts = { ...(m.w ? { Size: `${m.w} \u00d7 ${m.h} pixels` } : {}), ...(n > 1 ? { Frames: n } : {}), ...(ms && n > 1 ? { 'One loop': `${(ms.reduce((a, b) => a + b, 0) / 1000).toFixed(2)} s` } : {}) };
  return (
    <>
      <Fields value={facts} />
      <Fold title="Sources of this file"><Fields value={{ from: m.from, ...(m.cells ? { cells: m.cells } : {}), ...(m.timing ? { timing: m.timing } : {}) }} /></Fold>
    </>
  );
}

/** The record of one file: where it came from, what it shows, how it was cut. */
export function MediaNotes({ m }: { m: MediaItem }) {
  return (
    <>
      <b>{basis(m)}</b>
      <Note>{m.label}</Note>
      <Note>{m.note}</Note>
      <FileFacts m={m} />
    </>
  );
}

function Loupe({ ctx, m }: { ctx: DeskContext; m: MediaItem }) {
  const [mag, setMag] = useState(1);
  const shown = shownOf(m);
  if (shown) {
    return (
      <div className={s.magnified}>
        <div className={s.blowup}><ShownView ctx={ctx} x={shown} roomy asked /></div>
        <div className={s.lensSide}><Heading>{basis(m)}</Heading><Note>{m.label}</Note><Note>{m.note}</Note><FileFacts m={m} /></div>
      </div>
    );
  }
  return (
    <div className={s.magnified}>
      <div className={s.blowup} style={{ ['--mag' as string]: String(mag) }}>
        {isGif(m) ? <Player ctx={ctx} m={m} /> : <Still ctx={ctx} m={m} />}
      </div>
      <div className={s.lensSide}>
        <Heading>{basis(m)}</Heading>
        <Note>{m.label}</Note>
        <div className={[d.btnLine, s.scaleLine].join(' ')}>
          {[1, 1.5, 2].map((v) => (
            <button key={v} type="button" className={d.action} aria-pressed={mag === v} onClick={() => setMag(v)}>{v === 1 ? 'Fit' : `${v}\u00d7 fit`}</button>
          ))}
        </div>
        <Note>{m.note}</Note>
        <FileFacts m={m} />
      </div>
    </div>
  );
}

/** Opens a picture or clip large, with its record beside it. */
export function magnify(ctx: DeskContext, m: MediaItem) {
  ctx.dialog(plain(cap(compact(m.label))), <Loupe ctx={ctx} m={m} />, 'loupe');
}
