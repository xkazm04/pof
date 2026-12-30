'use client';

/**
 * The tech room: the checks the game runs on itself (`GameChecks`), then the measured indicators: each reading with a
 * target on one track whose middle tick is the target (misses first), the readings nobody set a target for, and beside
 * them the stack, open problems and the tech decisions. A reading opens to its note; a reading taken long before the
 * newest run says so.
 */
import type { ReactNode } from 'react';
import type { FloorL1 } from '@/lib/floor/types';
import { hallDate } from '../../hall/format';
import { fmt, norm } from '../model/text';
import { cssVars } from '../parts/cssVars';
import { Icon } from '../parts/Icon';
import { progress, type RoomDecision } from './decisionModel';
import { DecisionGroup, type DecisionRows } from './DecisionViews';
import { techModel, type Indicator } from './techModel';
import { checkMatches, GameChecks } from './GameChecks';
import { TrendLine } from './TrendLine';
import { showFocused } from './useInfoList';
import s from './tech.module.css';

/** A reading against its target, or a check's result: a verdict in a word, not a state (the check mark means Done). */
const State = ({ meets, words = ['Meets', 'Misses'] }: { meets: boolean; words?: readonly [string, string] }) => <span className={s.state} data-miss={!meets || undefined}><i aria-hidden="true">{meets ? '\u25CF' : '\u00D7'}</i>{meets ? words[0] : words[1]}</span>;

export function TechView({ collection, rows, all, decisions, query, info, none }: { collection: FloorL1; rows: DecisionRows; all: readonly RoomDecision[]; decisions: readonly RoomDecision[]; query: string; info: string; none: ReactNode }) {
  const m = techModel(collection);
  const hit = (x: Indicator) => !query || norm(`${x.label} ${x.device ?? ''} ${x.note ?? ''}`).includes(query);
  const byState = info === 'meets' || info === 'misses';
  const targets = m.targets.filter((x) => hit(x) && (info === 'all' || (byState && x.meets === (info === 'meets'))));
  const plain = info === 'all' ? m.plain.filter(hit) : [];
  const own = collection.checks, checks = own && info === 'all' ? own.items.filter((c) => checkMatches(c, query)) : [];
  /** Where the readings begin in the list the keys walk. */
  const from = checks.length;
  // Few readings: the stack joins them and the decisions get the other half, instead of a half-empty column.
  const sparse = m.targets.length + m.plain.length + (own?.items.length ?? 0) < 7;
  const stack = m.stack.length > 0 && <section><h2>Built with</h2><dl className={s.stack}>{m.stack.map((x) => <div key={x.label} data-hint={x.note}><dt>{x.label}</dt><dd>{x.value}</dd></div>)}</dl></section>;
  const judged = m.targets.filter((x) => x.meets !== undefined);
  const misses = judged.filter((x) => !x.meets).length;
  /** Nothing stands beside the readings, whatever is searched: they take the whole width instead of facing an empty card. */
  const alone = !all.length && !m.problems.length && (sparse || !stack);
  if ((query || info !== 'all') && !checks.length && !targets.length && !plain.length && !decisions.length) return none;
  return (
    <div className={s.tech} data-sparse={sparse || undefined} data-alone={alone || undefined}>
      <div className={s.pane} data-role="l1-scroller" data-count={from + targets.length + plain.length} onFocus={showFocused}>
        {own && info === 'all' && <GameChecks checks={own} shown={checks} />}
        {m.targets.length > 0 && (
          <section>
            <h2>Against targets<span>{misses ? `${misses} of ${judged.length} missed` : `all ${judged.length} met`}</span></h2>
            {grouped(targets, (x, i, inGroup) => <TargetLine key={x.id} x={x} pick={from + i} inGroup={inGroup} />)}
            {!targets.length && <p className={s.none}>{query ? 'No target has these words.' : 'None here with this filter.'}</p>}
          </section>
        )}
        {!m.targets.length && !plain.length && m.plain.length > 0 && <p className={s.none}>{query ? 'No reading has these words.' : 'None here with this filter.'}</p>}
        {plain.length > 0 && (
          <section>
            <h2>Measured, no target set<span>{plain.length}</span></h2>
            {grouped(plain, (x, i, inGroup) => (
              <details key={x.id} className={s.line} data-plain="">
                <summary data-pick={from + targets.length + i}>
                  {x.meets === undefined ? <span /> : <State meets={x.meets} words={['Passed', 'Failed']} />}
                  <Name x={x} inGroup={inGroup} />
                  <span className={s.value}>{x.meets === undefined && <>{x.shown}{x.unit && <small>{x.unit}</small>}</>}</span>
                  <When x={x} /><Icon name="more" size={14} />
                  {x.trend && <span className={s.over}><TrendLine trend={x.trend} /></span>}
                </summary>
                <p>{noteOf(x)}</p>
              </details>
            ))}
          </section>
        )}
        {sparse && stack}
      </div>
      {!alone && <div className={s.pane} data-role="l1-scroller" data-count={from + targets.length + plain.length + decisions.length} onFocus={showFocused}>
        {!sparse && stack}
        {m.problems.length > 0 && <section><h2>Open problems<span>{m.problems.length}</span></h2><ul className={s.problems}>{m.problems.map((x) => <li key={x}>{x}</li>)}</ul></section>}
        {decisions.length > 0 && <DecisionGroup rows={rows} title="Technology decisions" items={decisions} of={progress(all)} from={from + targets.length + plain.length} />}
      </div>}
    </div>
  );
}

