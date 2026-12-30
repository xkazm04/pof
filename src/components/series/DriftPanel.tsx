'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { apiFetch } from '@/lib/api-utils';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import type { DriftChange, RecordDrift, SeriesDrift } from '@/lib/series/takeOver';
import { sourceHref } from '@/components/series/links';
import { seriesApi } from '@/components/series/reads';
import { useSeriesRead } from '@/components/series/useSeriesRead';
import s from '@/components/series/Series.module.css';

const words = (value: unknown) => value === undefined ? 'Absent' : typeof value === 'string' ? value : JSON.stringify(value, null, 2);

export function DriftPanel({ id }: { id: string }) {
  const [revision, setRevision] = useState(0);
  const load = useCallback((signal: AbortSignal) => apiFetch<SeriesDrift>(`${seriesApi(id)}/drift`, {
    signal, cache: 'no-store',
  }), [id]);
  const result = useSeriesRead(load, revision);
  if (!result) return <p role="status">Checking records for drift…</p>;
  if ('error' in result) return <p role="alert">{result.error} <button type="button" onClick={() => setRevision(revision + 1)}>Try again</button></p>;
  if (!result.data.drift.length) return <p role="status">No records have drifted from their originals.</p>;
  return <section aria-label="Drift from original records" className={s.drift}>
    <button type="button" onClick={() => setRevision((n) => n + 1)}>Refresh drift</button>
    {result.data.drift.map((record) => <details key={JSON.stringify([record.game, record.collection, record.id])}>
      <summary>{record.id} · {record.collection} · {record.game}</summary>
      <p><Link prefetch={false} href={sourceHref(id, record.game, `record:${record.collection}/${record.id}`)}>Open this record</Link>
        {' · '}<Link prefetch={false} href={sourceHref(id, record.origin.game, `record:${record.origin.collection}/${record.origin.id}`)}>Open the original in {record.origin.game}</Link></p>
      {record.missing && <p>The original record is unavailable.</p>}
      {record.changes.map((change) => <DriftField key={`${record.sourceAt}:${change.field}`} record={record} change={change}
        onSettled={() => setRevision((n) => n + 1)} />)}
    </details>)}
  </section>;
}

function DriftField({ record, change, onSettled }: { record: RecordDrift; change: DriftChange; onSettled: () => void }) {
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { field } = change;
  async function settle(action: 'take' | 'keep') {
    setBusy(true);
    setError('');
    try {
      const base = `/api/games/${encodeURIComponent(record.game)}/status`;
      const { token } = await apiFetch<{ token: string }>(base + '/gate');
      await apiFetch(base + '/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [STATUS_GATE_HEADER]: token },
        body: JSON.stringify({
          op: 'settleDrift', collection: record.collection, id: record.id, field, sourceAt: record.sourceAt,
          action, ...(action === 'keep' ? { why: why.trim() } : {}), by: 'owner',
        }),
      });
      onSettled();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
    } finally { setBusy(false); }
  }
  return <section className={s.driftField} aria-label={field}>
    <h3>{field}</h3>
    <dl className={s.values}>
      <div><dt>Original when carried over</dt><dd><pre>{words(change.before)}</pre></dd></div>
      <div><dt>Original now</dt><dd><pre>{words(change.source)}</pre></dd></div>
      <div><dt>This part now</dt><dd><pre>{words(change.local)}</pre></dd></div>
    </dl>
    {record.sourceAt && <div className={s.controls}>
      <button type="button" disabled={busy} onClick={() => void settle('take')}>Take the new {field}</button>
      <label>Reason to keep {field} <input value={why} maxLength={400} onChange={(e) => setWhy(e.target.value)} disabled={busy} /></label>
      <button type="button" disabled={busy || !why.trim()} onClick={() => void settle('keep')}>Keep this part’s {field}</button>
    </div>}
    {busy && <p role="status">Saving…</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
