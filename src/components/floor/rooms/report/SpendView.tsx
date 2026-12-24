'use client';

/** The model spend: the studio's bill, this game's known share of it, then where it went (by task) and when (by day). */
import type { FloorL1 } from '@/lib/floor/types';
import { hallDate } from '../../hall/format';
import { fmt, norm } from '../model/text';
import { cssVars } from '../parts/cssVars';
import { progress, type RoomDecision } from './decisionModel';
import { DecisionGroup, type DecisionRows } from './DecisionViews';
import { showFocused } from './useInfoList';
import { big, spendModel, usd, type Amount, type SpendRow } from './spendModel';
import s from './spend.module.css';

const Bar = ({ r, max }: { r: SpendRow; max: number }) => <span className={s.bar} aria-hidden="true" style={cssVars({ '--fill': String(max ? r.usd / max : 0) })}><i /></span>;

const amount = (a: Amount) => (typeof a === 'number' ? usd(a) : a);
const price = (r: SpendRow) => (r.noCost ? 'cost not known' : usd(r.usd));
const counted = (r: SpendRow) => `${fmt(r.runs)} ${r.runs === 1 ? 'run' : 'runs'}${r.unknown && !r.noCost ? `, ${fmt(r.unknown)} not priced` : ''}`;

export function SpendView({ collection, rows, all, decisions, query }: { collection: FloorL1; rows: DecisionRows; all: readonly RoomDecision[]; decisions: readonly RoomDecision[]; query: string }) {
  const m = spendModel(collection);
  const tasks = m.tasks.filter((t) => !query || norm(`${t.label} ${t.what ?? ''}`).includes(query));
  const days = [...m.days].reverse().filter((d) => !query || norm(`${d.label} ${hallDate(d.label)}`).includes(query));
  const rest = m.rest.filter((t) => !query || norm(t).includes(query));
  /** Averages use only the runs with a known cost. */
  const priced = (m.runs ?? 0) - (m.unknown ?? 0);
  const maxTask = Math.max(0, ...m.tasks.map((t) => t.usd));
  const maxDay = Math.max(0, ...m.days.map((d) => d.usd));
  return (
    <div className={s.spend}>
      <header className={s.head}>
        {m.usd !== undefined && <div><b>{amount(m.usd)}</b><span>the whole studio so far</span></div>}
        {m.game !== undefined && <div><b>{amount(m.game)}</b><span>this game{m.gameRuns ? `, ${fmt(m.gameRuns)} ${m.gameRuns === 1 ? 'run' : 'runs'} that name it` : ''}</span></div>}
        {m.unnamed !== undefined && <div><b>{amount(m.unnamed)}</b><span>names no game</span></div>}
        {m.runs !== undefined && <div><b>{fmt(m.runs)}</b><span>model runs</span></div>}
        {typeof m.usd === 'number' && priced > 0 ? <div><b>{usd(m.usd / priced)}</b><span>average priced run</span></div> : null}
        {m.unknown ? <div><b>{fmt(m.unknown)}</b><span>runs, cost not known</span></div> : null}
        {m.tokens !== undefined && <div><b>{big(m.tokens)}</b><span>tokens written</span></div>}
        <p><strong>{"The studio's log, not this game's whole cost."}</strong>{collection.partial}{m.seenTokens ? ` Runs with no price had written ${big(m.seenTokens)} tokens or more before they stopped.` : ''}</p>
      </header>
      <section className={s.pane} data-role="l1-scroller" data-count={decisions.length} onFocus={showFocused}>
        <h2>By task</h2>
        {tasks.length ? <ul className={s.rows}>{tasks.map((t) => (
          <li key={t.key}><span><b>{t.label}</b>{t.what && <small>{t.what}</small>}</span><Bar r={t} max={maxTask} /><span className={s.money}>{price(t)}</span><span className={s.runs}>{counted(t)}</span></li>
        ))}</ul> : <p className={s.none}>No task recorded{query ? ' with these words' : ''}.</p>}
        {rest.length > 0 && <><h2>Recorded without an amount</h2><ul className={s.rows}>{rest.map((t) => <li key={t}><span style={{ gridColumn: '1 / -1' }}>{t}</span></li>)}</ul></>}
        {decisions.length > 0 && <DecisionGroup rows={rows} title="Decisions about models" items={decisions} of={progress(all)} />}
      </section>
      <section className={s.pane}>
        <h2>By day<span>the latest {m.days.length} days with any spend</span></h2>
        {days.length ? <ul className={`${s.rows} ${s.days}`}>{days.map((d) => (
          <li key={d.key}><b>{hallDate(d.label)} {d.label.slice(0, 4)}</b><Bar r={d} max={maxDay} /><span className={s.money}>{price(d)}</span><span className={s.runs}>{counted(d)}</span></li>
        ))}</ul> : <p className={s.none}>No day recorded{query ? ' with these words' : ''}.</p>}
      </section>
    </div>
  );
}
