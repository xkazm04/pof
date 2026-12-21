'use client';

/** The arena to scale, north up: walls, cover, the fire at the chosen wave, and where that wave's enemies appear. */
import { useState } from 'react';
import type { Arena } from '@/lib/floor/model/l2/encounter';
import { BOX, ROOM, length, place } from './geometry';
import s from './encounter.module.css';

const N = (v: number) => v.toFixed(1);

function Mark({ kind }: { kind: 'foe' | 'boss' | 'maybe' | 'pillar' | 'hold' | 'fire' | 'next' | 'door' }) {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true">
      {kind === 'boss' ? <rect className={s.boss} x="4" y="4" width="10" height="10" transform="rotate(45 9 9)" />
        : kind === 'door' ? <path className={s.door} d="M3 5h12l-6 9z" />
        : kind === 'next' ? <circle className={s.next} cx="9" cy="9" r="7" />
        : <circle className={s[kind]} cx="9" cy="9" r={kind === 'hold' ? 4.5 : kind === 'maybe' ? 6.5 : 7} />}
    </svg>
  );
}

export function Plan({ arena: a }: { arena: Arena }) {
  const [at, setAt] = useState(0);
  const [side, setSide] = useState(0);
  const w = a.waves[at];
  const xy = place(a.sideM), len = length(a.sideM);
  const spots = w?.sides?.[side]?.spots ?? w?.spots ?? [];
  const maybe = (w?.pool ?? []).filter((p) => !spots.some((q) => q[0] === p[0] && q[1] === p[1]));
  const discs = a.hazards.filter((h) => h.radii);
  const grid = Array.from({ length: Math.floor(a.sideM / 5) - 1 }, (_, i) => (i + 1) * 5 - a.sideM / 2);
  const lo = (BOX - ROOM) / 2, hi = lo + ROOM;
  const radius = discs[0]?.radii?.[Math.min(at, discs[0].radii.length - 1)];
  const later = discs[0]?.radii?.[at + 1];
  const before = at > 0 ? discs[0]?.radii?.[at - 1] : undefined;
  return (
    <div className={s.plan} data-role="arena-plan">
      <div className={s.picks}>
        {a.waves.length > 1 ? <div role="group" aria-label="Wave">{a.waves.map((x, i) => <button key={x.n} type="button" aria-pressed={i === at} onClick={() => { setAt(i); setSide(0); }}>Wave {x.n}</button>)}</div> : null}
        {w?.sides ? <div role="group" aria-label="Side they come from"><small>From the</small>{w.sides.map((x, i) => <button key={x.key} type="button" aria-pressed={i === side} onClick={() => setSide(i)}>{x.label}</button>)}</div> : null}
      </div>
      <svg className={s.map} viewBox={`0 0 ${BOX} ${BOX}`} role="img" aria-label={`Plan of the arena, ${a.sideM} by ${a.sideM} metres${w ? `, wave ${w.n}: ${w.count} ${w.enemy}` : ''}`}>
        <rect className={s.floor} x={lo} y={lo} width={ROOM} height={ROOM} />
        {grid.map((g) => { const [x] = xy([g, 0]), [, y] = xy([0, g]); return <g key={g}><path className={s.grid} d={`M${N(x)} ${lo}V${hi}`} /><path className={s.grid} d={`M${lo} ${N(y)}H${hi}`} /></g>; })}
        {discs.map((h) => h.at.map((p, i) => {
          const [x, y] = xy(p), r = h.radii?.[Math.min(at, (h.radii?.length ?? 1) - 1)] ?? 0, next = h.radii?.[at + 1];
          return <g key={`${h.id}${i}`}><circle className={s.fire} cx={x} cy={y} r={len(r)} />{next ? <circle className={s.next} cx={x} cy={y} r={len(next)} /> : null}{before ? <circle className={s.next} cx={x} cy={y} r={len(before)} /> : null}</g>;
        }))}
        <rect className={s.wall} x={lo} y={lo} width={ROOM} height={ROOM} />
        {a.cover.map((c, i) => { const [x, y] = xy(c.at); return <circle key={i} className={s.pillar} cx={x} cy={y} r={len(c.wideM / 2)} />; })}
        {a.holds.map((p, i) => { const [x, y] = xy(p); return <circle key={i} className={s.hold} cx={x} cy={y} r={5.5} />; })}
        {maybe.map((p, i) => { const [x, y] = xy(p); return <circle key={i} className={s.maybe} cx={x} cy={y} r={10} />; })}
        {radius ? <text className={s.r} x={BOX / 2} y={BOX / 2 + 5}>{radius} m</text> : null}
        {later ? <text className={s.r} x={BOX / 2} y={BOX / 2 + len(later) - 5}>{later} m in wave {(w?.n ?? 0) + 1}</text> : null}
        {a.entrance ? (() => { const [x, y] = xy(a.entrance); return <><path className={s.door} d={`M${x - 11} ${lo - 9}h22l-11 15z`} /><text x={x + 45} y={lo - 6}>Entrance</text><title>{y}</title></>; })() : null}
        {spots.map((p, i) => {
          const [x, y] = xy(p), lead = w?.leads && i === 0;
          return <g key={i}>{lead ? <rect className={s.boss} x={x - 11} y={y - 11} width={22} height={22} transform={`rotate(45 ${x} ${y})`} /> : <circle className={s.foe} cx={x} cy={y} r={12} />}<text className={s.num} x={x} y={y + 5}>{i + 1}</text></g>;
        })}
        <path className={s.grid} d={`M${lo} ${hi + 12}h${len(5)}M${lo} ${hi + 8}v8M${lo + len(5)} ${hi + 8}v8`} style={{ stroke: 'var(--ink-2)' }} />
        <text x={lo + len(5) + 20} y={hi + 17}>5 m</text>
      </svg>
      <ul className={s.legend}>
        <li><Mark kind="foe" />Enemy, in order</li>
        {w?.leads ? <li><Mark kind="boss" />Its leader</li> : null}
        {maybe.length ? <li><Mark kind="maybe" />May appear here</li> : null}
        <li><Mark kind="pillar" />Pillar</li>
        {a.holds.length ? <li><Mark kind="hold" />Cover</li> : null}
        {radius ? <li><Mark kind="fire" />Fire</li> : null}
        {before || later ? <li><Mark kind="next" />Fire in wave {later ? (w?.n ?? 0) + 1 : (w?.n ?? 2) - 1}</li> : null}
      </ul>
      {maybe.length ? <p className={s.say}>Each run uses {w?.count} of these {w?.pool?.length} places. The numbers show one such run.</p> : w?.sides ? <p className={s.say}>Each run draws one side. The three always stand like this.</p> : null}
    </div>
  );
}
