'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { apiFetch } from '@/lib/api-utils';
import { FLOOR_PATH, floorHref } from '@/lib/floor/url';
import { CANON_KINDS, type CanonEntry } from '@/lib/series/canonShape';
import { CARRY_STATES, type CarryState, type EntryCarry } from '@/lib/series/carry';
import type { CanonRow, SeriesRead } from '@/lib/series/wire';
import { CARRY_ROOM, sourceHref } from '@/components/series/links';
import { findCanonEntry, readCanon, seriesApi } from '@/components/series/reads';
import { useSeriesRead } from '@/components/series/useSeriesRead';
import { Timeline } from '@/components/series/Timeline';
import { DriftPanel } from '@/components/series/DriftPanel';
import s from '@/components/series/Series.module.css';

export function SeriesPage({ id, part, entry }: { id: string; part: string | null; entry: string | null }) {
  const [tab, setTab] = useState<'canon' | 'timeline' | 'drift'>('canon');
  const [retry, setRetry] = useState(0);
  const load = useCallback((signal: AbortSignal) => apiFetch<SeriesRead>(seriesApi(id), { signal, cache: 'no-store' }), [id]);
  const result = useSeriesRead(load, retry);
  const back = part ? floorHref({ gameId: part, at: { layer: 'room', room: CARRY_ROOM } }) : FLOOR_PATH;
  return <main data-floor-theme className={s.page}>
    <Link href={back}>← Floor Plan</Link>
    {!result && <p role="status">Opening the series…</p>}
    {result && 'error' in result && <p role="alert">{result.error} <button type="button" onClick={() => setRetry(retry + 1)}>Try again</button></p>}
    {result && 'data' in result && <>
      <header className={s.header}><h1>{result.data.title}</h1>{result.data.about && <p>{result.data.about}</p>}</header>
      <ol className={s.parts} aria-label="Parts in story order">
        {result.data.parts.map(({ game, label, place, known, counts }) => (
          <li key={game}>
            <h2>{known ? <Link href={floorHref({ gameId: game, at: { layer: 'plan' } })}>{label}</Link> : label}</h2>
            <p>{place === 'main' ? 'Main story' : place === 'side' ? 'Side story' : 'Another telling'}{!known && ' · Game unavailable'}</p>
            <p>{counts.kept} kept, {counts.changed} changed, {counts.against} against, {counts['not said']} not said.</p>
          </li>
        ))}
      </ol>
      <nav className={s.controls} aria-label="Series views">
        <button type="button" aria-pressed={tab === 'canon'} onClick={() => setTab('canon')}>Canon</button>
        <button type="button" aria-pressed={tab === 'timeline'} onClick={() => setTab('timeline')}>One world, in order</button>
        <button type="button" aria-pressed={tab === 'drift'} onClick={() => setTab('drift')}>Drift</button>
      </nav>
      {tab === 'canon' && <CanonTable series={result.data} initialPart={part} initialEntry={entry} />}
      {tab === 'timeline' && <Timeline series={result.data} />}
      {tab === 'drift' && <DriftPanel id={id} />}
    </>}
  </main>;
}

