'use client';

/** The drawn blocks: a clock, ranges, a draining bar, a movement compass, an icon sheet. */
import { useState } from 'react';
import type { BlockOf } from '@/lib/floor/model/l2/pipelineBlocks';
import { clockText, colour, stack, ticksOf } from './layout';
import c from './charts.module.css';

const ROW = 27;

export function Timeline({ b }: { b: BlockOf<'timeline'> }) {
  const [pick, setPick] = useState<string>();
  const place = (t: number) => `${(Math.min(t, b.end) / b.end) * 100}%`;
  const [ti, ii] = (pick ?? '').split(':').map(Number);
  const on = pick ? b.tracks[ti]?.items[ii] : undefined;
  return (
    <>
      <div className={c.clock}>
        <div className={c.ticks} aria-hidden="true">{ticksOf(b.end).map((t) => <span key={t} style={{ left: place(t) }}>{clockText(t, b.end)}</span>)}</div>
        {b.tracks.map((track, i) => {
          const { rows, tab, count } = stack(track.items, b.end);
          return [
            <div key={`${track.label}-name`} className={c.who}>{track.label}</div>,
            <div key={track.label} className={c.lane} style={{ height: count * ROW - 1 }} role="group" aria-label={track.label}>
              {track.items.map((x, j) => {
                const wide = `${((Math.min(x.to ?? x.from, b.end) - x.from) / b.end) * 100}%`, side = tab[j];
                return (
                <button
                  key={`${x.from}${x.label}${j}`} type="button" data-tone={track.tone} data-moment={x.to === undefined || undefined} data-tab={side} aria-pressed={pick === `${i}:${j}`}
                  aria-label={`${track.label}: ${x.label}, ${clockText(x.from, b.end)}${x.to === undefined ? '' : ` to ${clockText(x.to, b.end)}`}`}
                  style={{ top: rows[j] * ROW, ...(side === 'before' ? { right: `${100 - (Math.min(x.to ?? x.from, b.end) / b.end) * 100}%`, paddingRight: wide } : { left: place(x.from), ...(side ? { paddingLeft: wide } : { width: wide }) }) }}
                  onClick={() => setPick(pick === `${i}:${j}` ? undefined : `${i}:${j}`)}
                ><span>{x.label}</span></button>
                );
              })}
            </div>,
          ];
        })}
      </div>
      <div className={c.pick} role="status">
        {on ? <><b>{/^\d+$/.test(on.label) ? b.tracks[ti].label.replace(/s$/, '') : `${b.tracks[ti].label}:`} {on.label}, {clockText(on.from, b.end)}{on.to === undefined ? '' : ` to ${clockText(on.to, b.end)}`}</b>{on.text ?? 'Nothing more is written about it.'}</> : 'Pick anything on the clock to read what happens there.'}
      </div>
    </>
  );
}

export function Meters({ b }: { b: BlockOf<'meters'> }) {
  const say = (v: number) => (v >= 1000 ? v.toLocaleString('en-US') : String(Number(v.toFixed(2))));
  return (
    <div className={c.meters}>
      {b.items.map((m) => {
        const at = (v: number) => `${(Math.max(0, Math.min(1, (v - m.min) / (m.max - m.min || 1)))) * 100}%`;
        return (
          <div key={m.label} className={c.meter}>
            <header><span>{m.label}</span><b>{say(m.value)}{m.unit ? <i>{m.unit}</i> : null}</b></header>
            <div className={c.track} role="img" aria-label={`${m.label}: ${say(m.value)}${m.unit ? ` ${m.unit}` : ''}, ${m.limit !== undefined ? `limit ${say(m.limit)}` : `range ${say(m.min)} to ${say(m.max)}`}`}>
              {m.limit !== undefined || m.min === 0 ? <i style={{ width: at(m.value) }} /> : null}
              {m.limit !== undefined ? <u style={{ left: at(m.limit) }} /> : <b style={{ left: at(m.value) }} />}
            </div>
            <div className={c.ends}><span>{say(m.min)}</span>{m.flag ? <span className={c.flag}>{m.flag}</span> : null}<span>{m.limit !== undefined ? `limit ${say(m.limit)}${m.unit ? ` ${m.unit}` : ''}` : say(m.max)}</span></div>
            {m.text ? <p>{m.text}</p> : null}
          </div>
        );
      })}
    </div>
  );
}

