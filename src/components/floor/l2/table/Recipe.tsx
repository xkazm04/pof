/** A recipe read left to right: what goes in, where it is made, what comes out; then its price and how it is learned. */
import type { RecipeSheet } from '@/lib/floor/model/l2/tableSheets';
import { marks } from '@/lib/floor/partKeys';
import { Icon } from '../../media/Icon';
import { Section } from '../parts';
import { Bars, fmt, some } from './common/Bars';
import c from './common/Rules.module.css';
import s from './Sheets.module.css';

const per100 = (gold: number, life: number): number => (gold / life) * 100;

/** One brew against one flask off the shelf, then life for life: a dearer flask can still be the better buy. */
function worthWords(w: NonNullable<RecipeSheet['worth']>): string {
  const [price, strength] = [w.cost / w.shopPrice, w.life / w.shopLife];
  const saved = Math.round((1 - per100(w.cost, w.life) / per100(w.shopPrice, w.shopLife)) * 100);
  const one = `One costs ${price === 1 ? 'the same as' : `${fmt(price, 1)} times`} the shop price and restores ${strength === 1 ? 'the same' : `${fmt(strength, 1)} times as much`}.`;
  return `${one} Life for life, making it is ${saved === 0 ? 'no cheaper' : `${Math.abs(saved)}% ${saved > 0 ? 'cheaper' : 'dearer'}`}.`;
}

export default function Recipe({ x, onOpen }: { x: RecipeSheet; onOpen: (kind: string, key: string) => void }) {
  const out = x.output;
  const st = x.station;
  const part = marks('card', 'ingredients', x.inputs.map((i) => i.name));
  const arrow = <span className={s.arrow}><Icon name="right" size={26} /></span>;
  return (
    <>
      <Section title="From ingredients to item" dataRole="flow">
        <div className={s.flow}>
          <div className={s.stack}>
            {x.inputs.map((i, at) => (
              <div key={i.name} className={s.card} data-part={part[at]}>
                <h4 aria-level={3}>{i.qty !== undefined ? <i>{i.qty}&times;</i> : null}{i.name}</h4><small>{[i.what, i.qty === undefined ? 'amount not recorded' : undefined].filter(Boolean).join(' \u00b7 ')}</small>
                {i.from ? <p>Found at: {i.from}</p> : null}
                {i.options ? <ul>{i.options.map((o) => <li key={o.name}>{o.ref ? <button type="button" className={c.inline} onClick={() => onOpen(o.ref?.kind ?? '', o.ref?.key ?? '')}>{o.name}</button> : o.name}</li>)}</ul> : null}
              </div>
            ))}
            {x.inputs.length ? null : <div className={s.card}><h4 aria-level={3}>No ingredients are chosen yet</h4><p>What goes in, and how much of it, is not written.</p></div>}
            {x.gold !== undefined ? <div className={s.card}><h4 aria-level={3}><i>{fmt(x.gold)}</i>gold</h4><small>Fee, paid each time</small></div> : null}
          </div>
          {arrow}
          <div className={s.card} data-part={st ? marks('card', 'station', [st.name])[0] : undefined}>
            {st ? <><h4 aria-level={3}>{st.name}</h4><small>{[st.tier !== undefined ? `Bench tier ${st.tier}` : undefined, st.skill !== undefined ? `crafting skill ${st.skill}` : undefined].filter(Boolean).join(', ')}</small>{st.seconds !== undefined ? <p>Takes {some(st.seconds, 'second')}.</p> : null}</> : <><h4 aria-level={3}>Station not decided</h4><p>Where it is made, and the skill it needs, is not written yet.</p></>}
          </div>
          {arrow}
          <div className={s.card} data-out="" data-part={out ? marks('card', 'output', [out.name])[0] : undefined}>
            {out ? <><h4 aria-level={3}>{out.qty !== undefined && out.qty > 1 ? `${out.qty}\u00d7 ` : ''}{out.name}</h4>{out.what || out.qty === undefined ? <small>{[out.what, out.qty === undefined ? 'amount not recorded' : undefined].filter(Boolean).join(' \u00b7 ')}</small> : null}{out.effect ? <p>{out.effect}.</p> : null}{out.ref ? <p><button type="button" onClick={() => onOpen(out.ref?.kind ?? '', out.ref?.key ?? '')}>Open the item</button></p> : null}</> : <h4 aria-level={3}>Output not decided</h4>}
          </div>
        </div>
      </Section>
      <div className={c.two}>
        <Section title="Is it worth making">
          {x.worth ? (
            <>
              <p className={c.lead} style={{ marginBottom: 12 }}>{worthWords(x.worth)}</p>
              <Bars label="Gold for 100 life" nameWidth="11rem" valueWidth="9rem" rows={[
                { key: 'v', name: 'Bought in the shop', sub: `${fmt(x.worth.shopPrice)} gold for ${fmt(x.worth.shopLife)} life`, value: per100(x.worth.shopPrice, x.worth.shopLife), shown: `${fmt(per100(x.worth.shopPrice, x.worth.shopLife), 1)} gold`, note: 'for 100 life' },
                { key: 'c', name: 'Made at the bench', sub: `${fmt(x.worth.cost)} gold for ${fmt(x.worth.life)} life`, value: per100(x.worth.cost, x.worth.life), shown: `${fmt(per100(x.worth.cost, x.worth.life), 1)} gold`, note: 'for 100 life', on: true },
              ]} />
              <p className={c.small} style={{ marginTop: 10 }}>The walk for the ingredients is not counted.</p>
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
