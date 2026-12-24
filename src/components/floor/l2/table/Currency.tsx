/** A currency: every source and every sink of one hour of play on one scale, whether the two balance, and the orb ladder. */
import type { CurrencySheet } from '@/lib/floor/model/l2/tableSheets';
import { marks } from '@/lib/floor/partKeys';
import { count } from '../../hall/format';
import { Section } from '../parts';
import { Bars, fmt } from './common/Bars';
import c from './common/Rules.module.css';
import s from './Sheets.module.css';

type Flow = NonNullable<CurrencySheet['flow']>;

function Side({ area, title, rows, total, max }: { area: string; title: string; rows: Flow['sources']; total: number; max: number }) {
  const part = marks('row', area, rows.map((r) => r.name));
  return (
    <Section title={title} count={`${fmt(total)} gold an hour`}>
      {rows.map((r, i) => (
        <div key={r.name} className={s.entry} data-part={part[i]}>
          <Bars label={r.name} max={max} nameWidth="9.5rem" valueWidth="5.4rem" rows={[{ key: r.name, name: r.name, value: r.perHour, shown: fmt(r.perHour), note: r.pct !== undefined ? `${fmt(r.pct, 1)}%` : undefined, on: true }]} />
          <span className={s.why}>{r.why}{r.formula ? <span className={s.formula}>{r.formula}</span> : null}</span>
        </div>
      ))}
    </Section>
  );
}

function Balance({ f }: { f: Flow }) {
  const span = Math.max((f.bandPct ?? 15) * 2, Math.abs(f.imbalancePct) * 1.3) || 1;
  const at = (v: number) => `${((v + span) / (2 * span)) * 100}%`;
  const surplus = f.net >= 0;
  const pct = surplus ? f.imbalancePct : -Math.abs(f.imbalancePct);
  const inside = f.bandPct !== undefined && Math.abs(pct) <= f.bandPct;
  return (
    <Section title="Does it balance" dataRole="balance">
      <p className={c.lead}>{f.net === 0 ? <>The player ends the hour with <b>as much gold as it began</b>.</> : <>The player ends the hour <b>{fmt(Math.abs(f.net))} gold {surplus ? 'richer' : 'poorer'}</b>. {surplus ? 'More comes in than goes out' : 'More goes out than comes in'}, by {fmt(f.imbalancePct, 1)}%.</>}{f.bandPct !== undefined ? ` The design allows ${f.bandPct}% either way, so this is ${inside ? 'inside' : 'outside'} the band.` : ' No allowed band is written.'}</p>
      {f.bandPct !== undefined ? (
        <div className={s.band} role="img" aria-label={`Net flow ${fmt(pct, 1)}%, allowed band minus ${f.bandPct}% to plus ${f.bandPct}%`}>
          <span style={{ left: at(-f.bandPct), right: `calc(100% - ${at(f.bandPct)})` }} />
          <i style={{ left: at(pct) }} />
          <small style={{ left: at(-f.bandPct) }}>{'\u2212'}{f.bandPct}%</small><small style={{ left: at(f.bandPct) }}>+{f.bandPct}%</small><small style={{ left: at(pct) }}>{surplus ? '+' : '\u2212'}{fmt(Math.abs(pct), 1)}%</small>
        </div>
      ) : null}
      <p className={c.small}>{f.at}. These are worked estimates, not measured play.</p>
    </Section>
  );
}

export default function Currency({ x }: { x: CurrencySheet }) {
  const f = x.flow;
  const orb = marks('row', 'orbs', (x.orbs ?? []).map((o) => o.name));
  const max = f ? Math.max(...f.sources.map((r) => r.perHour), ...f.sinks.map((r) => r.perHour)) : 0;
  return (
    <>
      {f ? <><Balance f={f} /><div className={c.two}><Side area="sources" title="Where it comes from" rows={f.sources} total={f.inTotal} max={max} /><Side area="sinks" title="Where it goes" rows={f.sinks} total={f.outTotal} max={max} /></div></>
        : <Section title="Sources and sinks"><p className={c.lead}>Nobody has written where it comes from or where it goes.</p></Section>}
      {x.orbs ? (
        <Section title="Crafting orbs beside it" count={count(x.orbs.length, 'orb')}>
          <p className={c.small} style={{ marginBottom: 8 }}>Gold never buys an orb and an orb never sells for gold. How often each one drops, by weight:</p>
          <Bars label="Orb drop weight" nameWidth="17rem" valueWidth="8.4rem" rows={x.orbs.map((o, i) => ({ part: orb[i], key: o.name, name: o.name, sub: o.effect, value: o.weight, shown: fmt(o.weight), note: o.oneEvery ? `one every ${o.oneEvery}` : undefined }))} />
        </Section>
      ) : null}
    </>
  );
}
