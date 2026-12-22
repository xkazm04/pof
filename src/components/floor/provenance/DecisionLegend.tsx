/**
 * The decision ladder's legend (B4): every rung from Not started to Proven in order, then the two states that are not
 * rungs, each with its glyph, the Hall's word and its one-line meaning. The current state is marked. Folded by default
 * so it never takes the page's room.
 */
import { DECISION_STATE, type DecisionState } from '@/lib/floor/states';
import { DECISION_LADDER, OFF_LADDER, decisionStateWords } from '@/lib/floor/provenance';
import s from './Provenance.module.css';

function Rung({ state, current }: { state: DecisionState; current?: DecisionState }) {
  const w = decisionStateWords(state);
  return (
    <li data-state={state} aria-current={state === current ? 'step' : undefined}>
      <i aria-hidden="true">{DECISION_STATE[state].glyph}</i>
      <b>{w.label}</b>
      <span>{w.meaning}</span>
    </li>
  );
}

export function DecisionLegend({ current }: { current?: DecisionState }) {
  return (
    <details className={s.legend} data-testid="decision-legend">
      <summary>What the states mean</summary>
      <ol aria-label="Decision ladder, lowest first">{DECISION_LADDER.map((x) => <Rung key={x} state={x} current={current} />)}</ol>
      <p>Not rungs</p>
      <ul aria-label="States off the ladder">{OFF_LADDER.map((x) => <Rung key={x} state={x} current={current} />)}</ul>
    </details>
  );
}
