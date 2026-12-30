'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import type { CanonRow, SeriesRead } from '@/lib/series/wire';
import { seriesHref } from '@/lib/series/wire';
import { readCanonRows } from '@/components/series/reads';
import { useSeriesRead } from '@/components/series/useSeriesRead';
import s from '@/components/series/Series.module.css';

const EVENTS_PER_PAGE = 100;

function eventsInOrder(parts: SeriesRead['parts'], rows: readonly CanonRow[]) {
  const starts = new Map<string, CanonRow[]>();
  const changes = new Map<string, { event: CanonRow; before: string; says: string; why?: string }[]>();
  for (const event of rows) {
    const samePart = starts.get(event.since) ?? [];
    samePart.push(event);
    starts.set(event.since, samePart);
    let before = event.says;
    for (const { game } of parts) {
      const carry = event.carry[game];
      if (carry?.state !== 'changed') continue;
      const inPart = changes.get(game) ?? [];
      inPart.push({ event, before, says: carry.says, why: carry.stand?.why });
      before = carry.says;
      changes.set(game, inPart);
    }
  }
  return parts.flatMap(({ game, label }) => [
    ...(starts.get(game) ?? []).map((event) => ({ event, game, label, change: undefined })),
    ...(changes.get(game) ?? []).map(({ event, ...change }) => ({ event, game, label, change })),
  ]);
}

export function Timeline({ series }: { series: SeriesRead }) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const load = useCallback(async (signal: AbortSignal) =>
    eventsInOrder(series.parts, await readCanonRows(series.id, { kind: 'event' }, signal)), [series]);
  const result = useSeriesRead(load, revision);
  if (!result) return <p role="status">Reading the world’s events…</p>;
  if ('error' in result) return <p role="alert">{result.error} <button type="button" onClick={() => setRevision(revision + 1)}>Try again</button></p>;
  const events = result.data;
  if (!events.length) return <p role="status">No canon events have been recorded.</p>;
  const labels = new Map(series.parts.map((part) => [part.game, part.label]));
  return <section aria-label="One world, in order">
    <ol className={s.timeline} start={offset + 1}>
      {events.slice(offset, offset + EVENTS_PER_PAGE).map(({ event, game, label, change }) => <li key={`${game}/${event.id}/${Boolean(change)}`}>
        <p><small>{label}{change && ' · Changed'}</small></p>
        <Link prefetch={false} href={seriesHref(series.id, { entry: event.id })}>{change?.says ?? event.says}</Link>
        {change ? <p>{change.before}{change.why && ` · ${change.why}`}</p> : <>
          {event.until && <p>Holds through {labels.get(event.until) ?? event.until}.</p>}
          {event.outcomes && <ul>{event.outcomes.map(({ id, says }) =>
            <li key={id}>{says}{event.stands === 'all' || event.stands === id ? ' (stands)' : ''}</li>)}</ul>}
        </>}
      </li>)}
    </ol>
    <div className={s.controls}>
      <button type="button" disabled={!offset} onClick={() => setOffset(offset - EVENTS_PER_PAGE)}>Previous events</button>
      <span aria-live="polite">{offset + 1}–{Math.min(events.length, offset + EVENTS_PER_PAGE)} of {events.length}</span>
      <button type="button" disabled={offset + EVENTS_PER_PAGE >= events.length} onClick={() => setOffset(offset + EVENTS_PER_PAGE)}>Next events</button>
    </div>
  </section>;
}
