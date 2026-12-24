'use client';

/**
 * The records a thought was handed, on its page in the Hall: how many, from which room, and each with a link to its
 * page (at its step and part, when the thought is about one). A record that is gone since is named and not linked. One record
 * is one line, not a list of one.
 */
import type { MouseEvent } from 'react';
import type { HandedItem, HandedView } from '@/lib/dispatch/handedView';
import { aboutRecords, insideRecord } from '@/lib/dispatch/recordOpen';
import { loreTitle, parseLoreKey } from '@/lib/floor/loreEntry';
import { withPart, withStep } from '@/lib/floor/url';
import { hrefWithAt, NAV_EVENT } from '../shell/route';
import s from './Handed.module.css';

export function HandedList({ handed, onOpen }: { handed: HandedView; onOpen: (room: string, kind: string, key: string) => void }) {
  const open = (at: NonNullable<HandedItem['at']>, { step, part }: HandedItem) => (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // a new tab is the browser's
    e.preventDefault();
    onOpen(at.room, at.kind, at.key);
    // Opening a record drops any step and part of the address; these are put back on it.
    if (!step && !part) return;
    let search = window.location.search;
    if (step) search = withStep(search, step.slug);
    if (part) search = withPart(search, `${part.type}:${part.id}`);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${search}${window.location.hash}`);
    window.dispatchEvent(new Event(NAV_EVENT));
  };
  const named = (i: HandedItem) => (handed.lore ? loreTitle(i.id, i.name) : i.name);
  /** A hole that is not in the lore any more was closed: that is what was wanted, not a fault. */
  const gone = (i: HandedItem) => (!handed.lore ? `no longer in ${handed.roomName}`
    : parseLoreKey(i.id)?.type === 'hole' ? 'closed: no longer a hole in the lore' : 'no longer in the lore');
  const line = (i: HandedItem) => (
    <>
      {i.at ? <a href={`${hrefWithAt({ layer: 'item', ...i.at })}${insideRecord(i.step, i.part)}`} onClick={open(i.at, i)}>{named(i)}</a> : <span>{named(i)}</span>}
      {handed.lore && i.open.length ? <small>when sent: {i.open.join(' \u00B7 ')}</small> : null}
      {i.part ? <small>{i.part.name}</small> : null}
      {i.step ? <small>step: {i.step.name}</small> : null}
      {i.gone ? <small>{gone(i)}</small> : null}
    </>
  );
  return (
    <section data-role="hall-handed" aria-label="Records handed over">
      <p className={s.head}><b>{handed.lore ? 'From the lore' : aboutRecords(handed.items.length, handed.roomName)}</b>{handed.filter ? <span>Listed as: {handed.filter}</span> : null}</p>
      {handed.items.length === 1 ? <p className={s.one}>{line(handed.items[0])}</p> : (
        <ul className={s.list}>{handed.items.map((i) => <li key={i.id}>{line(i)}</li>)}</ul>
      )}
    </section>
  );
}
