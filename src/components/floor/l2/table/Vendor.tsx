/** A vendor: what is on the shelf at what price, the rules every price follows, and what standing is worth. */
import type { VendorSheet } from '@/lib/floor/model/l2/tableSheets';
import { marks } from '@/lib/floor/partKeys';
import { count } from '../../hall/format';
import { StatMarks } from '../PartArea';
import { Section, StatStrip } from '../parts';
import { fmt } from './common/Bars';
import c from './common/Rules.module.css';

const gold = (n: number | null | undefined) => (n === undefined || n === null ? <small>not recorded</small> : fmt(n));

export default function Vendor({ x, onOpen }: { x: VendorSheet; onOpen: (kind: string, key: string) => void }) {
  const goods = x.standingGoods ?? [];
  const stock = marks('row', 'stock', x.stock.map((r) => r.name));
  const rank = marks('row', 'standing', (x.standing ?? []).map((t) => t.tier));
  return (
    <>
      <Section title="On the shelf" count={x.stock.length ? `${count(x.stock.length, 'item')}, prices in gold` : undefined} dataRole="stock">
        {x.stock.length ? (
          <div className={c.scrollX}>
            <table className={c.table} aria-label="Stock and prices">
              <thead><tr><th scope="col">Item</th><th scope="col">In stock</th><th scope="col">You pay</th><th scope="col">Hours of play to afford</th><th scope="col">Vendor paid</th><th scope="col">Buys it from you at</th><th scope="col">Full repair</th></tr></thead>
              <tbody>
                {x.stock.map((r, i) => (
                  <tr key={r.name} data-part={stock[i]}>
                    <td>{r.ref ? <button type="button" className={c.inline} onClick={() => onOpen(r.ref?.kind ?? '', r.ref?.key ?? '')}>{r.name}</button> : <b>{r.name}</b>}
                      <small>{[r.rarity, r.itemLevel !== undefined ? `item level ${r.itemLevel}` : undefined, r.rotating ? 'takes turns in one slot' : undefined, r.needs ? `needs standing ${r.needs}` : undefined].filter(Boolean).join(', ')}</small></td>
                    <td>{gold(r.qty)}</td><td><b>{gold(r.list)}</b></td><td>{r.hours !== undefined ? fmt(r.hours) : <small>not worked out</small>}</td><td>{gold(r.cost)}</td><td>{gold(r.buys)}</td><td>{gold(r.repair)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className={c.lead}>No stock is written yet.</p>}
      </Section>
      {x.rules.length ? (
        <Section title="Price rules">
          <StatMarks labels={x.rules.map((r) => r.label)} marks={marks('row', 'rules', x.rules.map((r) => r.label))}><StatStrip items={x.rules.map((r) => ({ label: r.label, value: r.value, note: r.note }))} /></StatMarks>
          <ul className={c.small} hidden={!x.rules.some((r) => r.note)} style={{ marginTop: 10, columns: 2, columnGap: 32, paddingLeft: 18 }}>{x.rules.filter((r) => r.note).map((r) => <li key={r.label}><b>{r.label}:</b> {r.note}</li>)}</ul>
        </Section>
      ) : null}
      {x.standing ? (
        <Section title="What standing is worth" count="discount off the list price" dataRole="standing">
          <div className={c.scrollX}>
            <table className={c.table} aria-label="Prices at each standing">
              <thead><tr><th scope="col">Standing</th><th scope="col">Discount</th>{goods.map((g) => <th key={g} scope="col">{g}</th>)}</tr></thead>
              <tbody>
                {x.standing.map((t, at) => (
                  <tr key={t.tier} data-part={rank[at]}><td><b>{t.tier}</b></td>
                    {t.trade === false ? <td colSpan={1 + goods.length}>Will not trade</td> : t.trade === undefined ? <td colSpan={1 + goods.length}><small>Whether it trades is not recorded</small></td>
                      : <><td>{t.discountPct === undefined ? <small>not recorded</small> : t.discountPct ? `${t.discountPct}%` : 'none'}</td>{goods.map((g, i) => <td key={g}>{gold(t.prices[i])}</td>)}</>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}
    </>
  );
}
