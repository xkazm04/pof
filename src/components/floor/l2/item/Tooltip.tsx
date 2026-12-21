/** The item's tooltip as the player would see it: the written one, or the catalog row laid out the same way and labelled so. */
import type { ItemItem } from '@/lib/floor/model/l2/item';
import s from './Item.module.css';

const BASIS = {
  designed: 'The tooltip as written by the design. The running game may still show less.',
  catalog: 'Composed here from the catalog row. Nobody has written the final tooltip yet.',
  reference: 'Laid out from the Diablo I reference row. These are that game\u2019s numbers.',
} as const;

export function Tooltip({ t }: { t: ItemItem['tooltip'] }) {
  const base = t.lines.filter((l) => l.role === 'base');
  const mods = t.lines.filter((l) => l.role !== 'base');
  return (
    <div data-role="tooltip">
      <div className={s.tip}>
        <div className={s.tipInner}>
          <h2>{t.name}</h2>
          <p className={s.type}>{[t.typeLine, t.rarity && !t.typeLine.toLowerCase().includes(t.rarity.toLowerCase()) ? t.rarity : undefined].filter(Boolean).join(' \u00b7 ')}</p>
          {[base, mods].map((ls, i) => (ls.length ? (
            <div key={i}><hr className={s.rule} />
              <ul className={s.lines}>{ls.map((l) => <li key={l.text} data-role={l.role}>{l.text}{l.name ? <small>{l.name}</small> : null}</li>)}</ul>
            </div>
          ) : null))}
          {t.flavour ? <><hr className={s.rule} /><p className={s.flavour}>{t.flavour}</p></> : null}
          {t.footer?.length ? <><hr className={s.rule} /><p className={s.foot}>{t.footer.map((f) => <span key={f}>{f}</span>)}</p></> : null}
        </div>
      </div>
      <p className={s.basis}>{BASIS[t.basis]}</p>
    </div>
  );
}
