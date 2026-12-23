'use client';

/** The model spend: the whole studio's bill, said so first, then where it went (by task) and when (by day). */
import type { FloorL1 } from '@/lib/floor/types';
import { hallDate } from '../../hall/format';
import { fmt, norm } from '../model/text';
import { cssVars } from '../parts/cssVars';
import { progress, type RoomDecision } from './decisionModel';
import { DecisionGroup, type DecisionRows } from './DecisionViews';
import { showFocused } from './useInfoList';
import { big, spendModel, usd, type SpendRow } from './spendModel';
import s from './spend.module.css';

const Bar = ({ r, max }: { r: SpendRow; max: number }) => <span className={s.bar} aria-hidden="true" style={cssVars({ '--fill': String(max ? r.usd / max : 0) })}><i /></span>;

export function SpendView({ collection, rows, all, decisions, query }: { collection: FloorL1; rows: DecisionRows; all: readonly RoomDecision[]; decisions: readonly RoomDecision[]; query: string }) {
  const m = spendModel(collection);
  const tasks = m.tasks.filter((t) => !query || norm(`${t.label} ${t.what ?? ''}`).includes(query));
  const days = [...m.days].reverse().filter((d) => !query || norm(`${d.label} ${hallDate(d.label)}`).includes(query));
  const rest = m.rest.filter((t) => !query || norm(t).includes(query));
  const maxTask = Math.max(0, ...m.tasks.map((t) => t.usd));
  const maxDay = Math.max(0, ...m.days.map((d) => d.usd));
  return (
    <div className={s.spend}>
      <header className={s.head}>
        {m.usd !== undefined && <div><b>{usd(m.usd)}</b><span>spent so far</span></div>}
        {m.runs !== undefined && <div><b>{fmt(m.runs)}</b><span>model runs</span></div>}
        {m.usd !== undefined && m.runs ? <div><b>{usd(m.usd / m.runs)}</b><span>average run</span></div> : null}
        {m.tokens !== undefined && <div><b>{big(m.tokens)}</b><span>tokens written</span></div>}
        <p><strong>This is the whole studio, not this game.</strong>Runs are not recorded per game, so the share of this one is unknown.</p>
      </header>
      <section className={s.pane} data-role="l1-scroller" data-count={decisions.length} onFocus={showFocused}>
        <h2>By task</h2>
        {tasks.length ? <ul className={s.rows}>{tasks.map((t) => (
          <li key={t.key}><span><b>{t.label}</b>{t.what && <small>{t.what}</small>}</span><Bar r={t} max={maxTask} /><span className={s.money}>{usd(t.usd)}</span><span className={s.runs}>{fmt(t.runs)} {t.runs === 1 ? 'run' : 'runs'}</span></li>
        ))}</ul> : <p className={s.none}>No task recorded{query ? ' with these words' : ''}.</p>}
        {rest.length > 0 && <><h2>Recorded without an amount</h2><ul className={s.rows}>{rest.map((t) => <li key={t}><span style={{ gridColumn: '1 / -1' }}>{t}</span></li>)}</ul></>}
        {decisions.length > 0 && <DecisionGroup rows={rows} title="Decisions about models" items={decisions} of={progress(all)} />}
      </section>
      <section className={s.pane}>
        <h2>By day<span>the latest {m.days.length} days with any spend</span></h2>
        {days.length ? <ul className={`${s.rows} ${s.days}`}>{days.map((d) => (
          <li key={d.key}><b>{hallDate(d.label)} {d.label.slice(0, 4)}</b><Bar r={d} max={maxDay} /><span className={s.money}>{usd(d.usd)}</span><span className={s.runs}>{fmt(d.runs)} {d.runs === 1 ? 'run' : 'runs'}</span></li>
        ))}</ul> : <p className={s.none}>No day recorded{query ? ' with these words' : ''}.</p>}
      </section>
    </div>
  );
}
