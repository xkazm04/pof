'use client';

/**
 * An affix: its tiers on one value axis, and what an item of a chosen level can actually roll. The odds are derived:
 * a tier's weight over the weights of every tier of this affix open at that level.
 */
import { useState } from 'react';
import type { AffixSheet } from '@/lib/floor/model/l2/tableSheets';
import { count } from '../../hall/format';
import { Chips, Section, StateLine } from '../parts';
import { fmt } from './common/Bars';
import { marks } from '@/lib/floor/partKeys';
import c from './common/Rules.module.css';
import s from './Sheets.module.css';

const GRADE = {
  full: { state: 'done', label: 'Carries over', text: 'This game has the same stat.' },
  approximate: { state: 'partial', label: 'Carries over in part', text: 'The nearest stat here works a little differently.' },
  dropped: { state: 'missing', label: 'Has no match', text: 'This game has nothing for it to change.' },
} as const;

/** "Armor" in the reference is the item class; the page speaks one English. */
const itemWord = (x: string): string => (x === 'Armor' ? 'Armour' : x === 'Misc' ? 'Rings and amulets' : x);

export default function Affix({ x }: { x: AffixSheet }) {
  const top = Math.max(...x.tiers.map((t) => t.max ?? 0), 1);
  const lastOpen = Math.max(...x.tiers.map((t) => t.opensAt), 1);
  const cap = Math.max(20, Math.ceil((lastOpen + 5) / 10) * 10);
  const [level, setLevel] = useState(Math.round(cap / 2));
  const open = x.tiers.filter((t) => t.opensAt <= level);
  // Odds are shares of every open tier's weight: with one missing, none can be worked out.
  const unweighed = open.some((t) => t.weight === undefined);
  const total = unweighed ? 0 : open.reduce((a, t) => a + (t.weight ?? 0), 0);
  const u = x.unit === '%' ? '%' : '';
  const sign = x.unit === '\u00d7' ? '\u00d7' : x.lowers ? '\u2212' : '+';
  const val = (n: number) => `${sign}${fmt(n)}${u}`;
  const part = marks('row', 'tiers', x.tiers.map((t) => t.name));
  const sameOn = x.tiers.every((t) => (t.on ?? []).join() === (x.tiers[0]?.on ?? []).join());
  return (
    <>
      <Section title="Tier ladder" count={x.tiers.length ? count(x.tiers.length, 'tier') : undefined} dataRole="ladder">
        {x.tiers.length ? <>
        <label className={s.level}>
          <span>On an item of level</span>
          <input type="range" min={1} max={cap} value={level} onChange={(e) => setLevel(Number(e.target.value))} aria-valuetext={`Item level ${level}, ${open.length} of ${count(x.tiers.length, 'tier')} can roll`} />
          <output>{level}</output>
        </label>
        <p className={c.small} style={{ margin: '10px 0 12px' }} aria-live="polite">
          {open.length ? `${open.length} of ${count(x.tiers.length, 'tier')} can roll at this level.` : `Nothing can roll yet. The first tier opens at level ${Math.min(...x.tiers.map((t) => t.opensAt))}.`}
          {unweighed && open.some((t) => t.weight !== undefined) ? ' A weight is not recorded, so the odds can not be worked out.' : ''}
          {total > 0 && open.length > 1 ? ' The odds are among the open tiers of this affix, from their weights.' : ''}
        </p>
        <ol className={s.ladder}>
          <li aria-hidden="true"><span>Tier</span><span>Opens at</span><span>{x.flag ? 'Effect' : `${x.stat}, from 0 to ${x.lowers ? val(top) : `${fmt(top)}${u}`}`}</span><span>Odds at level {level}</span></li>
          {x.tiers.map((t, i) => {
            const on = t.opensAt <= level;
            const p = on && total > 0 && t.weight !== undefined ? (t.weight / total) * 100 : undefined;
            const [a, b] = [((t.min ?? 0) / top) * 100, ((t.max ?? 0) / top) * 100];
            return (
              <li key={`${t.name}${i}`} data-part={part[i]} data-closed={on ? undefined : ''}>
                <span><b>{t.name}</b>{!sameOn && t.on ? <small>{t.on.map(itemWord).join(', ')}</small> : null}{t.alignment ? <small>{t.alignment} alignment</small> : null}</span>
                <span>level {t.opensAt}</span>
                {t.min !== undefined && t.max !== undefined ? (
                  <span className={s.range}>
                    <i style={{ left: `${a}%`, width: `${Math.max(0, b - a)}%` }} />
                    <span data-end={b > 62 ? '' : undefined} style={{ left: b > 62 ? `${b}%` : `${a}%` }}>{t.min === t.max ? val(t.min) : `${val(t.min)} to ${x.lowers ? val(t.max) : `${fmt(t.max)}${u}`}`}</span>
                  </span>
                ) : <span>{x.stat}</span>}
                <span className={s.odds}>{p !== undefined ? <><i style={{ width: `${p}%` }} /><b>{fmt(p, 1)}%</b></> : <small>{on ? (t.weight === undefined ? 'No weight' : 'Not known') : 'Closed'}</small>}</span>
              </li>
            );
          })}
        </ol>
        </> : <p className={c.lead}>No tiers are written yet, so nothing says how strong it gets or on which items it opens.</p>}
      </Section>
      <div className={c.two}>
        <Section title="Where it can appear">
          {x.spawnsOn.length ? <Chips items={x.spawnsOn.map(itemWord)} /> : <p className={c.lead}>No item class is named yet.</p>}
          {x.minRarity ? <p className={c.small} style={{ marginTop: 10 }}>From rarity {x.minRarity} upward.</p> : null}
        </Section>
        {x.carry ? (
          <Section title="In this game">
            <StateLine state={GRADE[x.carry.grade].state} label={GRADE[x.carry.grade].label}>{x.carry.targets.length ? `${GRADE[x.carry.grade].text} It would change ${x.carry.targets.join(', ')}.` : GRADE[x.carry.grade].text}</StateLine>
            <p className={c.small}>{x.carry.reason.charAt(0).toUpperCase() + x.carry.reason.slice(1)}.</p>
          </Section>
        ) : <Section title="What it changes"><p className={c.lead}><b>{x.stat}</b>. Each tier rolls an amount from its own range.</p></Section>}
      </div>
    </>
  );
}
