'use client';

/**
 * Files of a record, each as what it is: a picture small and opened large with a press, a sound with its player, any
 * other file by name. The path is said for each one, because it is what the owner looks for in the game's folder.
 */
import type { BlockOf } from '@/lib/floor/model/l2/pipelineBlocks';
import AudioPlayer from '../../media/AudioPlayer';
import { Icon } from '../../media/Icon';
import type { DeskContext } from '../L2Page';
import { GamePicture } from '../GamePicture';
import s from './Files.module.css';

type FileItem = BlockOf<'files'>['items'][number];
const THUMB = 96;

function Shown({ ctx, x }: { ctx: DeskContext; x: FileItem }) {
  if (x.kind !== 'picture') return <span className={s.mark} aria-hidden="true"><Icon name="file" /></span>;
  const large = () => ctx.dialog(x.what ?? x.name, <figure className={s.large}><GamePicture src={ctx.media(x.path)} alt={x.what ?? x.name} /><figcaption>{x.path}</figcaption></figure>, 'loupe');
  return <button type="button" className={s.thumb} onClick={large} aria-label={`Open ${x.name}`}><GamePicture small src={ctx.media(x.path, { w: THUMB })} alt="" loading="lazy" decoding="async" /></button>;
}

export function Files({ ctx, items }: { ctx: DeskContext; items: readonly FileItem[] }) {
  return (
    <ul className={s.files}>
      {items.map((x) => (
        <li key={x.path} data-lost={x.lost} data-sound={x.kind === 'sound' || undefined}>
          {x.kind === 'sound' ? <AudioPlayer src={ctx.media(x.path)} label={x.what ?? x.name} /> : <Shown ctx={ctx} x={x} />}
          <div>{x.kind === 'sound' ? null : <b>{x.what ?? x.name}</b>}<code>{x.path}</code></div>
        </li>
      ))}
    </ul>
  );
}
