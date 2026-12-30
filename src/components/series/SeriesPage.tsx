'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { apiFetch } from '@/lib/api-utils';
import { FLOOR_PATH, floorHref } from '@/lib/floor/url';
import { pageWrite } from '@/lib/floor/hallWrites';
import type { CanonEntry } from '@/lib/series/canonShape';
import { CARRY_STATES, type CarryState, type EntryCarry } from '@/lib/series/carry';
import { CANON_KINDS, CARRY_ROOM, seriesHref, sourceHref, type CanonProposal, type CanonRow, type SeriesListRead, type SeriesRead, type SeriesWrite, type StandInput } from '@/lib/series/wire';
import { readCanon, seriesApi } from '@/components/series/reads';
import { useSeriesRead } from '@/components/series/useSeriesRead';
import { Timeline } from '@/components/series/Timeline';
import { DriftPanel } from '@/components/series/DriftPanel';
import s from '@/components/series/Series.module.css';

const loadSeriesList = (signal: AbortSignal) => apiFetch<SeriesListRead>('/api/series', { signal, cache: 'no-store' });

export function SeriesIndex() {
  const [retry, setRetry] = useState(0);
  const result = useSeriesRead(loadSeriesList, retry);
  return <main data-floor-theme className={s.page}>
    <Link href={FLOOR_PATH}>← Floor Plan</Link>
    <header className={s.header}><h1>Series</h1></header>
    {!result && <p role="status">Reading series…</p>}
    {result && 'error' in result && <p role="alert">{result.error} <button type="button" onClick={() => setRetry(retry + 1)}>Try again</button></p>}
    {result && 'data' in result && (result.data.series.length
      ? <ul>{result.data.series.map(({ id, title, about }) => <li key={id}><Link href={seriesHref(id)}>{title}</Link>{about && <p>{about}</p>}</li>)}</ul>
      : <p role="status">No series yet. Register the games in Poof, then ask your agent to start a series with <code>poof_status_write</code> and <code>setSeries</code>.</p>)}
  </main>;
}

export function SeriesPage({ id, part, entry }: { id: string; part: string | null; entry: string | null }) {
  const [tab, setTab] = useState<'canon' | 'timeline' | 'drift'>('canon');
  const [retry, setRetry] = useState(0);
  const [saved, setSaved] = useState('');
  const [selected, setSelected] = useState<{ entry: string; game: string }>();
  const load = useCallback((signal: AbortSignal) => apiFetch<SeriesRead>(seriesApi(id), { signal, cache: 'no-store' }), [id]);
  const result = useSeriesRead(load, retry);
  const back = part ? floorHref({ gameId: part, at: { layer: 'room', room: CARRY_ROOM } }) : FLOOR_PATH;
  function refresh(message: string) {
    setSaved(message);
    setRetry((revision) => revision + 1);
  }
  return <main data-floor-theme className={s.page}>
    <Link href={back}>← Floor Plan</Link>
    {saved && <p role="status">{saved}</p>}
    {!result && <p role="status">Opening the series…</p>}
    {result && 'error' in result && <p role="alert">{result.error} <button type="button" onClick={() => setRetry(retry + 1)}>Try again</button></p>}
    {result && 'data' in result && <>
      <header className={s.header}><h1>{result.data.title}</h1>{result.data.about && <p>{result.data.about}</p>}</header>
      <ol className={s.parts} aria-label="Parts in story order">
        {result.data.parts.map(({ game, label, place, known, counts, summary }) => (
          <li key={game}>
            <h2>{known ? <Link href={floorHref({ gameId: game, at: { layer: 'plan' } })}>{label}</Link> : label}</h2>
            <p>{place === 'main' ? 'Main story' : place === 'side' ? 'Side story' : 'Another telling'}{!known && ' · Game unavailable'}</p>
            <p>{counts.kept} kept, {counts.changed} changed, {counts['left out']} left out.</p>
            {(['against', 'not said'] as const).map((state) => {
              const examples = summary?.[state] ?? [];
              const more = counts[state] - examples.length;
              return <div key={state}>
                <p><strong>{counts[state]} {state}</strong></p>
                {examples.map(({ entry: entryId, says, what }) => <p key={entryId}>{says}{what && <> {what}</>}</p>)}
                {more > 0 && <p>{more} more {state}.</p>}
              </div>;
            })}
          </li>
        ))}
      </ol>
      {!!result.data.proposals?.length && <section aria-label="Canon proposals">
        <h2>Canon proposals</h2>
        {result.data.proposals.map((proposal) => <ProposalDecision key={proposal.id} id={id} proposal={proposal}
          game={result.data.parts.find((candidate) => candidate.known)?.game ?? result.data.parts[0].game}
          onDecided={refresh} />)}
      </section>}
      <nav className={s.controls} aria-label="Series views">
        <button type="button" aria-pressed={tab === 'canon'} onClick={() => setTab('canon')}>Canon</button>
        <button type="button" aria-pressed={tab === 'timeline'} onClick={() => setTab('timeline')}>One world, in order</button>
        <button type="button" aria-pressed={tab === 'drift'} onClick={() => setTab('drift')}>Drift</button>
      </nav>
      {tab === 'canon' && <CanonTable series={result.data} initialPart={selected?.game ?? part} initialEntry={selected?.entry ?? entry}
        onSaved={() => refresh('Canon saved.')} />}
      {tab === 'timeline' && <Timeline series={result.data} onOpen={(entryId, game) => {
        setSelected({ entry: entryId, game });
        setTab('canon');
      }} />}
      {tab === 'drift' && <DriftPanel id={id} />}
    </>}
  </main>;
}

