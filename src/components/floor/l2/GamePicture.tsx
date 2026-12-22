'use client';

/**
 * A picture file of a record: shown as the game or the studio holds it, and said in words when it does not load, so a
 * moved file never reads as a fault of the page. `small`: a thumbnail, where a mark stands for the words (a screen
 * reader still gets them). A picture with an empty `alt` stands beside its name and stays silent.
 */
import { useState, type ComponentPropsWithoutRef } from 'react';
import { Icon } from '../media/Icon';
import s from './GamePicture.module.css';

const LOST = 'The picture could not be read';

export function GamePicture({ src, alt, small, className, ...rest }: Omit<ComponentPropsWithoutRef<'img'>, 'src' | 'alt'> & { src: string; alt: string; small?: boolean }) {
  const [lost, setLost] = useState<string>();
  if (lost === src) {
    const box = [s.lost, small ? s.small : '', className ?? ''].join(' ');
    if (!small) return <span className={box}><span>{LOST}</span></span>;
    return <span className={box} {...(alt ? { role: 'img', 'aria-label': `${alt}. ${LOST}` } : { 'aria-hidden': true })}><Icon name="file" /></span>;
  }
  // Pictures are shown as they are stored; next/image would re-encode them.
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...rest} className={className} src={src} alt={alt} onError={() => setLost(src)} />;
}