/** The readings in order; an indicator read on several devices stands as one group under its name. */
function grouped(list: readonly Indicator[], line: (x: Indicator, i: number, inGroup: boolean) => ReactNode): ReactNode {
  const out: ReactNode[] = [];
  for (let i = 0; i < list.length;) {
    let end = i + 1;
    while (end < list.length && list[end].label === list[i].label) end++;
    const lines = list.slice(i, end).map((x, k) => line(x, i + k, end - i > 1));
    out.push(end - i > 1
      ? <div key={list[i].id} className={s.group} role="group" aria-label={list[i].label}><h3>{list[i].label}<span>{end - i} readings</span></h3>{lines}</div>
      : lines[0]);
    i = end;
  }
  return out;
}

/** A group already carries the indicator's name, so its readings are told apart by their device alone. */
const Name = ({ x, inGroup }: { x: Indicator; inGroup: boolean }) => (
  <b>{inGroup && x.device ? x.device : <>{x.label}{x.device && <span className={s.device}>{x.device}</span>}</>}</b>
);
const noteOf = (x: Indicator) => [x.behind ? `Read ${x.behind} days before the newest run.` : '', x.note ?? 'No note is recorded.'].filter(Boolean).join(' ');
const When = ({ x }: { x: Indicator }) => <span className={s.date}>{x.at ? hallDate(x.at) : 'No date'}{x.behind ? ', old' : ''}</span>;

function TargetLine({ x, pick, inGroup }: { x: Indicator; pick: number; inGroup: boolean }) {
  return (
    <details className={s.line} data-role="l1-indicator" data-said={x.target === undefined ? '' : undefined}>
      <summary data-pick={pick}>
        {x.meets === undefined ? <span /> : <State meets={x.meets} />}
        <span><Name x={x} inGroup={inGroup} /><When x={x} /></span>
        {x.target === undefined ? <span className={s.said}>{x.shown}{x.meets === undefined && x.unit ? ` ${x.unit}, no target set` : ''}</span> : (
          <>
            <span className={s.value}>{x.shown} <small>{x.unit}</small></span>
            <span className={s.track}>
              <span className={s.bar} data-miss={!x.meets || undefined} data-capped={x.capped || undefined} style={cssVars({ '--fill': String(x.fill ?? 0) })}><i /></span>
              <span className={s.words}><span>{x.verdict}</span><span>{x.better === 'higher' ? 'at least' : 'at most'} {fmt(x.target)}</span></span>
            </span>
          </>
        )}
        <Icon name="more" size={14} />
        {x.trend && <span className={s.over}><TrendLine trend={x.trend} /></span>}
      </summary>
      <p>{noteOf(x)}</p>
    </details>
  );
}
