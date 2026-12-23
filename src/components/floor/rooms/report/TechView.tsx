'use client';

/**
 * The tech room as measured indicators: each reading with a target on one track whose middle tick is the target (misses
 * first), the readings nobody set a target for, and beside them the stack, open problems and the tech decisions. A
 * reading opens to its note; a reading taken long before the newest run says so.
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
import { showFocused } from './useInfoList';
import s from './tech.module.css';

/** A reading against its target, or a check's result: a verdict in a word, not a state (the check mark means Done). */
const State = ({ meets, words = ['Meets', 'Misses'] }: { meets: boolean; words?: readonly [string, string] }) => <span className={s.state} data-miss={!meets || undefined}><i aria-hidden="true">{meets ? '\u25CF' : '\u00D7'}</i>{meets ? words[0] : words[1]}</span>;

export function TechView({ collection, rows, all, decisions, query, info, none }: { collection: FloorL1; rows: DecisionRows; all: readonly RoomDecision[]; decisions: readonly RoomDecision[]; query: string; info: string; none: ReactNode }) {
  const m = techModel(collection);
  const hit = (x: Indicator) => !query || norm(`${x.label} ${x.note ?? ''}`).includes(query);
  const byState = info === 'meets' || info === 'misses';
  const targets = m.targets.filter((x) => hit(x) && (info === 'all' || (byState && x.meets === (info === 'meets'))));
  const plain = info === 'all' ? m.plain.filter(hit) : [];
  // Few readings: the stack joins them and the decisions get the other half, instead of a half-empty column.
  const sparse = m.targets.length + m.plain.length < 7;
  const stack = m.stack.length > 0 && <section><h2>Built with</h2><dl className={s.stack}>{m.stack.map((x) => <div key={x.label} data-hint={x.note}><dt>{x.label}</dt><dd>{x.value}</dd></div>)}</dl></section>;
  const misses = m.targets.filter((x) => !x.meets).length;
  if ((query || info !== 'all') && !targets.length && !plain.length && !decisions.length) return none;
  return (
    <div className={s.tech} data-sparse={sparse || undefined}>
      <div className={s.pane} data-role="l1-scroller" data-count={targets.length + plain.length} onFocus={showFocused}>
        {m.targets.length > 0 && (
          <section>
            <h2>Against targets<span>{misses ? `${misses} of ${m.targets.length} missed` : `all ${m.targets.length} met`}</span></h2>
            {targets.map((x, i) => <TargetLine key={x.id} x={x} pick={i} />)}
            {!targets.length && <p className={s.none}>{query ? 'No target has these words.' : 'None here with this filter.'}</p>}
          </section>
        )}
        {!m.targets.length && !plain.length && m.plain.length > 0 && <p className={s.none}>{query ? 'No reading has these words.' : 'None here with this filter.'}</p>}
        {plain.length > 0 && (
          <section>
            <h2>Measured, no target set<span>{plain.length}</span></h2>
            {plain.map((x, i) => (
              <details key={x.id} className={s.line} data-plain="">
                <summary data-pick={targets.length + i}>
                  {x.meets === undefined ? <span /> : <State meets={x.meets} words={['Passed', 'Failed']} />}
                  <b>{x.label}</b>
                  <span className={s.value}>{x.meets === undefined && <>{x.shown}{x.unit && <small>{x.unit}</small>}</>}</span>
                  <When x={x} /><Icon name="more" size={14} />
                </summary>
                <p>{noteOf(x)}</p>
              </details>
            ))}
          </section>
        )}
        {sparse && stack}
      </div>
      <div className={s.pane} data-role="l1-scroller" data-count={targets.length + plain.length + decisions.length} onFocus={showFocused}>
        {!sparse && stack}
        {m.problems.length > 0 && <section><h2>Open problems<span>{m.problems.length}</span></h2><ul className={s.problems}>{m.problems.map((x) => <li key={x}>{x}</li>)}</ul></section>}
        {decisions.length > 0 && <DecisionGroup rows={rows} title="Technology decisions" items={decisions} of={progress(all)} from={targets.length + plain.length} />}
      </div>
    </div>
  );
}

const noteOf = (x: Indicator) => [x.behind ? `Read ${x.behind} days before the newest run.` : '', x.note ?? 'No note is recorded.'].filter(Boolean).join(' ');
const When = ({ x }: { x: Indicator }) => <span className={s.date}>{x.at ? hallDate(x.at) : 'No date'}{x.behind ? ', old' : ''}</span>;

function TargetLine({ x, pick }: { x: Indicator; pick: number }) {
  return (
    <details className={s.line} data-role="l1-indicator" data-said={x.target === undefined ? '' : undefined}>
      <summary data-pick={pick}>
        <State meets={Boolean(x.meets)} />
        <span><b>{x.label}</b><When x={x} /></span>
        {x.target === undefined ? <span className={s.said}>{x.shown}</span> : (
          <>
            <span className={s.value}>{x.shown} <small>{x.unit}</small></span>
            <span className={s.track}>
              <span className={s.bar} data-miss={!x.meets || undefined} data-capped={x.capped || undefined} style={cssVars({ '--fill': String(x.fill ?? 0) })}><i /></span>
              <span className={s.words}><span>{x.verdict}</span><span>{x.better === 'higher' ? 'at least' : 'at most'} {fmt(x.target)}</span></span>
            </span>
          </>
        )}
        <Icon name="more" size={14} />
      </summary>
      <p>{noteOf(x)}</p>
    </details>
  );
}
