'use client';

/**
 * The item against the other items of its slot. Each figure is a rank over the counted peers with the range and the
 * middle value (never a percentile: a slot has two to six rows); picking a figure draws the ranked bars.
 */
import { useState } from 'react';
import type { ItemItem, PeerStat } from '@/lib/floor/model/l2/item';
import { Section } from '../parts';
import { Bars, fmt, ordinal } from '../table/common/Bars';
import c from '../table/common/Rules.module.css';
import s from './Item.module.css';

const rankWords = (p: PeerStat): string =>
  p.min === p.max ? (p.of === 2 ? 'Both the same' : `All ${p.of} the same`) : p.rank === 1 ? `${p.tied ? 'Joint highest' : 'Highest'} of ${p.of}` : p.value === p.min ? `${p.tied ? 'Joint lowest' : 'Lowest'} of ${p.of}` : `${ordinal(p.rank)} highest of ${p.of}`;

function Strip({ p, me }: { p: PeerStat; me: string }) {
  const at = (v: number) => `${p.max > p.min ? ((v - p.min) / (p.max - p.min)) * 100 : 50}%`;
  return <span className={s.strip} aria-hidden="true">{p.points.map((x) => <i key={x.key} data-me={x.key === me || undefined} style={{ left: at(x.value) }} title={`${x.name}: ${fmt(x.value)}`} />)}</span>;
}

export function Peers({ item, me, onOpen }: { item: ItemItem; me: string; onOpen: (kind: string, key: string) => void }) {
  const p = item.peers;
  const [label, setLabel] = useState(p?.stats[0]?.label);
  const plural = item.slot.toLowerCase();
  if (!p) {
    return (
      <Section title="Against its peers">
        <p className={c.lead}>{item.others ? `Its row states no figures that another ${plural} also has, so there is nothing to rank.` : `The only ${plural} in the catalog, so there is nothing to compare it with yet.`}</p>
      </Section>
    );
  }
  const cur = p.stats.find((x) => x.label === label) ?? p.stats[0];
  return (
    <Section title={`Against every ${plural} in the ${item.origin ? 'reference' : 'catalog'}`} count={`${p.count} items`} dataRole="peers">
      <ul className={s.stats}>
        {p.stats.map((x) => (
          <li key={x.label}>
            <button type="button" className={s.stat} aria-pressed={x.label === cur?.label} onClick={() => setLabel(x.label)}>
              <span>{x.label}</span><b>{x.shown}</b><Strip p={x} me={me} /><span>{rankWords(x)}</span>
            </button>
          </li>
        ))}
        {p.words.map((w) => (
          <li key={w.label}><div className={s.stat}><span>{w.label}</span><b>{w.value}</b><span /><span>{w.same > 1 && w.of === 2 ? 'Same as the other one' : w.same > 1 ? `Same as ${w.same - 1} of ${w.of - 1} others` : w.of > 1 ? 'The only one' : 'No other states it'}</span></div></li>
        ))}
      </ul>
      {cur && cur.min === cur.max ? <p className={c.small}>Every {plural} here states the same {cur.label.toLowerCase()}, {fmt(cur.min)}.</p> : cur ? (
        <>
          <p className={c.small} style={{ marginBottom: 8 }}><b>{cur.label}</b>, highest first. Range {fmt(cur.min)} to {fmt(cur.max)}; the dashed line is the middle value, {fmt(cur.median)}. From the catalog rows.{p.note ? ` ${p.note}` : ''}</p>
          <Bars label={`${cur.label} of every ${plural}`} mark={cur.min >= 0 ? cur.median : undefined} nameWidth="11.5rem"
            rows={[...cur.points].reverse().map((x) => ({ key: x.key, name: x.name, value: Math.max(0, x.value), shown: fmt(x.value), on: x.key === me, onClick: x.key === me ? undefined : () => onOpen('item', x.key) }))} />
        </>
      ) : null}
    </Section>
  );
}
