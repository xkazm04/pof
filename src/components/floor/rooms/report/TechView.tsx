'use client';

/**
 * The tech room as measured indicators: each reading with a target on one track whose middle tick is the target (misses
 * first), the readings nobody set a target for, and beside them the stack, open problems and the tech decisions. A
 * reading opens to its note; a reading taken long before the newest run says so.
 */
import type { FloorL1 } from '@/lib/floor/types';
import { hallDate } from '../../hall/format';
import { fmt, norm } from '../model/text';
import { cssVars } from '../parts/cssVars';
import { Icon } from '../parts/Icon';
import type { RoomDecision } from './decisionModel';
import { DecisionGroup } from './DecisionViews';
import { techModel, type Indicator } from './techModel';
import s from './tech.module.css';

const State = ({ meets, words = ['Meets', 'Misses'] }: { meets: boolean; words?: readonly [string, string] }) => <span className={s.state} data-miss={!meets || undefined}><i aria-hidden="true">{meets ? '\u2713' : '\u00D7'}</i>{meets ? words[0] : words[1]}</span>;

export function TechView({ collection, decisions, query, info }: { collection: FloorL1; decisions: readonly RoomDecision[]; query: string; info: string }) {
  const m = techModel(collection);
  const hit = (x: Indicator) => !query || norm(`${x.label} ${x.note ?? ''}`).includes(query);
  const byState = info === 'meets' || info === 'misses';
  const targets = m.targets.filter((x) => hit(x) && (info === 'all' || (byState && x.meets === (info === 'meets'))));
  const plain = info === 'all' ? m.plain.filter(hit) : [];
  // Few readings: the stack joins them and the decisions get the other half, instead of a half-empty column.
  const sparse = m.targets.length + m.plain.length < 7;
  const stack = m.stack.length > 0 && <section><h2>Built with</h2><dl className={s.stack}>{m.stack.map((x) => <div key={x.label} data-hint={x.note}><dt>{x.label}</dt><dd>{x.value}</dd></div>)}</dl></section>;
  const misses = m.targets.filter((x) => !x.meets).length;
  return (
    <div className={s.tech} data-sparse={sparse || undefined}>
      <div className={s.pane}>
        {m.targets.length > 0 && (
          <section>
            <h2>Against targets<span>{misses ? `${misses} of ${m.targets.length} missed` : `all ${m.targets.length} met`}</span></h2>
            {targets.map((x) => <TargetLine key={x.id} x={x} />)}
            {!targets.length && <p className={s.none}>None here with this filter.</p>}
          </section>
        )}
        {plain.length > 0 && (
          <section>
            <h2>Measured, no target set<span>{plain.length}</span></h2>
            {plain.map((x) => (
              <details key={x.id} className={s.line} data-plain="">
                <summary>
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
      <div className={s.pane}>
        {!sparse && stack}
        {m.problems.length > 0 && <section><h2>Open problems<span>{m.problems.length}</span></h2><ul className={s.problems}>{m.problems.map((x) => <li key={x}>{x}</li>)}</ul></section>}
        {decisions.length > 0 && <DecisionGroup room={collection.node} title="Technology decisions" items={decisions} />}
      </div>
    </div>
  );
}

const noteOf = (x: Indicator) => [x.behind ? `Read ${x.behind} days before the newest run.` : '', x.note ?? 'No note is recorded.'].filter(Boolean).join(' ');
const When = ({ x }: { x: Indicator }) => <span className={s.date}>{x.at ? hallDate(x.at) : 'No date'}{x.behind ? ', old' : ''}</span>;

function TargetLine({ x }: { x: Indicator }) {
  return (
    <details className={s.line} data-role="l1-indicator">
      <summary>
        <State meets={Boolean(x.meets)} />
        <span><b>{x.label}</b><When x={x} /></span>
        {x.target === undefined ? <span>{x.shown}</span> : (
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
