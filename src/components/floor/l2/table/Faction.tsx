'use client';

/** A faction: the standing ladder (pick a rung to hear how they greet you and what it grants), and every act that moves it. */
import { useState } from 'react';
import type { FactionSheet } from '@/lib/floor/model/l2/tableSheets';
import { marks } from '@/lib/floor/partKeys';
import { count } from '../../hall/format';
import { usePart } from '../usePart';
import { Section } from '../parts';
import { fmt } from './common/Bars';
import c from './common/Rules.module.css';
import s from './Sheets.module.css';

const pts = (n: number | undefined) => (n === undefined ? 'not recorded' : fmt(n).replace('-', '\u2212'));
/** What a rank trades at: no discount written is not the list price. */
const trading = (r: FactionSheet['ladder'][number]) =>
  (r.trade === undefined ? 'Trade not recorded' : !r.trade ? 'No trade' : r.discountPct === undefined ? 'Discount not recorded' : r.discountPct ? `${r.discountPct}% off` : 'List price');

export default function Faction({ x, onOpen }: { x: FactionSheet; onOpen: (kind: string, key: string) => void }) {
  const start = Math.max(0, x.ladder.findIndex((t) => t.from !== undefined && t.to !== undefined && t.from <= 0 && t.to >= 0));
  const ranks = marks('row', 'ranks', x.ladder.map((r) => r.tier));
  // A link that names a rank opens on it.
  const [chosen] = usePart();
  const [at, setAt] = useState(() => (ranks.includes(chosen) ? ranks.indexOf(chosen) : start));
  const move = marks('row', 'moves', x.moves.map((m) => m.action));
  const member = marks('row', 'members', x.members.map((m) => m.name));
  const t = x.ladder[at];
  const top = Math.max(...x.moves.filter((m) => !m.sets).map((m) => Math.abs(m.delta ?? 0)), 1);
  const unscored = x.moves.filter((m) => m.delta === undefined).length;
  return (
    <>
      <Section title="Standing ladder" count={x.ladder.length ? `${count(x.ladder.length, 'rank')}, in points` : undefined} dataRole="ladder">
        {t ? (
          <>
            <div className={s.rungs} role="group" aria-label="Standing">
              {x.ladder.map((r, i) => (
                <button key={r.tier} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
                  <b>{r.tier}</b><small>{pts(r.from)}<br />to {pts(r.to)}</small><small>{trading(r)}</small>
                </button>
              ))}
            </div>
            <div className={s.rung} aria-live="polite" data-part={ranks[at]}>
              <div>{t.greeting ? <><p className={s.greet}>{'\u201C'}{t.greeting}{'\u201D'}</p><small>How they greet you{t.mood ? `, ${t.mood}` : ''}</small></> : <p>No greeting is written for this rank.</p>}</div>
              <div>
                {t.label ? <p><b>{t.label}</b></p> : null}
                {t.reward ? <p>{t.reward}</p> : null}
                {t.decayPerDay ? <p>Fades by {count(t.decayPerDay, 'point')} a day.</p> : null}
                {t.decayPerDay === undefined ? <p>Whether it fades with time is not recorded.</p> : null}
              </div>
            </div>
          </>
        ) : <p className={c.lead}>No ranks are written yet.</p>}
      </Section>
      <Section title="What moves it" count={x.moves.length ? count(x.moves.length, 'act') : undefined} dataRole="moves">
        {x.moves.length ? null : <p className={c.lead}>Nothing is written that raises or lowers it.</p>}
        <ul className={s.moves} hidden={!x.moves.length}>
          {x.moves.map((m, i) => (
            <li key={m.action} data-part={move[i]}>
              <span>{m.action}<small>{[m.often, m.from ? `from ${m.from} up` : undefined].filter(Boolean).join('; ')}</small></span>
              <span className={s.diverge} aria-hidden="true">{m.sets || !m.delta ? null : <i data-up={m.delta > 0 || undefined} data-down={m.delta < 0 || undefined} style={{ width: `${(Math.abs(m.delta) / top) * 50}%` }} />}</span>
              <b>{m.delta === undefined ? 'not recorded' : m.sets ? `to ${pts(m.delta)}` : m.delta === 0 ? 'no points' : `${m.delta > 0 ? '+' : ''}${pts(m.delta)}`}</b>
            </li>
          ))}
        </ul>
        {x.moves.length ? <p className={c.small} style={{ marginTop: 10 }}>Right of the line gains standing, left loses it. {'\u201C'}To{'\u201D'} means the act sets the score, whatever it was before.</p> : null}
        {unscored ? <p className={c.small} style={{ marginTop: 6 }}>The picture is incomplete: {count(unscored, 'act')} {unscored === 1 ? 'has' : 'have'} no recorded points.</p> : null}
      </Section>
      {x.members.length ? (
        <Section title="Who speaks for them" count={x.members.length}>
          <div className={c.scrollX}>
            <table className={c.table} aria-label="Members">
              <thead><tr><th scope="col">Name</th><th scope="col" data-left="">Role</th><th scope="col" data-left="">Where</th></tr></thead>
              <tbody>{x.members.map((m, i) => <tr key={m.name} data-part={member[i]}><td>{m.ref ? <button type="button" className={c.inline} onClick={() => onOpen(m.ref?.kind ?? '', m.ref?.key ?? '')}>{m.name}</button> : <b>{m.name}</b>}</td><td data-left="">{m.role}</td><td data-left="">{m.post}</td></tr>)}</tbody>
            </table>
          </div>
        </Section>
      ) : null}
    </>
  );
}
