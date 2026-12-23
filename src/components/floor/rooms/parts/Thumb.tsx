'use client';

/**
 * A row's picture at row height, or the row's number when it has none: the slot always says something true. A picture
 * much wider than tall (a pose strip, a vehicle sheet) shows its first pose instead of shrinking to a
 * line; the whole picture shows in the hint at a readable size. A row whose page shows a video or a 3D model wears its
 * mark: on the still, or in the slot when there is none.
 */
import { useState } from 'react';
import { Icon } from './Icon';
import s from './thumb.module.css';

export type Shows = 'video' | 'model';
export const SHOWS_WORD: Readonly<Record<Shows, string>> = { video: 'Video', model: '3D model' };
export const showsOf = (v: unknown): Shows | undefined => (v === 'video' || v === 'model' ? v : undefined);

/** Wider than this, `contain` in a square leaves the subject under a third of the slot. */
const STRIP = 2.1;

/** `large`: the same picture at reading size, for the hint. `from`: where it comes from when not the game's own file. */
export function Thumb({ src, large, name, number, from, shows }: { src: string | null; large?: string | null; name: string; number: string; from?: string; shows?: Shows }) {
  const [state, setState] = useState<{ src: string; failed?: true; strip?: true } | null>(null);
  const mine = state?.src === src ? state : null;
  if (!src || mine?.failed) {
    if (shows) return <span className={`${s.slot} ${s.mark}`} data-hint={`${name}\n${SHOWS_WORD[shows]}`}><Icon name={shows} size={19} /></span>;
    return <span className={`${s.slot} ${s.number}`} data-hint={src ? `${name}\nThe picture file could not be read` : undefined}>{number}</span>;
  }
  const picture = (
    // A game file served as it is by the media route; next/image would re-encode it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={`${s.slot} ${s.pic}`}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      data-strip={mine?.strip ? '' : undefined}
      data-hint={from ? `${name}\n${from}` : name}
      data-pic={large ?? src}
      onLoad={(e) => { const i = e.currentTarget; if (i.naturalWidth > i.naturalHeight * STRIP) setState({ src, strip: true }); }}
      onError={() => setState({ src, failed: true })}
    />
  );
  return shows ? <span className={s.moves}>{picture}<i aria-hidden="true"><Icon name={shows} size={11} /></i></span> : picture;
}
