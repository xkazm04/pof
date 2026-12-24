'use client';

/**
 * REUSE THIS wherever a page says something is done, passed or failed and a file is named for it: one control that
 * opens that file. A picture, video or model opens in the viewer, a sound in the player, anything else in the reader.
 */
import { Tooltip } from '@/components/ui/Tooltip';
import type { OpenFile } from '@/lib/floor/model/shared';
import AudioPlayer from '../../media/AudioPlayer';
import { Icon } from '../../media/Icon';
import type { DeskContext } from '../L2Page';
import { openShown } from '../show/ShowDialog';
import { ProofText } from './ProofText';
import s from './proof.module.css';

export function openProof(ctx: DeskContext, open: OpenFile): void {
  const title = open.of ? `A preview of ${open.name}` : open.name;
  if (open.cannot) ctx.dialog(title, <p className={s.cannot}>{open.cannot}</p>);
  else if (open.kind === 'sound') ctx.dialog(title, <AudioPlayer src={ctx.media(open.path)} label={open.name} />);
  else if (open.kind === 'text') ctx.dialog(title, <ProofText gameId={ctx.gameId} path={open.path} />, 'loupe');
  else openShown(ctx, [{ kind: open.kind, path: open.path, name: open.name, caption: open.caption ?? open.path, bytes: open.bytes, poster: open.poster, of: open.of }], open.path);
}

export function ProofButton({ ctx, open, label = 'Open the proof' }: { ctx: DeskContext; open: OpenFile | undefined; label?: string }) {
  if (!open) return null;
  const file = open.of ?? open.path;
  return (
    <Tooltip content={file}>
      <button type="button" className={s.open} aria-label={`${label}: ${file}`} onClick={() => openProof(ctx, open)}>
        <Icon name="file" size={14} />{label}
      </button>
    </Tooltip>
  );
}
