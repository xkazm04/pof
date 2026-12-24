'use client';

/**
 * Files of a record, each as what it is: a picture, a video or a 3D model small and opened large with a press, a sound
 * with its player, any other file by name. The path is said for each one, because it is what the owner looks for in
 * the game's folder.
 */
import type { BlockOf } from '@/lib/floor/model/l2/pipelineBlocks';
import AudioPlayer from '../../media/AudioPlayer';
import { Icon } from '../../media/Icon';
import type { DeskContext } from '../L2Page';
import { shownOn } from '../show';
import { openShown } from '../show/ShowDialog';
import { KIND_WORD, ShownThumb } from '../show/view';
import s from './Files.module.css';

type FileItem = BlockOf<'files'>['items'][number];

function Seen({ ctx, x }: { ctx: DeskContext; x: FileItem }) {
  const { shown } = x;
  if (!shown) return <span className={s.mark} aria-hidden="true"><Icon name={x.kind === 'model' ? 'model' : x.kind === 'video' ? 'video' : 'file'} /></span>;
  const label = `Open ${x.name}${shown.kind === 'picture' ? '' : `, ${KIND_WORD[shown.kind]}`}${shown.of ? ' (a preview)' : ''}`;
  return <button type="button" className={s.thumb} onClick={() => openShown(ctx, shownOn(ctx, [shown]), shown.path)} aria-label={label}><ShownThumb ctx={ctx} x={shown} /></button>;
}

export function Files({ ctx, items, part }: { ctx: DeskContext; items: readonly FileItem[]; part: readonly string[] }) {
  return (
    <ul className={s.files}>
      {items.map((x, i) => (
        <li key={x.path} data-part={part[i]} data-lost={x.lost} data-sound={x.kind === 'sound' || undefined}>
          {x.kind === 'sound' ? <AudioPlayer src={ctx.media(x.path)} label={x.what ?? x.name} /> : <Seen ctx={ctx} x={x} />}
          <div>
            {x.kind === 'sound' ? null : <b>{x.what ?? x.name}</b>}<code>{x.path}</code>
            {x.cannot ? <small>{x.cannot}</small> : x.shown?.of ? <small>{x.shown.caption}</small> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
