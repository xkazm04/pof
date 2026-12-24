/**
 * What is open on a record, in words, and how a hand-over is named. Client-safe: the composer and the store say it the
 * same way (`docs/architecture/dispatch.md`, "Records handed over").
 */
import { drawnIn } from '@/lib/floor/mergedRooms';
import { floorHref, partQuery, STEP_PARAM } from '@/lib/floor/url';
import type { Facet, Row } from '@/lib/floor/types';

const OPEN_WORD: Readonly<Record<string, string>> = {
  missing: 'not started', partial: 'started', reported: 'reported done, not proven', unknown: 'not reported',
};

/** The only thing open on a damaged record: how far it is can not be said. */
export const DAMAGED_OPEN = 'This record can not be read';

/** One line for each column that is not done; a column that does not apply is not open. */
export function openOn(row: Pick<Row, 'coverage'> & { unreadable?: unknown }, facets: readonly Pick<Facet, 'key' | 'label'>[]): string[] {
  if (row.unreadable === true) return [DAMAGED_OPEN];
  return facets.flatMap((f) => {
    const word = OPEN_WORD[row.coverage[f.key] ?? 'unknown'];
    return word ? [`${f.label.slice(0, 120)}: ${word}`] : [];
  }).slice(0, 24);
}

export const recordCount = (n: number): string => `${n} ${n === 1 ? 'record' : 'records'}`;

/** What follows a record's address when a thought is about a step or a part of it. */
export function insideRecord(step?: { slug: string }, part?: { type: string; id: string }): string {
  return `${step ? `&${STEP_PARAM}=${step.slug}` : ''}${part ? `&${partQuery(`${part.type}:${part.id}`)}` : ''}`;
}

/** The address of a record's page on the Floor Plan, at its step and part when named. Relative to Poof. */
export function recordPageHref(gameId: string, room: string, page: { kind: string; key: string }, step?: { slug: string }, part?: { type: string; id: string }): string {
  return `${floorHref({ gameId, at: { layer: 'item', room: drawnIn(room), kind: page.kind, key: page.key } })}${insideRecord(step, part)}`;
}

/** "40 records from Props". */
export const aboutRecords = (n: number, roomName: string): string => `${recordCount(n)} from ${roomName}`;