const PROPOSAL_TITLES = { setCanon: 'Write canon', removeCanon: 'Remove canon', carry: 'Change a stand', setSeries: 'Change series membership' };

function ProposalDecision({ id, game, proposal, onDecided }: {
  id: string; game: string; proposal: CanonProposal; onDecided: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current: Record<string, unknown> = { ...proposal.current };
  const proposed: Record<string, unknown> = { ...proposal.proposed };
  const fields = [...new Set([...Object.keys(current), ...Object.keys(proposed)])];
  const show = (value: unknown) => value === undefined ? '—' : typeof value === 'string' ? value : JSON.stringify(value, null, 2);

  async function decide(op: 'acceptCanon' | 'declineCanon') {
    setBusy(true);
    setError('');
    const body: SeriesWrite = { op, proposalId: proposal.id, owner: true };
    const result = await pageWrite(game, `${seriesApi(id)}/write`, 'POST', JSON.stringify(body));
    setBusy(false);
    if (result.ok) onDecided(op === 'acceptCanon' ? 'Proposal accepted.' : 'Proposal declined.');
    else setError(result.error);
  }

  return <article className={s.proposal}>
    <h3>{PROPOSAL_TITLES[proposal.kind]}</h3>
    <div className={s.scroll} tabIndex={0} role="region" aria-label="Proposal comparison">
      <table className={s.matrix}>
        <thead><tr><th scope="col">Field</th><th scope="col">Current</th><th scope="col">Proposed</th></tr></thead>
        <tbody>{fields.map((field) => <tr key={field}>
          <th scope="row">{field}</th><td><pre>{show(current[field])}</pre></td><td><pre>{show(proposed[field])}</pre></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className={s.controls}>
      <button type="button" disabled={busy} onClick={() => void decide('acceptCanon')}>Accept proposal</button>
      <button type="button" disabled={busy} onClick={() => void decide('declineCanon')}>Decline proposal</button>
    </div>
    {busy && <p role="status">Saving decision…</p>}
    {error && <p role="alert">{error}</p>}
  </article>;
}

function CanonTable({ series, initialPart, initialEntry, onSaved }: {
  series: SeriesRead; initialPart: string | null; initialEntry: string | null; onSaved: () => void;
}) {
  const { id, parts } = series;
  const [entry, setEntry] = useState(initialEntry);
  const [part, setPart] = useState(parts.find((p) => p.game === initialPart)?.game ?? '');
  const [state, setState] = useState<CarryState | ''>('');
  const [kind, setKind] = useState<CanonEntry['kind'] | ''>('');
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [mark, setMark] = useState(() => initialEntry && initialPart ? { entry: initialEntry, game: initialPart } : undefined);
  const load = useCallback((signal: AbortSignal) => readCanon(
    id, entry ? { entry } : { part: part || undefined, state: state || undefined, kind: kind || undefined, offset }, signal,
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
                  {selected && <MarkDetail id={id} row={row} game={p.game} carry={carry} onSaved={onSaved} />}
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

function MarkDetail({ id, row, game, carry, onSaved }: {
  id: string; row: CanonRow; game: string; carry?: EntryCarry; onSaved: () => void;
}) {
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
    {(!carry || carry.state !== 'not expected') && <CanonEditor id={id} row={row} game={game} carry={carry} onSaved={onSaved} />}
  </div>;
}

function CanonEditor({ id, row, game, carry, onSaved }: {
  id: string; row: CanonRow; game: string; carry?: EntryCarry; onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { carry: _stands, ...entry } = row;
  const { by: _by, at: _at, confirmed: _confirmed, ...stand } = carry?.stand ?? {};
  const draft = carry ? { entry: row.id, game, state: 'changed', says: carry.says, why: '', ...stand } : entry;

  async function save(body: SeriesWrite) {
    setBusy(true);
    setError('');
    const result = await pageWrite(game, `${seriesApi(id)}/write`, 'POST', JSON.stringify({ ...body, owner: true }));
    setBusy(false);
    if (result.ok) onSaved();
    else setError(result.error);
  }

  function saveDraft(text: string) {
    try {
      const value = JSON.parse(text);
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Enter a JSON object.');
      void save(carry ? { op: 'carry', stands: [{ ...value as StandInput, entry: row.id, game }] }
        : { op: 'setCanon', entries: [{ ...value as CanonEntry, id: row.id }] });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Enter a JSON object.');
    }
  }

  return <details>
    <summary>{carry ? 'Edit this stand' : 'Edit canon'}</summary>
    <form onSubmit={(event) => {
      event.preventDefault();
      saveDraft(String(new FormData(event.currentTarget).get('draft')));
    }}>
      <label>{carry ? 'Stand (JSON)' : 'Canon entry (JSON)'}
        <textarea name="draft" rows={8} required defaultValue={JSON.stringify(draft, null, 2)} disabled={busy} />
      </label>
      <button disabled={busy}>Save {carry ? 'stand' : 'canon'}</button>
    </form>
    {!carry && <form onSubmit={(event) => {
      event.preventDefault();
      const reason = String(new FormData(event.currentTarget).get('reason'));
      void save({ op: 'removeCanon', ids: [row.id], reason });
    }}>
      <label>Reason for removal <input name="reason" required maxLength={4000} disabled={busy} /></label>
      <button disabled={busy}>Remove canon entry</button>
    </form>}
    {busy && <p role="status">Saving…</p>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
