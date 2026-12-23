/**
 * A coverage state as a mark and a word (the prototype's `catalog.js` `dot`/`word`/`key`/`pill`; Q0 D03, D06): the
 * glyph and word come from the one state module, the drawing (ring, half fill, check disc) from tokens. Never colour
 * alone: every mark carries its word, or its word is the cell's accessible name.
 */
import { COVERAGE_STATE, DECISION_STATE, normalizeState, type CoverageState } from '@/lib/floor/states';
import { cap } from '../model/text';
import s from './stateMark.module.css';

/** The drawn states keep their glyph out of the disc (the ring and the half fill are the glyph). */
const DRAWN: ReadonlySet<CoverageState> = new Set(['missing', 'partial']);

export function StateDot({ state }: { state: CoverageState }) {
  return (
    <i aria-hidden="true" className={s.dot} data-state={state}>
      {DRAWN.has(state) ? null : COVERAGE_STATE[state].glyph}
    </i>
  );
}

/**
 * A coverage cell word: mark + word, coloured by the state's role. `raw` is the source's word. `quiet`: in a long
 * table Missing is the usual case, so its mark stands faint and its word shows on hover and focus; a screen reader
 * always reads it, and the table's head says what the mark means.
 */
export function StateWord({ raw, className, role, quiet }: { raw: string | undefined; className?: string; role?: string; quiet?: boolean }) {
  const st = normalizeState(raw);
  return (
    <span className={className ? `${s.state} ${className}` : s.state} data-state={st} data-role={role} data-quiet={quiet && st === 'missing' ? '' : undefined}>
      <StateDot state={st} />
      <span>{COVERAGE_STATE[st].word}</span>
    </span>
  );
}

/** The mark alone, for a column nothing measures (its heading says so): the word stays its accessible name. */
export function StateGlyph({ raw, role }: { raw: string | undefined; role?: string }) {
  const st = normalizeState(raw);
  return (
    <span className={`${s.state} ${s.bare}`} data-state={st} data-role={role} role="img" aria-label={COVERAGE_STATE[st].word}>
      <StateDot state={st} />
    </span>
  );
}

/** The legend: one word per state that occurs. */
export function StateKey({ states, className }: { states: readonly CoverageState[]; className?: string }) {
  return (
    <div className={className ? `${s.legend} ${className}` : s.legend}>
      {states.map((st) => (
        <span key={st} className={s.state} data-state={st}>
          <StateDot state={st} />
          {COVERAGE_STATE[st].word}
        </span>
      ))}
    </div>
  );
}

/** A card's state as a pill: a decision word where it is one, else the source's own word over its coverage mark. */
export function StatePill({ raw }: { raw: string }) {
  if (raw === 'meets' || raw === 'misses') {
    return (
      <span className={s.pill} data-verdict={raw}>
        <i aria-hidden="true" className={s.verdict}>{raw === 'meets' ? '\u25CF' : '\u00D7'}</i>
        {cap(raw)}
      </span>
    );
  }
  const st = normalizeState(raw);
  const decision = (DECISION_STATE as Readonly<Record<string, { word: string }>>)[raw];
  return (
    <span className={s.pill} data-state={st}>
      <StateDot state={st} />
      {decision ? decision.word : cap(raw === 'na' ? 'N/A' : raw)}
    </span>
  );
}

/** Order the legend reads in (the prototype's `stateWords` order). */
export const LEGEND_ORDER: readonly CoverageState[] = ['missing', 'partial', 'reported', 'done', 'unknown', 'n/a', 'proposed'];
