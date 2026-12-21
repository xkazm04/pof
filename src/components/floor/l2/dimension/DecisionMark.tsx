/** A decision's state as a mark and its word, and one decision as a row that opens its page. */
import type { DimensionRef } from '@/lib/floor/model/l2/dimension';
import { DECISION_STATE, type DecisionState } from '@/lib/floor/states';
import { Icon } from '../../media/Icon';
import s from './dimension.module.css';

/** `bare`: the word is for screen readers only (the row's title shows it). */
export function DecisionMark({ state, bare }: { state: DecisionState; bare?: boolean }) {
  const look = DECISION_STATE[state];
  return (
    <span className={s.mark} data-state={state}>
      <i aria-hidden="true">{look.glyph}</i><span className={bare ? s.srOnly : undefined}>{look.word}</span>
    </span>
  );
}

export function DecisionRow({ r, onOpen }: { r: DimensionRef; onOpen: (r: DimensionRef) => void }) {
  return (
    <button type="button" className={s.row} onClick={() => onOpen(r)}>
      <b>{r.label}</b><DecisionMark state={r.state} /><Icon name="right" size={14} />
    </button>
  );
}
