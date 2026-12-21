'use client';

/**
 * A row's picture at row height, or the row's number when it has none: the slot always says something true. A picture
 * much wider than tall (a pose strip, a vehicle sheet) shows its first pose instead of shrinking to a
 * line; the whole picture shows in the hint at a readable size.
 */
import { useState } from 'react';
import { pad2 } from '../model/text';
import s from './thumb.module.css';

/** Wider than this, `contain` in a square leaves the subject under a third of the slot. */
const STRIP = 2.1;

/** `large`: the same picture at reading size, for the hint. */
export function Thumb({ src, large, name, index }: { src: string | null; large?: string | null; name: string; index: number }) {
  const [state, setState] = useState<{ src: string; failed?: true; strip?: true } | null>(null);
  const mine = state?.src === src ? state : null;
  if (!src || mine?.failed) {
    return <span className={`${s.slot} ${s.number}`} data-hint={src ? `${name}\nThe picture file could not be read` : undefined}>{pad2(index + 1)}</span>;
  }
  return (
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
      data-hint={name}
      data-pic={large ?? src}
      onLoad={(e) => { const i = e.currentTarget; if (i.naturalWidth > i.naturalHeight * STRIP) setState({ src, strip: true }); }}
      onError={() => setState({ src, failed: true })}
    />
  );
}
