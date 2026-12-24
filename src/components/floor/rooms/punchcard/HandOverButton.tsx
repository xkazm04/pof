'use client';

/**
 * "Hand 40 to an agent": every record the list's search, filters and coverage choice keep, not only the page on screen,
 * goes into the composer (`thoughts/thoughtMemory`). Not drawn on staged data or when the list is empty.
 */
import { openOn, recordCount } from '@/lib/dispatch/recordOpen';
import type { FloorL1 } from '@/lib/floor/types';
import { thoughtMemory, useThoughtMemory } from '../../thoughts/thoughtMemory';
import type { Entry } from '../model/catalog';
import { fmt } from '../model/text';
import c from './controls.module.css';

export function HandOverButton({ collection, entries, filter }: { collection: FloorL1; entries: readonly Entry[]; filter: string }) {
  const { canHand } = useThoughtMemory(collection.gameId);
  if (!canHand || collection.synthetic || !entries.length) return null;
  const hand = () => thoughtMemory.handOver(collection.gameId, {
    room: collection.node, roomName: collection.title,
    ...(filter ? { filter: filter.length > 300 ? `${filter.slice(0, 297)}...` : filter } : {}),
    items: entries.map((d) => ({ id: d.id, name: d.name, open: openOn(d.row, collection.facets) })),
  });
  return (
    <button type="button" className={`${c.quiet} ${c.hand}`} data-role="l1-hand" aria-label={`Hand ${recordCount(entries.length)} to an agent`} onClick={hand}>
      {`Hand ${fmt(entries.length)}`}<span className={c.handTail}> to an agent</span>
    </button>
  );
}
