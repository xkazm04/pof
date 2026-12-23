/** Who picked a decision's answer, as a glyph and a word (B4): `You picked`, `Recorded by agent · Claude Code`, or `Picker not recorded`. */
import { PICKER, pickerOf, pickerWords } from '@/lib/floor/provenance';
import { Noted } from '@/components/ui/Noted';
import s from './Provenance.module.css';

export function PickStamp({ who, when }: { who: string | null | undefined; when?: string }) {
  const p = pickerOf(who);
  return (
    <span className={s.stamp} data-picker={p.kind} data-testid="pick-stamp">
      <i aria-hidden="true">{PICKER[p.kind].glyph}</i>
      <span>{pickerWords(p)}</span>
      {when ? <small>{when}</small> : null}
    </span>
  );
}

/** A check that ran before the decision's wording last changed: it proved an earlier version. */
export function StaleChip() {
  return (
    <Noted note="This check ran before the decision was last reworded, so it proves an earlier version.">
    <span className={s.stale} data-testid="stale-chip">
      <i aria-hidden="true">{'\u29D7'}</i>Stale
    </span>
    </Noted>
  );
}
