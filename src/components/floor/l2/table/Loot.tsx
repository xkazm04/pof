'use client';

/** A loot table: the chance a kill drops something, the odds per rarity, what drops, and the table among all others. */
import { useState } from 'react';
import type { LootSheet } from '@/lib/floor/model/l2/tableSheets';
import { Tooltip } from '@/components/ui/Tooltip';
import { marks } from '@/lib/floor/partKeys';
import { count } from '../../hall/format';
import { StatMarks } from '../PartArea';
import { usePart } from '../usePart';
import { Section, StatStrip } from '../parts';
import { Bars, Choices, fmt, some } from './common/Bars';
import c from './common/Rules.module.css';
import s from './Sheets.module.css';

const RANKS = ['Minion', 'Standard', 'Elite', 'Boss'];

function Odds({ x }: { x: LootSheet }) {
  const views = [
    ...(x.sources ?? []).map((v) => ({ id: v.name, name: v.name, chance: v.dropChance, perKill: v.perKill, count: v.count, odds: v.odds ?? [], by: `, by the worked design for a ${v.name.toLowerCase()}`, basis: 'From the worked design.' })),
    { id: 'row', name: x.sources ? 'Catalog row' : 'Every kill', chance: x.base.dropChance, perKill: x.base.dropChance === undefined ? undefined : x.base.dropChance / 100, count: '1', odds: x.base.odds, by: x.sources || x.drops ? ', by the catalog row' : '', basis: 'From the catalog row, counting one item per drop.' },
  ];
  // A link that names a rarity opens the odds it was read in.
  const [chosen] = usePart();
  const [id, setId] = useState(() => views.find((y) => chosen.startsWith(`row:odds-${y.id}/`))?.id ?? views[0].id);
  const v = views.find((y) => y.id === id) ?? views[0];
  const part = marks('row', `odds-${v.id}`, v.odds.map((o) => o.name));
  return (
    <Section title="Odds" action={views.length > 1 ? <Choices label="Kind of enemy" options={views} value={v.id} onPick={setId} /> : undefined} dataRole="odds">
      <div className={s.big}>
        {v.chance === undefined || v.perKill === undefined
          ? <span>How often a kill drops something is not recorded{v.by}.</span>
          : <><b>{fmt(v.chance)}%</b><span>of kills drop {v.count === '1' ? 'an item' : `${v.count.replace('-', ' to ')} items`}{v.by}. That is about {some(v.perKill * 100, 'item', 1)} in 100 kills.</span></>}
      </div>
      {v.odds.length ? (
        <Bars label="Rarity of a drop" nameWidth="6.4rem" valueWidth="9.6rem"
          rows={v.odds.map((o, i) => ({ part: part[i], key: o.name, name: o.name, value: o.pct, on: true, shown: `${fmt(o.pct)}%`, note: v.perKill === undefined ? undefined : `${fmt(v.perKill * o.pct)} in 100 kills` }))} />
      ) : <p className={c.lead}>No odds per rarity are written for this enemy.</p>}
      <p className={c.small} style={{ marginTop: 10 }}>{v.basis}{x.base.bonusGold !== undefined && v.id === 'row' ? ` Bonus gold: ${fmt(x.base.bonusGold)}.` : ''}</p>
    </Section>
  );
}

function Drops({ x, onOpen }: { x: LootSheet; onOpen: (kind: string, key: string) => void }) {
  if (!x.drops?.length) {
    return (
      <Section title="What drops">
        <p className={c.lead}>Nobody has chosen the items yet. The table knows how often and how rare, not what. Until items are linked, a kill has nothing to hand out.</p>
      </Section>
    );
  }
  const part = marks('row', 'drops', x.drops.map((d) => d.name));
  return (
    <Section title="What drops" count={`${count(x.drops.filter((d) => d.ref).length, 'item')}, from the ${x.sources ? 'worked design' : 'written list of drops'}`} dataRole="drops">
      <Bars label="Share of all drops" nameWidth="13rem" valueWidth={x.drops.some((d) => d.pct === undefined) ? '6.2rem' : '4rem'}
        rows={x.drops.map((d, i) => ({ part: part[i], key: d.name, name: d.name, sub: d.sub ?? d.note, value: d.pct ?? 0, shown: d.pct === undefined ? 'not recorded' : `${fmt(d.pct)}%`, on: !!d.ref, off: !d.ref, onClick: d.ref ? () => onOpen(d.ref?.kind ?? '', d.ref?.key ?? '') : undefined }))} />
      <p className={c.small} style={{ marginTop: 10 }}>{x.drops.some((d) => d.pct === undefined) ? 'The chart is incomplete: a share that is not recorded has no bar. ' : ''}Share of everything this table hands out. The catalog row names no items{x.sources ? ', so this list stays the same whichever odds are shown' : ''}. Select an item{'\u2019'}s name to open it.</p>
    </Section>
  );
}