export function Gauge({ b }: { b: BlockOf<'gauge'> }) {
  const drawn = b.bands.filter((x) => x.from > x.to);
  /* the list reads as the bar does: empty on the left, full on the right */
  const listed = [...b.bands].sort((x, y) => x.to - y.to || x.from - y.from);
  return (
    <>
      <div className={c.gauge} role="img" aria-label={b.bands.map((x) => `${x.name}: ${x.range ?? `${x.from} to ${x.to}`}`).join('; ')}>
        {drawn.map((x, i) => <span key={x.name} data-i={i} data-last={(drawn.length > 2 && i === drawn.length - 1) || undefined} style={{ left: `${(x.to / b.max) * 100}%`, width: `${((x.from - x.to) / b.max) * 100}%`, background: x.rgb ? colour(x.rgb) : undefined }} />)}
      </div>
      <ul className={c.bands}>{listed.map((x) => <li key={x.name}><b>{x.from > x.to ? <i data-i={drawn.indexOf(x)} data-last={(drawn.length > 2 && x === drawn[drawn.length - 1]) || undefined} style={{ background: x.rgb ? colour(x.rgb) : undefined }} aria-hidden="true" /> : null}{x.name}</b>{x.range ? <small>{x.range}</small> : null}{x.text}</li>)}</ul>
    </>
  );
}

export function Compass({ b }: { b: BlockOf<'compass'> }) {
  const top = Math.max(...b.points.map((p) => p.speed), 0.1), R = 148;
  const speeds = [...new Set(b.points.map((p) => p.speed))].filter((v) => v > 0).sort((x, y) => x - y);
  const spot = (deg: number, speed: number) => { const a = (deg * Math.PI) / 180, r = (speed / top) * R; return { x: Math.sin(a) * r, y: -Math.cos(a) * r }; };
  return (
    <svg className={c.compass} viewBox="-240 -196 480 392" role="img" aria-label={b.points.map((p) => `${p.name}: ${p.speed} metres per second`).join('; ')}>
      <line x1={-R} x2={R} y1={0} y2={0} /><line y1={-R} y2={R} x1={0} x2={0} />
      {speeds.map((v) => { const r = (v / top) * R; return <g key={v}><circle r={r} /><text className={c.ring} x={r * 0.866 + 6} y={-r * 0.5 - 2}>{v} m/s</text></g>; })}
      <text className={c.way} x={0} y={-R - 22}>Forward</text><text className={c.way} x={0} y={R + 32}>Back</text>
      <text className={c.way} x={-R - 52} y={5}>Left</text><text className={c.way} x={R + 52} y={5}>Right</text>
      {b.points.map((p) => {
        const { x, y } = spot(p.deg, p.speed), side = Math.abs(x) > 4;
        return <g key={p.name}><circle className={c.dot} cx={x} cy={y} r={7} /><text x={side ? x : x + 12} y={side ? y + (p.speed === top ? -14 : 24) : y - (p.speed ? -5 : 12)} textAnchor={side ? 'middle' : 'start'}>{p.name}</text></g>;
      })}
    </svg>
  );
}

const initials = (n: string) => n.slice(0, 2);

export function IconSheet({ b }: { b: BlockOf<'sheet'> }) {
  const cells = b.groups.flatMap((g) => Array.from({ length: g.count }, () => g));
  return (
    <div className={c.sheet}>
      <div className={c.cells} style={{ gridTemplateColumns: `repeat(${b.columns}, minmax(0, 1fr))` }} role="img" aria-label={`${cells.length} of ${b.cells} places taken: ${b.groups.map((g) => `${g.name} ${g.count}`).join(', ')}`}>
        {Array.from({ length: b.cells }, (_, i) => { const g = cells[i]; return g ? <span key={i} style={{ borderBottomColor: g.rgb ? colour(g.rgb) : undefined }}>{initials(g.name)}</span> : <span key={i} data-free="" />; })}
      </div>
      <ul className={c.families}>
        {b.groups.map((g) => <li key={g.name}><i style={{ borderBottomColor: g.rgb ? colour(g.rgb) : undefined }} aria-hidden="true">{initials(g.name)}</i><b>{g.name}</b><em>{g.count}</em><p>{[g.text, g.rgb ? undefined : 'No colour of its own'].filter(Boolean).join('. ')}{g.names?.length ? `. ${g.names.join(', ')}` : ''}</p></li>)}
      </ul>
    </div>
  );
}
