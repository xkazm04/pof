'use client';

/**
 * The records a thought was handed, on its page in the Hall: how many, from which room, and each with a link to its
 * page (at its step, when the thought is about one). A record that is gone since is named and not linked. One record
 * is one line, not a list of one.
 */
import type { MouseEvent } from 'react';
import type { HandedItem, HandedView } from '@/lib/dispatch/handedView';
import { aboutRecords } from '@/lib/dispatch/recordOpen';
import { withStep } from '@/lib/floor/url';
import { hrefWithAt, NAV_EVENT } from '../shell/route';
import s from './Handed.module.css';

export function HandedList({ handed, onOpen }: { handed: HandedView; onOpen: (room: string, kind: string, key: string) => void }) {
  const open = (at: NonNullable<HandedItem['at']>, step?: HandedItem['step']) => (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // a new tab is the browser's
    e.preventDefault();
    onOpen(at.room, at.kind, at.key);
    // Opening a record drops any step of the address; this one is put back on it.
    if (!step) return;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${withStep(window.location.search, step.slug)}${window.location.hash}`);
    window.dispatchEvent(new Event(NAV_EVENT));
  };
  const line = (i: HandedItem) => (
    <>
      {i.at ? <a href={`${hrefWithAt({ layer: 'item', ...i.at })}${i.step ? `&step=${i.step.slug}` : ''}`} onClick={open(i.at, i.step)}>{i.name}</a> : <span>{i.name}</span>}
      {i.step ? <small>step: {i.step.name}</small> : null}
      {i.gone ? <small>no longer in {handed.roomName}</small> : null}
    </>
  );
  return (
    <section data-role="hall-handed" aria-label="Records handed over">
      <p className={s.head}><b>{aboutRecords(handed.items.length, handed.roomName)}</b>{handed.filter ? <span>Listed as: {handed.filter}</span> : null}</p>
      {handed.items.length === 1 ? <p className={s.one}>{line(handed.items[0])}</p> : (
        <ul className={s.list}>{handed.items.map((i) => <li key={i.id}>{line(i)}</li>)}</ul>
      )}
    </section>
  );
}
