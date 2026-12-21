'use client';

/**
 * Media on the Desk: a still, an inspectable asset, a clip, a voice line, and the loupe and recording dialogs
 * (prototype `detail.js` `still`, `asset`, `player`, `voice`, `magnify`, `mediaNotes`). Players are the shared
 * `media/ClipPlayer` and `media/AudioPlayer`; frame facts come from `ctx.facts` (ingest), never from the browser.
 */
import { useState, type Ref } from 'react';
import type { MediaItem } from '@/lib/floor/types';
import AudioPlayer from '../media/AudioPlayer';
import ClipPlayer, { type ClipHandle } from '../media/ClipPlayer';
import { basis, clipFacts, isGif } from './media';
import type { DeskContext } from './L2Page';
import { Fields, Heading, Note, plain } from './parts';
import s from './MediaView.module.css';
import d from './L2Page.module.css';

/** A picture (or, for a clip, its frame strip at `frame` when ingest cut one). */
export function Still({ ctx, m, frame }: { ctx: DeskContext; m: MediaItem; frame?: number }) {
  const f = isGif(m) ? clipFacts(m, ctx.facts) : {};
  if (f.strip && frame !== undefined) {
    const n = f.strip.count;
    return (
      <span
        className={s.stripFrame}
        role="img"
        aria-label={plain(m.label)}
        style={{
          backgroundImage: `url(${JSON.stringify(f.strip.src)})`,
          backgroundSize: `100% ${n * 100}%`,
          backgroundPosition: `0 ${n > 1 ? (Math.min(frame, n - 1) / (n - 1)) * 100 : 0}%`,
          aspectRatio: m.w && m.h ? `${m.w} / ${m.h}` : undefined,
        }}
      />
    );
  }
  // Game pictures are shown as the game holds them; next/image would re-encode them.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={s.img} draggable={false} src={ctx.media(m.path)} alt={plain(m.label)} loading="lazy" />;
}

/** An inspectable picture; the credit says where it came from. */
export function Asset({ ctx, m, credit = true, className, group }: { ctx: DeskContext; m: MediaItem; credit?: boolean; className?: string; group?: boolean }) {
  return (
    <div className={[s.asset, className ?? ''].join(' ')}>
      <button type="button" className={s.zoom} onClick={() => magnify(ctx, m)} aria-label={`Inspect ${plain(m.label)}`}>
        <Still ctx={ctx} m={m} />
      </button>
      {credit ? <span className={s.credit}>{basis(m, { group })}</span> : null}
    </div>
  );
}

/** A clip with its transport (or a still, for a picture). */
export function Player({ ctx, m, compact, dataRole, handle, onFrame, autoPlay }: {
  ctx: DeskContext; m: MediaItem; compact?: boolean; dataRole?: string; handle?: Ref<ClipHandle>; onFrame?: (i: number, playing: boolean) => void; autoPlay?: boolean;
}) {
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

/** A voice line: the shared audio player, its tag in words and the transcript. */
export function Voice({ ctx, m }: { ctx: DeskContext; m: MediaItem }) {
  const f = ctx.facts?.(m.path);
  return (
    <AudioPlayer
      src={ctx.media(m.path)}
      label={plain(m.label)}
      tag={basis(m)}
      transcript={m.text}
      peaks={f?.peaks}
      durationS={f?.durationS}
      onInfo={() => ctx.dialog('Recording', <MediaNotes m={m} />)}
      dataRole="l2-voice-line"
    />
  );
}

/** The record of one file: where it came from, what it shows, how it was cut. */
export function MediaNotes({ m }: { m: MediaItem }) {
  return (
    <>
      <b>{basis(m)}</b>
      <Note>{m.label}</Note>
      <Note>{m.note}</Note>
      <Fields value={{ from: m.from, ...(m.cells ? { cells: m.cells } : {}), ...(m.timing ? { timing: m.timing } : {}), ...(m.frames !== undefined ? { frames: m.frames } : {}), ...(m.w ? { dimensions: `${m.w} × ${m.h}` } : {}) }} />
    </>
  );
}

function Loupe({ ctx, m }: { ctx: DeskContext; m: MediaItem }) {
  const [mag, setMag] = useState(1);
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
            <button key={v} type="button" className={d.action} aria-pressed={mag === v} onClick={() => setMag(v)}>{v === 1 ? 'Fit' : `${v * 100}%`}</button>
          ))}
        </div>
        <Note>{m.note}</Note>
        <Fields value={{ from: m.from, ...(m.cells ? { cells: m.cells } : {}), ...(m.timing ? { timing: m.timing } : {}), ...(m.frames !== undefined ? { frames: m.frames } : {}), ...(m.w ? { pixels: `${m.w} × ${m.h}` } : {}) }} />
      </div>
    </div>
  );
}

/** Opens a picture or clip large, with its record beside it. */
export function magnify(ctx: DeskContext, m: MediaItem) {
  ctx.dialog(plain(m.label), <Loupe ctx={ctx} m={m} />, 'loupe');
}
