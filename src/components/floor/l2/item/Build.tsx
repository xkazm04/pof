/** What the item can roll and what its power is worth: affix slots, the tier ladder of each family, the power split. */
import type { ItemItem } from '@/lib/floor/model/l2/item';
import { Section, StatStrip, type StatItem } from '../parts';
import { Bars, fmt } from '../table/common/Bars';
import c from '../table/common/Rules.module.css';
import s from './Item.module.css';

export function AffixSlots({ item }: { item: ItemItem }) {
  const a = item.affixes;
  const rolled = item.tooltip.lines;
  if (!a) {
    const has = rolled.filter((l) => l.role === 'affix');
    return (
      <Section title="Affix slots">
        <p className={c.lead}>{has.length ? `The catalog row gives it ${has.length === 1 ? 'one bonus' : `${has.length} bonuses`}: ${has.map((x) => `${x.text}${x.name ? ` (${x.name})` : ''}`).join(', ')}. How many it may roll, and from which tiers, is not written yet.` : 'How many affixes it may roll, and from which tiers, is not written yet.'}</p>
      </Section>
    );
  }
  if (a.none) return <Section title="Affix slots"><p className={c.lead}>{a.none}</p></Section>;
  if (a.fixed) return <Section title="Affix slots"><p className={c.lead}>A unique item rolls nothing from the affix pool. It always carries the same <b>{a.fixed} fixed bonuses</b>, listed in the tooltip.</p></Section>;
  const slots = ([['prefix', a.prefix], ['suffix', a.suffix]] as const).flatMap(([role, b]) => Array.from({ length: b?.max ?? 0 }, (_, i) => {
    // The roll counts its bonuses; the tooltip may not have a line for each yet.
    const line = rolled.filter((l) => l.role === role)[i];
    return { role, i, line, full: !!line || i < (b?.used ?? 0) };
  }));
  const lvl = item.itemLevel;
  // A column for every tier any family has, at the lowest level that opens it.
  const levels = [...new Set(a.families.flatMap((f) => f.tiers.map((t) => t.tier)))]
    .map((tier) => ({ tier, opensAt: Math.min(...a.families.flatMap((f) => f.tiers.filter((t) => t.tier === tier).map((t) => t.opensAt))) }))
    .sort((x, y) => x.opensAt - y.opensAt);
  return (
    <Section title="Affix slots" count={slots.length ? `${slots.filter((x) => x.full).length} of ${slots.length} filled` : undefined}>
      {slots.length ? null : <p className={c.lead}>How many affixes it may roll is not written yet.</p>}
      <div className={s.slots}>
        {slots.map((x) => <div key={`${x.role}${x.i}`} className={s.slot} data-used={x.full ? '' : undefined}><small>{x.role === 'prefix' ? 'Prefix' : 'Suffix'}</small><b>{x.line?.text ?? (x.full ? 'Rolled, not described' : 'Empty')}</b></div>)}
      </div>
      {a.families.length ? (
        <>
          <div className={c.scrollX}>
            <table className={`${c.table} ${s.families}`}>
              <caption hidden>What each affix family can roll, by tier</caption>
              <thead><tr><th scope="col">Can roll</th>{levels.map((t) => <th key={t.tier} scope="col">{t.tier}<br />from level {t.opensAt}</th>)}</tr></thead>
              <tbody>
                {a.families.map((f) => (
                  <tr key={f.name}><td><b>{f.name}</b><small>{f.slot}{f.unit && f.unit !== '%' ? `, ${f.unit}` : ''}</small></td>
                    {levels.map((l) => { const t = f.tiers.find((x) => x.tier === l.tier); return <td key={l.tier} data-open={t && lvl !== undefined && t.opensAt <= lvl ? '' : undefined}>{t ? <>{fmt(t.min)}&ndash;{fmt(t.max)}{f.unit === '%' ? '%' : ''}{t.opensAt !== l.opensAt ? <i>from level {t.opensAt}</i> : null}</> : <small>none</small>}</td>; })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lvl !== undefined ? <p className={s.sum}>Shaded tiers can roll on this item: it is item level {lvl}.</p> : null}
        </>
      ) : null}
    </Section>
  );
}

export function Worth({ item }: { item: ItemItem }) {
  const e = item.economy;
  if (!e) return null;
  const figs: StatItem[] = [
    ...(e.value !== undefined ? [{ label: 'Price', value: fmt(e.value), unit: 'gold' }] : []),
    ...(e.sell !== undefined ? [{ label: 'Sells for', value: fmt(e.sell), unit: 'gold' }] : []),
    ...(e.power !== undefined ? [{ label: 'Power', value: fmt(e.power), unit: 'points' }] : []),
  ];
  const sum = e.split.reduce((a, x) => a + x.value, 0);
  return (
    <Section title="Price and power">
      <StatStrip items={figs} />
      {e.split.length ? (
        <>
          <p className={s.sum} style={{ marginBottom: 8 }}>Where the power comes from, in points. The parts add up to {fmt(sum)}.</p>
          <Bars label="Power by source" nameWidth="13rem" rows={[...e.split].sort((a, b) => b.value - a.value).map((x) => ({ key: x.label, name: x.label, value: x.value, shown: fmt(x.value) }))} />
        </>
      ) : null}
    </Section>
  );
}
