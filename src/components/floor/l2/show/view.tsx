'use client';

/** One thing to look at, drawn as what it is: a picture, a video with its player, a 3D model with its viewer. */
import { useState } from 'react';
import type { Shown } from '@/lib/floor/model/l2/pipelineBlocks';
import { DRAWN_MODEL_LIMIT } from '@/lib/floor/mediaKind';
import { Icon } from '../../media/Icon';
import { ModelStill } from '../../media/ModelStill';
import ModelViewer, { type ModelViewerProps } from '../../media/model';
import VideoPlayer, { type VideoPeers } from '../../media/VideoPlayer';
import { clock } from '../../media/format';
import { GamePicture } from '../GamePicture';
import type { DeskContext } from '../L2Page';
import { fileSize } from '../media';
import s from './show.module.css';

/** A model up to this size opens by itself; a larger one waits for a press. */
const OPENS_ITSELF = 24_000_000;
const STILL_W = 640;
const THUMB_W = 96;
/** Up to here a picture is a thumb. */
const SMALL_W = 160;

export const KIND_WORD: Readonly<Record<Shown['kind'], string>> = { picture: 'Picture', video: 'Video', model: '3D model' };
const MARK = { picture: 'photo', video: 'video', model: 'model' } as const;

/** What can stand for it as a small picture: itself, the still of a video, or the picture kept with it. */
export const stillOf = (x: Shown): string | undefined => x.poster ?? (x.kind === 'model' ? undefined : x.path);

/** Its picture, small; a model nobody kept a picture of is drawn by the page, and its mark stands until then. */
function Little({ ctx, x, w, mark }: { ctx: DeskContext; x: Shown; w: number; mark: number }) {
  const still = stillOf(x), bare = <Icon name={MARK[x.kind]} size={mark} />;
  if (still) return <GamePicture small={w <= SMALL_W} src={ctx.media(still, { w })} alt="" loading="lazy" decoding="async" />;
  return x.kind === 'model' && (x.bytes ?? 0) <= DRAWN_MODEL_LIMIT ? <ModelStill path={x.path} urlOf={(p) => ctx.media(p)} className={s.drawn}>{bare}</ModelStill> : bare;
}

/** A small square of it, with a mark that says it moves or turns. */
export function ShownThumb({ ctx, x, className }: { ctx: DeskContext; x: Shown; className?: string }) {
  return (
    <span className={[s.thumb, className ?? ''].join(' ')} data-kind={x.kind}>
      <Little ctx={ctx} x={x} w={THUMB_W} mark={24} />
      {x.kind !== 'picture' ? <i aria-hidden="true"><Icon name={MARK[x.kind]} size={13} /></i> : null}
    </span>
  );
}

/** It in a frame of any size, as a still: the picture that stands for it, with its mark, or the mark alone. */
export function ShownStill({ ctx, x, w = STILL_W }: { ctx: DeskContext; x: Shown; w?: number }) {
  return (
    <span className={s.still} role="img" aria-label={`${x.name}, ${KIND_WORD[x.kind]}`}>
      <Little ctx={ctx} x={x} w={w} mark={w <= SMALL_W ? 24 : 56} />
      <i aria-hidden="true"><Icon name={MARK[x.kind]} size={w <= SMALL_W ? 13 : 20} /></i>
    </span>
  );
}

export interface ShownViewProps extends Pick<ModelViewerProps, 'roomy' | 'link' | 'frame' | 'onReady'> {
  ctx: DeskContext;
  x: Shown;
  peers?: VideoPeers;
  quiet?: boolean;
  /** Asked for by name: a large model opens without another press. */
  asked?: boolean;
  /** The file's size and length in words, once known. */
  onSaid?: (words: string) => void;
}

export function ShownView({ ctx, x, peers, quiet, asked = false, onSaid, ...model }: ShownViewProps) {
  const [open, setOpen] = useState(asked || (x.bytes ?? 0) <= OPENS_ITSELF);
  const label = x.name;
  if (x.kind === 'picture') return <GamePicture className={s.picture} src={ctx.media(x.path)} alt={label} />;
  if (x.kind === 'video') {
    const still = stillOf(x);
    return <VideoPlayer src={ctx.media(x.path)} poster={still ? ctx.media(still, { w: STILL_W }) : undefined} label={label} peers={peers} quiet={quiet} onMeasured={(v) => onSaid?.(`${v.w} \u00D7 ${v.h} \u00B7 ${v.seconds < 10 ? `${v.seconds.toFixed(1)} s` : clock(v.seconds)}`)} />;
  }
  if (open) return <ModelViewer path={x.path} urlOf={(p) => ctx.media(p)} name={label} {...model} />;
  return (
    <div className={s.closed}>
      {x.poster ? <GamePicture src={ctx.media(x.poster, { w: STILL_W })} alt={label} /> : <Icon name="model" size={64} />}
      <button type="button" onClick={() => setOpen(true)}>{`Open the 3D model${x.bytes ? ` (${fileSize(x.bytes)})` : ''}`}</button>
    </div>
  );
}
