'use client';

/**
 * The records a thought was handed, on its page in the Hall: how many, from which room, and each with a link to its
 * page. A record that is gone since is named and not linked.
 */
import type { MouseEvent } from 'react';
import type { HandedItem, HandedView } from '@/lib/dispatch/handedView';
import { aboutRecords } from '@/lib/dispatch/recordOpen';
import { hrefWithAt } from '../shell/route';
import s from './Handed.module.css';

export function HandedList({ handed, onOpen }: { handed: HandedView; onOpen: (room: string, kind: string, key: string) => void }) {
  const open = (at: NonNullable<HandedItem['at']>) => (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // a new tab is the browser's
    e.preventDefault();
    onOpen(at.room, at.kind, at.key);
  };
  return (
    <section data-role="hall-handed" aria-label="Records handed over">
      <p className={s.head}><b>{aboutRecords(handed.items.length, handed.roomName)}</b>{handed.filter ? <span>Listed as: {handed.filter}</span> : null}</p>
      <ul className={s.list}>
        {handed.items.map((i) => (
          <li key={i.id}>
            {i.at ? <a href={hrefWithAt({ layer: 'item', ...i.at })} onClick={open(i.at)}>{i.name}</a> : <span>{i.name}</span>}
            {i.gone ? <small>no longer in {handed.roomName}</small> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