function CanonTable({ series, initialPart, initialEntry }: { series: SeriesRead; initialPart: string | null; initialEntry: string | null }) {
  const { id, parts } = series;
  const [entry, setEntry] = useState(initialEntry);
  const [part, setPart] = useState(parts.find((p) => p.game === initialPart)?.game ?? '');
  const [state, setState] = useState<CarryState | ''>('');
  const [kind, setKind] = useState<CanonEntry['kind'] | ''>('');
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [mark, setMark] = useState<{ entry: string; game: string }>();
  const load = useCallback((signal: AbortSignal) => entry ? findCanonEntry(id, entry, signal) : readCanon(
    id, { part: part || undefined, state: state || undefined, kind: kind || undefined, offset }, signal,
  ), [id, entry, part, state, kind, offset]);
  const result = useSeriesRead(load, retry);
  const visible = part && !entry ? parts.filter((p) => p.game === part) : parts;
  function reset() { setEntry(null); setOffset(0); setMark(undefined); }
  return <section aria-label="Series canon">
    <div className={s.controls}>
      <label>Part <select value={part} onChange={(e) => { setPart(e.target.value); setState(''); reset(); }}>
        <option value="">All parts</option>
        {parts.map((p) => <option key={p.game} value={p.game}>{p.label}</option>)}
      </select></label>
      <label>State <select value={state} onChange={(e) => { setState(e.target.value as CarryState | ''); reset(); }}>
        <option value="">All states</option>
        {CARRY_STATES.map((word) => <option key={word}>{word}</option>)}
      </select></label>
      <label>Kind <select value={kind} onChange={(e) => { setKind(e.target.value as CanonEntry['kind'] | ''); reset(); }}>
        <option value="">All kinds</option>
        {CANON_KINDS.map((word) => <option key={word}>{word}</option>)}
      </select></label>
      {entry && <button type="button" onClick={reset}>Show all canon</button>}
    </div>
    {!result && <p role="status">Reading canon…</p>}
    {result && 'error' in result && <p role="alert">{result.error} <button type="button" onClick={() => setRetry(retry + 1)}>Try again</button></p>}
    {result && 'data' in result && (result.data.entries.length ? <>
      <div className={s.scroll} tabIndex={0} role="region" aria-label="Canon across parts">
        <table className={s.matrix}>
          <thead><tr><th scope="col">Canon entry</th>{visible.map((p) => <th scope="col" key={p.game}>{p.label}</th>)}</tr></thead>
          <tbody>{result.data.entries.map((row) => (
            <tr key={row.id}>
              <th scope="row"><small>{row.kind} · {row.weight}</small><div>{row.says}</div></th>
              {visible.map((p) => {
                const carry = row.carry[p.game];
                const selected = row.id === mark?.entry && p.game === mark.game;
                const word = carry?.state ?? (row.from.game === p.game ? 'Source' : undefined);
                return <td key={p.game}>{word ? <>
                  <button type="button" className={s.mark} data-state={word} aria-expanded={selected}
                    aria-label={`${word}, ${p.label}, ${row.says}`}
                    onClick={() => setMark(selected ? undefined : { entry: row.id, game: p.game })}>{word}</button>
                  {selected && <MarkDetail id={id} row={row} game={p.game} carry={carry} />}
                </> : <span aria-label="Outside this entry’s span">—</span>}</td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
      {!entry && <div className={s.controls} aria-label="Canon pages">
        <button type="button" disabled={!offset} onClick={() => { setMark(undefined); setOffset(Math.max(0, offset - 200)); }}>Previous</button>
        <span aria-live="polite">{result.data.offset + 1}–{result.data.offset + result.data.entries.length} of {result.data.total}</span>
        <button type="button" disabled={result.data.nextOffset === null} onClick={() => { setMark(undefined); setOffset(result.data.nextOffset ?? 0); }}>Next</button>
      </div>}
    </> : <p role="status">{entry ? 'This canon entry is unavailable.' : 'No canon entries match.'}</p>)}
  </section>;
}

function MarkDetail({ id, row, game, carry }: { id: string; row: CanonRow; game: string; carry?: EntryCarry }) {
  const stand = carry?.stand;
  return <div className={s.detail}>
    <p>{carry?.says ?? row.says}</p>
    {!carry && <blockquote>{row.quote}</blockquote>}
    {carry?.what && <p>{carry.what}</p>}
    {stand?.why && <p>{stand.why}</p>}
    {row.outcomes && <ul>{row.outcomes.map((outcome) => <li key={outcome.id}>
      {outcome.says}{row.stands === 'all' || row.stands === outcome.id ? ' (stands)' : ''}
      {stand?.outcomes?.[outcome.id] && <p>{stand.outcomes[outcome.id]}</p>}
    </li>)}</ul>}
    {stand?.node && <Link prefetch={false} href={sourceHref(id, game, stand.node)}>Open the evidence</Link>}
    {(!stand?.node || row.from.game !== game) && <Link prefetch={false} href={sourceHref(id, row.from.game, row.from.node)}>Open the canon source</Link>}
  </div>;
}
