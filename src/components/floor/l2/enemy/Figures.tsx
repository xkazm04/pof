/** The enemy's figures on the range the game's other enemies span, with one rival to compare against. */
import { useState } from 'react';
import type { EnemyFigure } from '@/lib/floor/model/l2/enemy';
import { placeIn, rankWords } from './geometry';
import s from './enemy.module.css';

const val = (f: EnemyFigure, v: number) => `${v}${f.unit ? ` ${v === 1 ? f.unit.replace(/^hits$/, 'hit') : f.unit}` : ''}`;
const named = (list: EnemyFigure['others'], many: string) => (list.length > 1 ? `${list.length} ${many}` : list.map((x) => x.name).join(', '));

export function Figures({ id, name, figures, one = 'enemy', many = 'enemies', short }: { id: string; name: string; figures: readonly EnemyFigure[]; one?: string; many?: string; /** Its attack starts from farther away than it reaches. */ short?: boolean }) {
  const [rival, setRival] = useState('');
  const rivals = [...new Map(figures.flatMap((f) => f.others).filter((o) => o.id !== id).map((o) => [o.id, o.name]))].sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <>
      {rivals.length ? (
        <label className={s.pick}>Compare with
          <select value={rival} onChange={(e) => setRival(e.currentTarget.value)}>
            <option value="">{rivals.length === 1 ? `the other ${one}` : `all ${rivals.length} others`}</option>
            {rivals.map(([rid, n]) => <option key={rid} value={rid}>{n}</option>)}
          </select>
        </label>
      ) : null}
      <div className={s.figures}>
        {figures.map((f) => {
          const values = f.others.map((o) => o.value);
          const min = Math.min(...values), max = Math.max(...values);
          const at = (v: number) => ({ left: `${placeIn(v, min, max) * 100}%` });
          const them = f.others.find((o) => o.id === rival);
          const alone = !f.others.some((o) => o.id !== id);
          return (
            <section key={f.key} className={s.figure}>
              <header><h3>{f.label}</h3><b>{f.value}{f.unit ? <i>{f.value === 1 ? f.unit.replace(/^hits$/, 'hit') : f.unit}</i> : null}</b></header>
              {f.note ? <p className={s.note} data-warn={short && f.key === 'reach' ? '' : undefined}>{f.note}</p> : null}
              {alone ? <div className={s.versus}>No other {one} has this figure.</div> : <div className={s.track} role="img" aria-label={`${name}: ${val(f, f.value)}. ${rankWords(f.value, f.others, one)}.`}>
                {f.others.filter((o) => o.id !== id).map((o) => <span key={o.id} style={at(o.value)} title={`${o.name}: ${val(f, o.value)}`} />)}
                {them ? <span className={s.them} style={at(them.value)} title={`${them.name}: ${val(f, them.value)}`} /> : null}
                <span className={s.me} style={at(f.value)} />
              </div>}
              {alone ? null : them
                ? <div className={s.versus}>{them.name}: {val(f, them.value)}</div>
                : <div className={s.ends}><span>{val(f, min)} {'\u00B7'} {named(f.others.filter((o) => o.value === min), many)}</span><span>{val(f, max)} {'\u00B7'} {named(f.others.filter((o) => o.value === max), many)}</span></div>}
            </section>
          );
        })}
      </div>
    </>
  );
}