function Hour({ x }: { x: LootSheet }) {
  const h = x.perHour;
  if (!h) return null;
  const rare = h.lines.find((l) => l.name === 'Rare gear')?.value;
  const part = marks('row', 'hour', h.lines.map((l) => l.name));
  return (
    <Section title="An hour of killing them" count={`${some(h.kills, 'kill')}, simulated from the worked design`}>
      <Bars label="Drops per hour" nameWidth="8.5rem" valueWidth="4.6rem" rows={h.lines.map((l, i) => ({ part: part[i], key: l.name, name: l.name, value: l.value, shown: fmt(l.value, 1) }))} />
      <p className={c.small} style={{ marginTop: 10 }}>{some(h.items, 'drop', 0)} in all.{rare !== undefined && h.rareTarget !== undefined ? ` Rare gear lands at ${fmt(rare, 1)} an hour against a target of ${fmt(h.rareTarget)}.` : ''}</p>
      {x.dryStreak ? <p className={c.small} style={{ marginTop: 6 }}>After {x.dryStreak.threshold} kills in a row without a rare, every further dry kill adds {x.dryStreak.ramp}% magic find, up to {x.dryStreak.cap}%.</p> : null}
    </Section>
  );
}

function AllTables({ x, me, onOpen }: { x: LootSheet; me: string; onOpen: (kind: string, key: string) => void }) {
  // A table whose chance nobody recorded has no column; how many is said below.
  const drawn = x.tables.flatMap((t) => (t.dropChance === undefined ? [] : [{ ...t, dropChance: t.dropChance }]));
  const missing = x.tables.length - drawn.length;
  const groups = [...RANKS.filter((r) => drawn.some((t) => t.rank === r)), ...new Set(drawn.map((t) => t.rank).filter((r) => !RANKS.includes(r)))]
    .map((r) => ({ r, rows: drawn.filter((t) => t.rank === r).sort((a, b) => a.dropChance - b.dropChance || (a.top ?? 0) - (b.top ?? 0)) }));
  const mine = drawn.find((t) => t.key === me);
  const rank = mine ? drawn.filter((t) => t.rank === mine.rank) : [];
  const share = (top: number | undefined) => (top === undefined ? 'rarity odds not recorded' : `${fmt(top)}% epic or legendary`);
  const level = mine ? rank.filter((t) => t.dropChance === mine.dropChance).length : 0;
  const more = mine ? rank.filter((t) => t.dropChance > mine.dropChance).length : 0;
  return (
    <Section title="Among all loot tables" count={count(x.tables.length, 'table')} dataRole="tables">
      <div className={s.groups} style={{ gridTemplateColumns: groups.map((g) => `minmax(0, ${g.rows.length}fr)`).join(' ') }}>
        {groups.map((g) => (
          <div key={g.r} className={s.group}>
            <div className={s.columns}>
              {g.rows.map((t) => (
                <Tooltip key={t.key} content={`${t.name}: ${fmt(t.dropChance)}% drop chance, ${share(t.top)}`}>
                <button type="button" aria-current={t.key === me ? 'true' : undefined} aria-label={`${t.name}, ${fmt(t.dropChance)}% drop chance`} onClick={() => { if (t.key !== me) onOpen('table', t.key); }}>
                  <i style={{ height: `${t.dropChance}%` }} />
                </button>
                </Tooltip>
              ))}
            </div>
            <small>{g.r}<br />{g.rows.length > 1 && g.rows[0].dropChance !== g.rows[g.rows.length - 1].dropChance ? `${fmt(g.rows[0].dropChance)} to ${fmt(g.rows[g.rows.length - 1].dropChance)}%` : `${fmt(g.rows[0].dropChance)}%`}</small>
          </div>
        ))}
      </div>
      {mine ? <p className={c.small} style={{ marginTop: 10 }}>Drop chance from the catalog rows. {mine.name} is the filled column: {rank.length > 1 && level === rank.length ? 'the same chance as every other' : more === 0 ? (level > 1 ? 'the joint highest' : 'the highest') : `${more} of ${rank.length - 1} higher`} {rank.length > 1 && level === rank.length ? '' : 'among '}{mine.rank.toLowerCase()} {rank.length > 1 && level === rank.length ? 'enemy' : 'enemies'}{mine.top === undefined ? '. Its rarity odds are not recorded' : `, with ${fmt(mine.top)}% of its drops epic or legendary`}.</p> : null}
      {missing ? <p className={c.small} style={{ marginTop: 6 }}>The chart is incomplete: {count(missing, 'table')} {missing === 1 ? 'has' : 'have'} no recorded drop chance and {missing === 1 ? 'is' : 'are'} not drawn{x.tables.some((t) => t.key === me && t.dropChance === undefined) ? ', this one among them' : ''}.</p> : null}
    </Section>
  );
}

export default function Loot({ x, me, onOpen }: { x: LootSheet; me: string; onOpen: (kind: string, key: string) => void }) {
  return (
    <>
      <div className={c.two}>
        <Odds x={x} />
        <div className={c.stackWide}><Drops x={x} onOpen={onOpen} />{x.drops ? null : <AllTables x={x} me={me} onOpen={onOpen} />}</div>
      </div>
      {x.classes?.length ? <Section title="Kinds of drop" count="from the worked design"><StatMarks labels={x.classes.map((k) => k.name)} marks={marks('row', 'kinds', x.classes.map((k) => k.name))}><StatStrip items={x.classes.map((k) => ({ label: k.name, value: `${fmt(k.pct)}%` }))} /></StatMarks></Section> : null}
      {x.drops ? <div className={x.perHour ? c.two : undefined}><Hour x={x} /><AllTables x={x} me={me} onOpen={onOpen} /></div> : null}
    </>
  );
}
