'use client';

import { useCallback, useState } from 'react';
import { apiFetch } from '@/lib/api-utils';
import type { SeriesRead, TimelineRead } from '@/lib/series/wire';
import { seriesApi } from '@/components/series/reads';
import { useSeriesRead } from '@/components/series/useSeriesRead';
import s from '@/components/series/Series.module.css';

const EVENTS_PER_PAGE = 100;

export function Timeline({ series, onOpen }: { series: SeriesRead; onOpen: (entry: string, game: string) => void }) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const load = useCallback((signal: AbortSignal) =>
    apiFetch<TimelineRead>(`${seriesApi(series.id)}/canon?view=timeline&offset=${offset}`, { signal }), [series.id, offset]);
  const result = useSeriesRead(load, revision);
  if (!result) return <p role="status">Reading the world’s events…</p>;
  if ('error' in result) return <p role="alert">{result.error} <button type="button" onClick={() => setRevision(revision + 1)}>Try again</button></p>;
  const { items, total, nextOffset } = result.data;
  if (!items.length && !offset) return <p role="status">No canon events have been recorded.</p>;
  const labels = new Map(series.parts.map((part) => [part.game, part.label]));
  return <section aria-label="One world, in order">
    <ol className={s.timeline} start={offset + 1}>
      {items.map(({ event, game, change }) => <li key={`${game}/${event.id}/${Boolean(change)}`}>
        <p><small>{labels.get(game)}{change && ' · Changed'}</small></p>
        <button type="button" onClick={() => onOpen(event.id, change ? game : event.from.game)}>{change?.says ?? event.says}</button>
        {change ? <p>{change.before}{change.why && ` · ${change.why}`}</p> : <>
          {event.until && <p>Holds through {labels.get(event.until) ?? event.until}.</p>}
          {event.outcomes && <ul>{event.outcomes.map(({ id, says }) =>
            <li key={id}>{says}{event.stands === 'all' || event.stands === id ? ' (stands)' : ''}</li>)}</ul>}
        </>}
      </li>)}
    </ol>
    <div className={s.controls}>
      <button type="button" disabled={!offset} onClick={() => setOffset(offset - EVENTS_PER_PAGE)}>Previous events</button>
      <span aria-live="polite">{items.length ? `${offset + 1}–${offset + items.length} of ${total}` : 'No events on this page'}</span>
      <button type="button" disabled={nextOffset === null} onClick={() => { if (nextOffset !== null) setOffset(nextOffset); }}>Next events</button>
    </div>
  </section>;
}
