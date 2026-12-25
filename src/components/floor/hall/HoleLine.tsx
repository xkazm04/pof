'use client';

/**
 * The Hall's one line about story holes only the owner can close, with the way to the Lore room. It is a line, not an
 * item of the Hall: no key, count or list holds it. Lore that can not be read takes the same line, so the Hall does not
 * look finished.
 */
import type { MouseEvent } from 'react';
import { LORE_ROOM } from '@/lib/floor/loreEntry';
import type { FloorHall } from '@/lib/floor/types';
import { hrefWithAt } from '../shell/route';
import { count } from './format';
import css from './HallApp.module.css';

type Holes = NonNullable<FloorHall['holes']>;

export function holesSaid({ waiting, withAgent }: Holes): string {
  if (!waiting) return `${count(withAgent, 'story hole')} ${withAgent === 1 ? 'is' : 'are'} with your agent`;
  const more = withAgent ? `. ${withAgent} more ${withAgent === 1 ? 'is' : 'are'} with your agent` : '';
  return `${count(waiting, 'story hole')} ${waiting === 1 ? 'needs' : 'need'} you${more}`;
}

export const LORE_UNREAD = 'The lore could not be read, so story holes are not known';

export function HoleLine({ holes, onOpen }: { holes?: Holes; onOpen: (room: string, kind?: string, key?: string) => void }) {
  // One hole that waits is opened itself; more are read in the room.
  const only = holes?.only;
  const href = hrefWithAt(only ? { layer: 'item', room: LORE_ROOM, kind: 'hole', key: only } : { layer: 'room', room: LORE_ROOM });
  const go = (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // a new tab is the browser's
    e.preventDefault();
    if (only) onOpen(LORE_ROOM, 'hole', only); else onOpen(LORE_ROOM);
  };
  return (
    <p className={css.holes} data-role="hall-holes">
      <span>{holes ? holesSaid(holes) : LORE_UNREAD}</span>
      <a href={href} onClick={go}>{!holes ? 'See why in the Lore room' : only ? 'Open it in the Lore room' : 'See the holes in the Lore room'}</a>
    </p>
  );
}
