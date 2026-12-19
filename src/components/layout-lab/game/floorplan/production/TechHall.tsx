'use client';

/**
 * The Tech hall: a dashboard of the indicators the agent measures (`recordMetric`), by kind: the stack (versions, as
 * one line of chips), performance, build size and tests (tiles: the value large, the target and whether it is met,
 * the change since the last measure and a sparkline of the history). When an indicator of a kind was measured on
 * more than one device, the kind is laid out as a table, one column per device. Shipping is not here: it lives in Vision.
 * A tile opens where the number comes from and its history in the third layer.
 */
import { useState } from 'react';
import { METRIC_KIND_LABEL, type Production } from '@pof-std/contracts';
import { metricText, sinceWords, techOf, type MetricShelf, type MetricView } from '../productionModel';
import { FpModal } from './FpModal';

export const VERDICT_WORD = { met: 'meets target', near: 'just misses target', missed: 'misses target', none: '' } as const;

export function Spark({ series, w = 90, h = 22 }: { series: number[]; w?: number; h?: number }) {
  if (series.length < 2) return null;
  const lo = Math.min(...series); const hi = Math.max(...series); const span = hi - lo || 1;
  const pts = series.map((v, i) => `${((i / (series.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - lo) / span) * (h - 4)).toFixed(1)}`).join(' ');
  return <svg className="fp-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden><polyline points={pts} /></svg>;
}

const deltaText = (v: MetricView) => {
  if (v.delta === undefined || v.delta === 0) return '';
  const d = Number(v.delta.toFixed(Math.abs(v.delta) % 1 ? 1 : 0));
  return `${d > 0 ? '+' : ''}${d.toLocaleString('en-US')}`;
};

function Tile({ v, asOf, onOpen }: { v: MetricView; asOf: string; onOpen: () => void }) {
  const { m } = v;
  const target = m.target !== undefined ? `target ${m.better === 'lower' ? '≤' : '≥'} ${m.target}${m.unit ? ` ${m.unit}` : ''}` : '';
  return (
    <li className="fp-metric" data-v={v.verdict}>
      <button type="button" className="fp-metric-hit focus-ring" onClick={onOpen}
        aria-label={`${m.label}${m.device ? ` on ${m.device}` : ''}: ${metricText(m)}${v.verdict !== 'none' ? `, ${VERDICT_WORD[v.verdict]}` : ''}. Open.`}>
        <span className="fp-metric-label">{m.label}{m.device && <span>{m.device}</span>}</span>
        <span className="fp-metric-value"><b>{metricText(m)}</b>{deltaText(v) && <span className="fp-metric-delta">{deltaText(v)}</span>}</span>
        <span className="fp-metric-foot">
          {v.verdict !== 'none' && <i className="fp-metric-mark" aria-hidden />}
          <span>{target || sinceWords(m.at, asOf)}</span>
          <Spark series={v.series} />
        </span>
      </button>
    </li>
  );
}

function DeviceTable({ s, onOpen }: { s: MetricShelf; onOpen: (v: MetricView) => void }) {
  const labels = [...new Set(s.views.map((v) => v.m.label))];
  return (
    <table className="fp-devtable">
      <thead><tr><th scope="col">Indicator</th>{s.devices.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
      <tbody>
        {labels.map((l) => (
          <tr key={l}>
            <th scope="row">{l}</th>
            {s.devices.map((d) => {
              const v = s.views.find((x) => x.m.label === l && x.m.device === d);
              return <td key={d} data-v={v?.verdict}>{v ? <button type="button" className="focus-ring" onClick={() => onOpen(v)}>{metricText(v.m)}</button> : '—'}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A table pays only when one indicator was measured on more than one device; else tiles name their device. */
function sharedAcrossDevices(s: MetricShelf): boolean {
  const seen = new Map<string, Set<string>>();
  for (const v of s.views) if (v.m.device) seen.set(v.m.label, (seen.get(v.m.label) ?? new Set()).add(v.m.device));
  return [...seen.values()].some((d) => d.size > 1);
}

export function TechHall({ p, asOf }: { p: Production | undefined; asOf: string }) {
  const [open, setOpen] = useState<MetricView | null>(null);
  const shelves = techOf(p);
  if (!shelves.length) {
    return <p className="fp-not-drawn" data-testid="fp-tech-empty">No indicator is measured yet: Claude Code records each one (engine version, frame rate, build size, tests) with recordMetric.</p>;
  }
  return (
    <div className="fp-techhall" data-testid="fp-tech-hall">
      {shelves.map((s) => (
        <section key={s.kind} className="fp-techsec" aria-label={METRIC_KIND_LABEL[s.kind]} data-kind={s.kind}>
          <h4 className="fp-side-h">{METRIC_KIND_LABEL[s.kind]}</h4>
          {s.kind === 'stack' ? (
            <ul className="fp-stack">
              {s.views.map((v) => (
                <li key={v.m.id}><button type="button" className="focus-ring" onClick={() => setOpen(v)}><span>{v.m.label}</span><b>{metricText(v.m)}</b></button></li>
              ))}
            </ul>
          ) : sharedAcrossDevices(s) ? <DeviceTable s={s} onOpen={setOpen} />
            : <ul className="fp-metrics">{s.views.map((v) => <Tile key={v.m.id} v={v} asOf={asOf} onOpen={() => setOpen(v)} />)}</ul>}
        </section>
      ))}
      {open && (
        <FpModal open onClose={() => setOpen(null)} title={`${open.m.label}${open.m.device ? ` · ${open.m.device}` : ''}`}>
          <dl className="fp-runmodal">
            <dt>Value</dt><dd>{metricText(open.m)}{open.verdict !== 'none' ? ` (${VERDICT_WORD[open.verdict]})` : ''}</dd>
            {open.m.target !== undefined && <><dt>Target</dt><dd>{open.m.better === 'lower' ? 'at most' : 'at least'} {open.m.target}{open.m.unit ? ` ${open.m.unit}` : ''}</dd></>}
            <dt>Measured</dt><dd>{open.m.at.slice(0, 16).replace('T', ' ')} ({sinceWords(open.m.at, asOf)})</dd>
            <dt>Source</dt><dd>{open.m.note ?? '—'}</dd>
            {open.m.history?.length ? <><dt>Before</dt><dd className="fp-mono">{open.m.history.slice(-8).map((h) => `${h.at.slice(5, 10)} ${h.value}`).join(' · ')}</dd></> : null}
          </dl>
        </FpModal>
      )}
    </div>
  );
}
