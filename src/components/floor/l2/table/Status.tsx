/** A status effect: the damage curve tick by tick, or what it stops the target doing; how resistance bends it; design against engine. */
import type { StatusSheet } from '@/lib/floor/model/l2/tableSheets';
import { marks } from '@/lib/floor/partKeys';
import { count } from '../../hall/format';
import { StatMarks } from '../PartArea';
import { Section, StatStrip, type StatItem } from '../parts';
import { Bars, fmt } from './common/Bars';
import c from './common/Rules.module.css';
import s from './Sheets.module.css';

function Curve({ t, period, duration }: { t: NonNullable<StatusSheet['tick']>; period: number; duration: number }) {
  const ticks = Array.from({ length: t.count }, (_, i) => ({ at: (i + 1) * period, sum: (i + 1) * t.amount }));
  return (
    <Section title="Damage over time" count={`${fmt(t.amount, 3)} every ${fmt(period)} s for ${fmt(duration)} s`} dataRole="curve">
      <div className={s.ticks} role="img" aria-label={`${count(t.count, 'tick')} of ${fmt(t.amount, 3)} damage, ${fmt(t.total)} in all`}>
        {ticks.map((k) => <div key={k.at}><span>{fmt(k.sum, 1)}</span><i style={{ height: `${(k.sum / t.total) * 84}%` }} /></div>)}
      </div>
      <div className={s.times} aria-hidden="true">{ticks.map((k) => <span key={k.at}>{fmt(k.at)} s</span>)}</div>
      <p className={c.small} style={{ marginTop: 10 }}>Damage dealt so far after each tick: {fmt(t.total)} in all, {fmt(t.perSecond)} a second. {t.basis}</p>
    </Section>
  );
}

const checksWord = (n: number): string => `${count(n, 'check')}, ${n === 1 ? 'not' : 'none'} run yet`;

/** `name`: the effect's own name, as its page is titled. */
export default function Status({ x, name }: { x: StatusSheet; name: string }) {
  const rules: StatItem[] = [
    ...(x.duration !== undefined ? [{ label: x.does && !x.dispellable ? 'Lasts at most' : 'Lasts', value: fmt(x.duration), unit: 's' }] : []),
    ...(x.stacking ? [{ label: 'When hit again', value: x.stacking }] : []),
    ...(x.maxStacks !== undefined ? [{ label: 'Most at once', value: x.maxStacks }] : []),
    ...(x.dispellable !== undefined ? [{ label: 'Can be cleansed', value: x.dispellable ? 'Yes' : 'No' }] : []),
    ...(x.immunity !== undefined ? [{ label: 'Immune afterwards', value: fmt(x.immunity), unit: 's' }] : []),
    ...(x.damageType ? [{ label: 'Damage type', value: x.damageType }] : []),
  ];
  const r = x.resist;
  const engine = marks('row', 'engine', (x.engine ?? []).map((e) => e.label));
  const resist = marks('row', 'resist', (r ?? []).map((k) => k.label));
  const rival = marks('row', 'rivals', (x.rivals ?? []).map((k) => k.name));
  const check = marks('row', 'checks', x.checks ?? []);
  const told = !!x.does || !!(x.tick && x.period && x.duration);
  return (
    <>
      {told ? null : <Section title="What it does to the target" dataRole="does"><p className={c.lead}>Nobody has written what it does, how strong it is or how long it lasts.</p></Section>}
      {x.tick && x.period && x.duration ? <Curve t={x.tick} period={x.period} duration={x.duration} /> : null}
      {x.does ? (
        <Section title="What it does to the target" dataRole="does">
          <StatMarks labels={x.does.map((d) => d.label)} marks={marks('row', 'does', x.does.map((d) => d.label))}><StatStrip items={x.does.map((d) => ({ label: d.label, value: d.value, note: d.note }))} /></StatMarks>
          {x.does.some((d) => d.note) ? <p className={c.small} style={{ marginTop: 8 }}>{x.does.map((d) => d.note).filter(Boolean).join(' ')}</p> : null}
          {x.checks ? <p className={c.small} style={{ marginTop: 8 }}>Taken from the test checklist. The effect itself, with its strength and length, is not designed yet.</p> : null}
        </Section>
      ) : null}
      {rules.length ? <Section title="Rules"><StatStrip items={rules} /></Section> : null}
      {x.engine ? (
        <Section title="Design against the engine today" dataRole="engine">
          <div className={c.scrollX}><table className={c.table} aria-label="Design against the engine">
            <thead><tr><th scope="col">Rule</th><th scope="col">Design</th><th scope="col">Engine</th></tr></thead>
            <tbody>{x.engine.map((e, i) => <tr key={e.label} data-part={engine[i]}><td>{e.label}</td><td>{e.design}</td><td><b>{e.built}</b></td></tr>)}</tbody>
          </table></div>
          <p className={c.small} style={{ marginTop: 8 }}>The engine column comes from the design{'\u2019'}s own notes on what is built. The two have to be brought together before this effect is right.</p>
        </Section>
      ) : null}
      {r || x.rivals ? (
        <div className={r && x.rivals ? c.two : undefined}>
          {r ? (
            <Section title={r[0].unit === 'damage' ? `After ${x.damageType ? `${x.damageType.toLowerCase()} ` : ''}resistance` : 'Against tougher targets'}>
              <Bars label="By target" nameWidth="6rem" valueWidth="6.4rem" rows={r.map((k, i) => ({ part: resist[i], key: k.label, name: k.label, value: k.total, shown: k.note === 'Immune' ? 'Immune' : fmt(k.total), note: k.note === 'Immune' ? undefined : k.unit, said: k.note === 'Immune' || k.note?.startsWith('Planned') || k.note === k.unit ? undefined : k.note, on: !k.note?.startsWith('Planned'), off: k.note?.startsWith('Planned') }))} />
              {r.some((k) => k.note?.startsWith('Planned')) ? <p className={c.small} style={{ marginTop: 8 }}>Grey rows are planned: that resistance is not in the game yet, so today every target flies the full distance.</p> : null}
            </Section>
          ) : null}
          {x.rivals ? (
            <Section title="Next to the other lasting wounds">
              <Bars label="Total damage from the same hit" nameWidth="6rem" valueWidth="6.4rem" rows={x.rivals.map((k, i) => ({ part: rival[i], key: k.name, name: k.here ? name : k.name, sub: `over ${k.window}`, value: k.total, shown: fmt(k.total), note: `${fmt(k.perSecond)} a second`, on: k.here, said: k.stacking || undefined }))} />
              <p className={c.small} style={{ marginTop: 8 }}>One application of each, from the same hit.</p>
            </Section>
          ) : null}
        </div>
      ) : null}
      {x.checks ? <Section title="What its test will prove" count={checksWord(x.checks.length + (x.checksLeftOut ?? 0))}><ol className={s.checks}>{x.checks.map((k, i) => <li key={k} data-part={check[i]}>{k.charAt(0).toUpperCase() + k.slice(1)}</li>)}</ol>
        <p className={c.small} style={{ marginTop: 8 }}>In the words of the engine test plan.{x.checksLeftOut ? ` ${x.checksLeftOut} more name parts of the engine and are left out here.` : ''}</p></Section> : null}
    </>
  );
}
