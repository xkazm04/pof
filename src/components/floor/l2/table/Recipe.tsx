/** A recipe read left to right: what goes in, where it is made, what comes out; then its price and how it is learned. */
import type { RecipeSheet } from '@/lib/floor/model/l2/tableSheets';
import { Icon } from '../../media/Icon';
import { Section } from '../parts';
import { Bars, fmt } from './common/Bars';
import c from './common/Rules.module.css';
import s from './Sheets.module.css';

export default function Recipe({ x, onOpen }: { x: RecipeSheet; onOpen: (kind: string, key: string) => void }) {
  const out = x.output;
  const st = x.station;
  const arrow = <span className={s.arrow}><Icon name="right" size={26} /></span>;
  return (
    <>
      <Section title="From ingredients to item" dataRole="flow">
        <div className={s.flow}>
          <div className={s.stack}>
            {x.inputs.map((i) => (
              <div key={i.name} className={s.card}>
                <h4 aria-level={3}><i>{i.qty}&times;</i>{i.name}</h4><small>{i.what}</small>
                {i.from ? <p>Found at: {i.from}</p> : null}
                {i.options ? <ul>{i.options.map((o) => <li key={o.name}>{o.ref ? <button type="button" className={c.inline} onClick={() => onOpen(o.ref?.kind ?? '', o.ref?.key ?? '')}>{o.name}</button> : o.name}</li>)}</ul> : null}
              </div>
            ))}
            {x.gold !== undefined ? <div className={s.card}><h4 aria-level={3}><i>{fmt(x.gold)}</i>gold</h4><small>Fee, paid each time</small></div> : null}
          </div>
          {arrow}
          <div className={s.card}>
            {st ? <><h4 aria-level={3}>{st.name}</h4><small>{[st.tier !== undefined ? `Bench tier ${st.tier}` : undefined, st.skill !== undefined ? `crafting skill ${st.skill}` : undefined].filter(Boolean).join(', ')}</small>{st.seconds !== undefined ? <p>Takes {fmt(st.seconds)} seconds.</p> : null}</> : <><h4 aria-level={3}>Station not decided</h4><p>Where it is made, and the skill it needs, is not written yet.</p></>}
          </div>
          {arrow}
          <div className={s.card} data-out="">
            {out ? <><h4 aria-level={3}>{out.qty !== undefined && out.qty > 1 ? `${out.qty}\u00d7 ` : ''}{out.name}</h4>{out.what ? <small>{out.what}</small> : null}{out.effect ? <p>{out.effect}.</p> : null}{out.ref ? <p><button type="button" onClick={() => onOpen(out.ref?.kind ?? '', out.ref?.key ?? '')}>Open the item</button></p> : null}</> : <h4 aria-level={3}>Output not decided</h4>}
          </div>
        </div>
      </Section>
      <div className={c.two}>
        <Section title="Is it worth making">
          {x.worth ? (
            <>
              <Bars label="Gold" nameWidth="9rem" rows={[{ key: 'v', name: 'Same healing, bought', value: x.worth.value, shown: `${fmt(x.worth.value)} gold` }, { key: 'c', name: 'Made at the bench', value: x.worth.cost, shown: `${fmt(x.worth.cost)} gold`, on: true }]} valueWidth="5rem" />
              <p className={c.small} style={{ marginTop: 10 }}>Making it costs {fmt((x.worth.cost / x.worth.value) * 100, 0)}% of the shop price, plus the walk for the ingredients.</p>
            </>
          ) : <p className={c.lead}>{x.gold !== undefined ? `Only the ${fmt(x.gold)} gold fee is decided.` : 'No cost is decided.'} Nobody has weighed it against buying the result.</p>}
        </Section>
        <Section title="How the player learns it">
          {x.unlock ? <><p className={c.lead}>{x.unlock.how}</p>{x.unlock.fallback ? <p className={c.small} style={{ marginTop: 8 }}><b>If that is missed:</b> {x.unlock.fallback}</p> : null}</> : <p className={c.lead}>Not written yet.</p>}
        </Section>
      </div>
    </>
  );
}
